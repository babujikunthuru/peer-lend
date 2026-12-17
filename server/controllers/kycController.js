import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { mkdir, open, unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import KycApplication from '../models/KycApplication.js'
import KycDocument, { kycDocumentTypes } from '../models/KycDocument.js'
import Notification from '../models/Notification.js'
import PlatformSettings from '../models/PlatformSettings.js'
import User from '../models/User.js'
import { sendEmailOtp, sendPhoneOtp, sendStatusEmail } from '../services/otpDelivery.js'
import { maskAadhaar, maskAccountNumber, maskPan, encryptSensitiveValue, fingerprintSensitiveValue } from '../services/secureFields.js'
import { verifyIdentityInSandbox } from '../services/kycVerification.js'
import { shouldResetKycStatusAfterDocumentUpload } from '../services/kycDocumentStatus.js'

function privateStorageDirectory() {
  return path.resolve(
    process.env.PRIVATE_UPLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../private_uploads'),
  )
}
const resendCooldownMs = 60 * 1000
const otpLifetimeMs = 5 * 60 * 1000
const maxOtpAttempts = 3
const isDemoOtpMode = () => process.env.DEMO_OTP_MODE?.toLowerCase() === 'true'
const requiredDocumentTypes = [
  'PAN_CARD',
  'AADHAAR_FRONT',
  'AADHAAR_BACK',
  'ADDRESS_PROOF',
  'SELFIE',
  'SIGNATURE',
  'INCOME_PROOF',
  'CANCELLED_CHEQUE',
]

function safeApplication(application, documents = []) {
  const result = application?.toObject ? application.toObject() : { ...application }
  if (!result) return null
  delete result.identity?.panEncrypted
  delete result.bank?.accountNumberEncrypted
  return {
    ...result,
    bank: result.bank ? {
      ...result.bank,
      accountNumberMasked: result.bank.accountNumberLast4
        ? maskAccountNumber(result.bank.accountNumberLast4)
        : '',
      accountNumberLast4: undefined,
    } : result.bank,
    documents,
  }
}

function validAddress(address = {}) {
  const fields = ['line1', 'city', 'state', 'pincode']
  return fields.every((field) => typeof address[field] === 'string' && address[field].trim())
    && /^\d{6}$/.test(address.pincode)
}

async function getOrCreateApplication(userId) {
  let application = await KycApplication.findOne({ borrower: userId })
    .select('+identity.panEncrypted +identity.panFingerprint +bank.accountNumberEncrypted')
  if (!application) {
    application = await KycApplication.create({ borrower: userId })
    await User.updateOne({ _id: userId, kycStatus: { $in: ['NOT_SUBMITTED', 'NOT_STARTED'] } }, { $set: { kycStatus: 'DRAFT' } })
  }
  return application
}

function otpHash(code) {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured.')
  return createHmac('sha256', secret).update(code).digest('hex')
}

function safeHashEquals(expected, actual) {
  const left = Buffer.from(expected, 'hex')
  const right = Buffer.from(actual, 'hex')
  return left.length === right.length && timingSafeEqual(left, right)
}

function isMobileVerified(user) {
  return Boolean(user.contactVerification?.mobileVerified || user.contactVerification?.phoneVerified)
}

function validateDocumentType(request, response, next) {
  if (!kycDocumentTypes.includes(request.params.type)) {
    return response.status(400).json({ success: false, message: 'Unsupported KYC document type.' })
  }
  return next()
}

export async function getMyKyc(request, response, next) {
  try {
    const application = await getOrCreateApplication(request.user._id)
    const [documents, user] = await Promise.all([
      KycDocument.find({ application: application._id }).select('-storageName -originalName').sort({ type: 1 }).lean(),
      User.findById(request.user._id).select('contactVerification.emailVerified contactVerification.phoneVerified contactVerification.mobileVerified'),
    ])
    const emailVerified = Boolean(user?.contactVerification?.emailVerified)
    const mobileVerified = Boolean(user && isMobileVerified(user))
    return response.json({
      success: true,
      data: {
        application: safeApplication(application, documents),
        demoOtpMode: isDemoOtpMode(),
        ...(isDemoOtpMode() ? { demoOtpCode: process.env.DEMO_OTP_CODE } : {}),
        contactVerification: { emailVerified, phoneVerified: mobileVerified, mobileVerified },
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function saveKycDraft(request, response, next) {
  const step = request.body?.step
  const data = request.body?.data
  if (!['personal', 'identity', 'employment', 'bank', 'references', 'declarations'].includes(step) || !data || typeof data !== 'object') {
    return response.status(400).json({ success: false, message: 'Choose a valid KYC step and provide its fields.' })
  }
  try {
    const user = await User.findById(request.user._id)
      .select('contactVerification.emailVerified contactVerification.phoneVerified contactVerification.mobileVerified')
    if (!user || !user.contactVerification?.emailVerified || !isMobileVerified(user)) {
      return response.status(403).json({
        success: false,
        code: 'CONTACT_VERIFICATION_REQUIRED',
        message: 'Verify both your email address and mobile number before saving KYC details.',
      })
    }
    const application = await getOrCreateApplication(request.user._id)
    if (['VERIFIED', 'SUBMITTED', 'UNDER_REVIEW'].includes(application.status) && request.params.type !== 'LOAN_SUPPORT') {
      return response.status(409).json({ success: false, message: 'Your KYC is under review or verified and cannot be edited.' })
    }

    if (step === 'personal') {
      const personal = data
      const dateOfBirth = new Date(personal.dateOfBirth)
      const age = Number.isNaN(dateOfBirth.getTime()) ? 0 : (Date.now() - dateOfBirth.getTime()) / (365.2425 * 86400000)
      if (age < 18 || age > 120) {
        return response.status(400).json({ success: false, message: 'Date of birth must show an age of at least 18 years.' })
      }
      if (!validAddress(personal.currentAddress) || (!personal.permanentSameAsCurrent && !validAddress(personal.permanentAddress))) {
        return response.status(400).json({ success: false, message: 'Enter a complete current and permanent address with a 6-digit PIN code.' })
      }
      if (!['FEMALE', 'MALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY'].includes(personal.gender)
        || !['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'].includes(personal.maritalStatus)
        || !String(personal.fatherOrSpouseName || '').trim()
        || !Number.isFinite(Number(personal.yearsAtResidence))
        || Number(personal.yearsAtResidence) < 0
        || Number(personal.yearsAtResidence) > 100) {
        return response.status(400).json({ success: false, message: 'Complete all personal details and enter a valid residence duration.' })
      }
      application.personal = {
        dateOfBirth,
        gender: personal.gender,
        fatherOrSpouseName: String(personal.fatherOrSpouseName).trim(),
        maritalStatus: personal.maritalStatus,
        nationality: String(personal.nationality || 'Indian').trim().slice(0, 60),
        currentAddress: personal.currentAddress,
        permanentAddress: personal.permanentSameAsCurrent ? personal.currentAddress : personal.permanentAddress,
        permanentSameAsCurrent: Boolean(personal.permanentSameAsCurrent),
        yearsAtResidence: Number(personal.yearsAtResidence),
      }
      application.currentStep = Math.max(application.currentStep, 3)
    }

    if (step === 'identity') {
      const pan = typeof data.pan === 'string' ? data.pan.replace(/\s/g, '').toUpperCase() : ''
      const aadhaar = typeof data.aadhaar === 'string' ? data.aadhaar.replace(/\D/g, '') : ''
      if (pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) {
        return response.status(400).json({ success: false, message: 'Enter a valid PAN number in ABCDE1234F format.' })
      }
      if (aadhaar && !/^\d{12}$/.test(aadhaar)) {
        return response.status(400).json({ success: false, message: 'Enter a valid 12-digit Aadhaar number. Only its last four digits will be retained.' })
      }
      if (pan) {
        const panFingerprint = fingerprintSensitiveValue(pan)
        const duplicatePan = await KycApplication.exists({
          borrower: { $ne: request.user._id },
          'identity.panFingerprint': panFingerprint,
        })
        if (duplicatePan) {
          return response.status(409).json({ success: false, message: 'An account is already registered with this PAN number.' })
        }
        application.identity.panEncrypted = encryptSensitiveValue(pan)
        application.identity.panFingerprint = panFingerprint
        application.identity.panMasked = maskPan(pan)
      }
      if (aadhaar) {
        application.identity.aadhaarLast4 = aadhaar.slice(-4)
        application.identity.aadhaarMasked = maskAadhaar(aadhaar.slice(-4))
      }
      if (!application.identity.panEncrypted || !application.identity.aadhaarLast4) {
        return response.status(400).json({ success: false, message: 'Enter both PAN and Aadhaar details before saving this step.' })
      }
      const verification = await verifyIdentityInSandbox({
        pan,
        aadhaarLast4: application.identity.aadhaarLast4,
      })
      if (!verification.pan.passed || !verification.aadhaar.passed) {
        return response.status(400).json({ success: false, message: 'Sandbox identity checks did not pass. Review the supplied PAN and Aadhaar format.' })
      }
      application.identity.verificationMode = verification.mode
      application.currentStep = Math.max(application.currentStep, 4)
    }

    if (step === 'employment') {
      const employment = data
      const numericFields = ['experienceYears', 'monthlyIncome', 'otherMonthlyIncome', 'monthlyObligations']
      const numbers = Object.fromEntries(numericFields.map((field) => [field, Number(employment[field])]))
      if (!['SALARIED', 'SELF_EMPLOYED', 'BUSINESS', 'STUDENT', 'OTHER'].includes(employment.type)
        || !String(employment.employerName || '').trim()
        || !Number.isFinite(numbers.experienceYears) || numbers.experienceYears < 0 || numbers.experienceYears > 80
        || !Number.isFinite(numbers.monthlyIncome) || numbers.monthlyIncome <= 0
        || !Number.isFinite(numbers.otherMonthlyIncome) || numbers.otherMonthlyIncome < 0
        || !Number.isFinite(numbers.monthlyObligations) || numbers.monthlyObligations < 0
        || !String(employment.workAddress || '').trim()) {
        return response.status(400).json({ success: false, message: 'Complete employment details and enter valid income and obligation amounts.' })
      }
      application.employment = {
        ...numbers,
        type: employment.type,
        employerName: String(employment.employerName).trim(),
        designation: String(employment.designation || '').trim(),
        workAddress: String(employment.workAddress).trim(),
      }
      application.currentStep = Math.max(application.currentStep, 5)
    }

    if (step === 'bank') {
      const accountNumber = typeof data.accountNumber === 'string' ? data.accountNumber.replace(/\s/g, '') : ''
      const confirmation = typeof data.confirmAccountNumber === 'string' ? data.confirmAccountNumber.replace(/\s/g, '') : ''
      const ifsc = String(data.ifsc || '').trim().toUpperCase()
      if (!String(data.accountHolderName || '').trim() || !String(data.bankName || '').trim()
        || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
        return response.status(400).json({ success: false, message: 'Enter the account holder, bank name, and a valid IFSC code.' })
      }
      if (accountNumber && (!/^\d{8,20}$/.test(accountNumber) || accountNumber !== confirmation)) {
        return response.status(400).json({ success: false, message: 'Account number must contain 8-20 digits and match its confirmation.' })
      }
      if (!accountNumber && !application.bank.accountNumberEncrypted) {
        return response.status(400).json({ success: false, message: 'Enter and confirm your bank account number.' })
      }
      application.bank.accountHolderName = String(data.accountHolderName).trim()
      application.bank.bankName = String(data.bankName).trim()
      application.bank.ifsc = ifsc
      application.bank.branchName = String(data.branchName || '').trim()
      if (accountNumber) {
        application.bank.accountNumberEncrypted = encryptSensitiveValue(accountNumber)
        application.bank.accountNumberLast4 = accountNumber.slice(-4)
      }
      application.currentStep = Math.max(application.currentStep, 6)
    }

    if (step === 'references') {
      const references = Array.isArray(data.references) ? data.references : []
      if (references.length !== 2 || references.some((item) => (
        !String(item.name || '').trim()
        || !String(item.relationship || '').trim()
        || !/^\d{10}$/.test(String(item.phone || ''))
      ))) {
        return response.status(400).json({ success: false, message: 'Provide two references with a name, relationship, and 10-digit phone number.' })
      }
      application.references = references.map((item) => ({
        name: String(item.name).trim(),
        relationship: String(item.relationship).trim(),
        phone: String(item.phone),
      }))
      application.currentStep = Math.max(application.currentStep, 6)
    }

    if (step === 'declarations') {
      const accepted = ['informationAccurate', 'creditCheckConsent', 'termsAccepted', 'privacyAccepted']
      if (accepted.some((field) => data[field] !== true)) {
        return response.status(400).json({ success: false, message: 'Accept all declarations and consent before continuing.' })
      }
      application.declarations = {
        informationAccurate: true,
        creditCheckConsent: true,
        termsAccepted: true,
        privacyAccepted: true,
        declaredAt: new Date(),
        declarationIp: request.ip,
      }
      application.currentStep = 7
    }

    application.status = application.status === 'REJECTED' ? 'DRAFT' : application.status
    await application.save()
    await User.updateOne({ _id: request.user._id }, { $set: { kycStatus: application.status } })
    const documents = await KycDocument.find({ application: application._id }).select('-storageName -originalName').lean()
    return response.json({ success: true, message: 'KYC draft saved.', data: { application: safeApplication(application, documents) } })
  } catch (error) {
    return next(error)
  }
}

export async function sendContactOtp(request, response, next) {
  const channel = request.params.channel
  if (!['email', 'phone'].includes(channel)) {
    return response.status(400).json({ success: false, message: 'Choose email or phone verification.' })
  }
  const prefix = channel === 'email' ? 'email' : 'phone'
  try {
    const user = await User.findById(request.user._id)
      .select(`+contactVerification.${prefix}CodeHash +contactVerification.${prefix}CodeExpiresAt +contactVerification.${prefix}CodeSentAt +contactVerification.${prefix}CodeAttempts contactVerification.emailVerified contactVerification.phoneVerified contactVerification.mobileVerified email phone`)
    if (!user) return response.status(404).json({ success: false, message: 'Account not found.' })
    if (user.contactVerification?.[`${prefix}Verified`]) {
      return response.json({ success: true, demoMode: isDemoOtpMode(), message: `${channel === 'email' ? 'Email' : 'Mobile'} is already verified.` })
    }
    if (channel === 'phone' && isMobileVerified(user)) {
      return response.json({ success: true, demoMode: isDemoOtpMode(), message: 'Mobile is already verified.' })
    }
    const sentAt = user.contactVerification?.[`${prefix}CodeSentAt`]
    if (!isDemoOtpMode() && sentAt && Date.now() - sentAt.getTime() < resendCooldownMs) {
      const secondsLeft = Math.ceil((resendCooldownMs - (Date.now() - sentAt.getTime())) / 1000)
      return response.status(429).json({ success: false, message: `Wait ${secondsLeft} seconds before requesting another code.` })
    }
    const code = isDemoOtpMode()
      ? process.env.DEMO_OTP_CODE
      : String(randomInt(100000, 1000000))
    if (!code || !/^\d{6}$/.test(code)) {
      return next(new Error('DEMO_OTP_CODE must be configured as a six-digit code when DEMO_OTP_MODE=true.'))
    }
    user.contactVerification ||= {}
    user.contactVerification[`${prefix}CodeHash`] = otpHash(code)
    user.contactVerification[`${prefix}CodeExpiresAt`] = new Date(Date.now() + otpLifetimeMs)
    user.contactVerification[`${prefix}CodeSentAt`] = new Date()
    user.contactVerification[`${prefix}CodeAttempts`] = 0
    await user.save()
    if (!isDemoOtpMode()) {
      if (channel === 'email') await sendEmailOtp(user.email, code)
      else await sendPhoneOtp(user.phone, code)
    }
    return response.json({
      success: true,
      demoMode: isDemoOtpMode(),
      ...(isDemoOtpMode() ? { demoCode: code } : {}),
      message: isDemoOtpMode()
        ? `Demo verification code ready for your ${channel === 'email' ? 'email' : 'mobile'}.`
        : `Verification code sent to your ${channel === 'email' ? 'email' : 'mobile'}. It expires in five minutes.`,
    })
  } catch (error) {
    return next(error)
  }
}

export async function verifyContactOtp(request, response, next) {
  const channel = request.params.channel
  const code = typeof request.body?.code === 'string' ? request.body.code.trim() : ''
  if (!['email', 'phone'].includes(channel) || !/^\d{6}$/.test(code)) {
    return response.status(400).json({ success: false, message: 'Enter the six-digit verification code.' })
  }
  const prefix = channel === 'email' ? 'email' : 'phone'
  try {
    const user = await User.findById(request.user._id)
      .select(`+contactVerification.${prefix}CodeHash +contactVerification.${prefix}CodeExpiresAt +contactVerification.${prefix}CodeAttempts contactVerification.emailVerified contactVerification.phoneVerified contactVerification.mobileVerified`)
    if (!user) return response.status(404).json({ success: false, message: 'Account not found.' })
    if (user.contactVerification?.[`${prefix}Verified`]) {
      return response.json({ success: true, message: `${channel === 'email' ? 'Email' : 'Mobile'} is already verified.` })
    }
    if (channel === 'phone' && isMobileVerified(user)) {
      return response.json({ success: true, message: 'Mobile is already verified.' })
    }
    const hash = user.contactVerification?.[`${prefix}CodeHash`]
    const expiresAt = user.contactVerification?.[`${prefix}CodeExpiresAt`]
    const attemptsField = `${prefix}CodeAttempts`
    if (!hash || !expiresAt || expiresAt <= new Date()) {
      return response.status(400).json({ success: false, message: 'That code has expired. Request a new verification code.' })
    }
    if (!isDemoOtpMode() && user.contactVerification[attemptsField] >= maxOtpAttempts) {
      return response.status(429).json({ success: false, message: 'Maximum verification attempts reached. Request a new code.' })
    }
    if (!safeHashEquals(hash, otpHash(code))) {
      if (!isDemoOtpMode()) {
        user.contactVerification[attemptsField] += 1
        await user.save()
      }
      const remaining = Math.max(0, maxOtpAttempts - user.contactVerification[attemptsField])
      return response.status(400).json({
        success: false,
        message: isDemoOtpMode()
          ? 'The code is incorrect. Enter the demo verification code and try again.'
          : remaining ? `The code is incorrect. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.` : 'Maximum verification attempts reached. Request a new code.',
      })
    }
    user.contactVerification[`${prefix}Verified`] = true
    if (channel === 'phone') user.contactVerification.mobileVerified = true
    user.contactVerification[`${prefix}CodeHash`] = ''
    user.contactVerification[`${prefix}CodeExpiresAt`] = null
    user.contactVerification[`${prefix}CodeSentAt`] = null
    user.contactVerification[attemptsField] = 0
    await user.save()
    return response.json({ success: true, message: `${channel === 'email' ? 'Email' : 'Mobile'} verified successfully.` })
  } catch (error) {
    return next(error)
  }
}

async function fileHeaderIsValid(file) {
  const handle = await open(file.path, 'r')
  try {
    const header = Buffer.alloc(8)
    const { bytesRead } = await handle.read(header, 0, header.length, 0)
    const bytes = header.subarray(0, bytesRead)
    if (file.mimetype === 'application/pdf') return bytes.toString('ascii', 0, 5) === '%PDF-'
    if (file.mimetype === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    if (file.mimetype === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    return false
  } finally {
    await handle.close()
  }
}

export async function saveKycDocument(request, response, next) {
  const file = request.file
  if (!file) return response.status(400).json({ success: false, message: 'Choose a JPG, PNG, or PDF file up to 5 MB.' })
  try {
    if (!await fileHeaderIsValid(file)) {
      await unlink(file.path)
      return response.status(400).json({ success: false, message: 'The file content does not match a valid JPG, PNG, or PDF.' })
    }
    const application = await getOrCreateApplication(request.user._id)
    if (['VERIFIED', 'SUBMITTED', 'UNDER_REVIEW'].includes(application.status) && request.params.type !== 'LOAN_SUPPORT') {
      await unlink(file.path)
      return response.status(409).json({ success: false, message: 'Documents cannot be changed while KYC is under review or verified.' })
    }
    const previous = await KycDocument.findOne({ application: application._id, type: request.params.type })
    const document = await KycDocument.findOneAndUpdate(
      { application: application._id, type: request.params.type },
      {
        borrower: request.user._id,
        application: application._id,
        type: request.params.type,
        storageName: path.basename(file.filename),
        originalName: path.basename(file.originalname).slice(0, 180),
        mimeType: file.mimetype,
        size: file.size,
        status: 'PENDING',
        reviewReason: '',
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    )
    if (previous?.storageName && previous.storageName !== document.storageName) {
      await unlink(path.join(privateStorageDirectory(), path.basename(previous.storageName))).catch((error) => {
        if (error.code !== 'ENOENT') console.error(`Could not remove replaced KYC file: ${error.message}`)
      })
    }
    if (shouldResetKycStatusAfterDocumentUpload(request.params.type, application.status)) {
      application.status = 'DRAFT'
      await application.save()
      await User.updateOne({ _id: request.user._id }, { $set: { kycStatus: 'DRAFT' } })
    }
    return response.status(201).json({
      success: true,
      message: 'Document uploaded securely.',
      data: {
        document: {
          _id: document._id,
          type: document.type,
          mimeType: document.mimeType,
          size: document.size,
          status: document.status,
          createdAt: document.createdAt,
        },
      },
    })
  } catch (error) {
    await unlink(file.path).catch(() => {})
    return next(error)
  }
}

export async function downloadKycDocument(request, response, next) {
  try {
    if (!/^[0-9a-fA-F]{24}$/.test(request.params.documentId)) {
      return response.status(400).json({ success: false, message: 'Invalid document ID.' })
    }
    const document = await KycDocument.findById(request.params.documentId)
    if (!document) return response.status(404).json({ success: false, message: 'Document not found.' })
    if (request.user.role.toUpperCase() !== 'ADMIN' && document.borrower.toString() !== request.user._id.toString()) {
      return response.status(403).json({ success: false, message: 'You are not allowed to access this document.' })
    }
    const filePath = path.join(privateStorageDirectory(), path.basename(document.storageName))
    response.set({
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `inline; filename="${document.type}.${document.mimeType === 'application/pdf' ? 'pdf' : document.mimeType === 'image/png' ? 'png' : 'jpg'}"`,
    })
    return response.type(document.mimeType).sendFile(filePath, (error) => {
      if (error && !response.headersSent) next(error)
    })
  } catch (error) {
    return next(error)
  }
}

export async function submitKyc(request, response, next) {
  try {
    const user = await User.findById(request.user._id)
    if (!user) return response.status(404).json({ success: false, message: 'Account not found.' })
    if (!user.contactVerification?.emailVerified || !isMobileVerified(user)) {
      return response.status(400).json({ success: false, message: 'Verify both your email and mobile number before submitting KYC.' })
    }
    const application = await getOrCreateApplication(user._id)
    const documents = await KycDocument.find({ application: application._id }).select('type')
    const presentTypes = new Set(documents.map((document) => document.type))
    const missingDocuments = requiredDocumentTypes.filter((type) => !presentTypes.has(type))
    const missingFields = []
    if (!application.personal.dateOfBirth || !application.personal.currentAddress?.line1) missingFields.push('Personal details and current address')
    if (!application.identity.panEncrypted || !application.identity.aadhaarLast4) missingFields.push('PAN and Aadhaar')
    if (!application.employment.monthlyIncome || !application.employment.type) missingFields.push('Employment and income')
    if (!application.bank.accountNumberEncrypted || !application.bank.ifsc) missingFields.push('Bank details')
    if (application.references.length !== 2 || !application.declarations.declaredAt) missingFields.push('References and declarations')
    if (missingDocuments.length || missingFields.length) {
      return response.status(400).json({
        success: false,
        message: 'Complete all required KYC details and upload the missing documents before submission.',
        errors: { documents: missingDocuments, fields: missingFields },
      })
    }
    if (application.status === 'VERIFIED') {
      return response.status(409).json({ success: false, message: 'Your KYC is already verified.' })
    }
    application.status = 'SUBMITTED'
    application.submittedAt = new Date()
    application.reviewReason = ''
    application.requiredFixes = []
    await application.save()
    user.kycStatus = 'SUBMITTED'
    await user.save()
    const notification = await Notification.create({
      user: user._id,
      title: 'KYC submitted',
      message: 'Your KYC documents were submitted for review. We will notify you when the status changes.',
      type: 'ADMIN_MESSAGE',
    })
    const io = request.app.get('io')
    io?.to(`user:${user._id}`).emit('notificationCreated', notification.toObject())
    io?.to(`user:${user._id}`).emit('kycStatusChanged', { status: 'SUBMITTED', applicationId: application._id })
    io?.to('role:admin').emit('adminActivity', {
      type: 'KYC_SUBMITTED',
      targetType: 'KycApplication',
      targetId: application._id.toString(),
      createdAt: new Date(),
    })
    try {
      await sendStatusEmail(user.email, 'PeerLend KYC application received', 'Your KYC application has been submitted for administrator review.')
    } catch (emailError) {
      console.error(`KYC was submitted, but status email could not be sent: ${emailError.message}`)
    }
    return response.json({ success: true, message: 'KYC submitted for admin review.', data: { application: safeApplication(application) } })
  } catch (error) {
    return next(error)
  }
}

export async function lookupIfsc(request, response) {
  const ifsc = String(request.params.ifsc || '').trim().toUpperCase()
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
    return response.status(400).json({ success: false, message: 'Enter a valid IFSC code.' })
  }
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 5000)
  try {
    const result = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, { signal: abort.signal })
    if (!result.ok) return response.status(404).json({ success: false, message: 'No bank branch was found for this IFSC code.' })
    const branch = await result.json()
    return response.json({
      success: true,
      data: { bankName: branch.BANK || '', branchName: branch.BRANCH || '', ifsc },
    })
  } catch (error) {
    return response.status(502).json({ success: false, message: error.name === 'AbortError' ? 'IFSC lookup timed out. Enter the bank and branch manually.' : 'IFSC lookup is unavailable. Enter the bank and branch manually.' })
  } finally {
    clearTimeout(timeout)
  }
}

export async function getLoanSettings(_request, response, next) {
  try {
    const settings = await PlatformSettings.findById('platform').lean()
    return response.json({
      success: true,
      data: {
        minimumLoanAmount: settings?.minimumLoanAmount ?? 100,
        maximumLoanAmount: settings?.maximumLoanAmount ?? 100000,
        minimumInterestRate: settings?.minimumInterestRate ?? 5,
        maximumInterestRate: settings?.maximumInterestRate ?? 30,
        maximumDebtToIncomePercent: settings?.maximumDebtToIncomePercent ?? 40,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getPrivateStoragePath(storageName) {
  await mkdir(privateStorageDirectory(), { recursive: true })
  return path.join(privateStorageDirectory(), path.basename(storageName))
}

export { validateDocumentType, resendCooldownMs }
