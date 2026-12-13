import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { fileURLToPath } from 'node:url'
import connectDB from '../config/db.js'
import Counter from '../models/Counter.js'
import Dispute from '../models/Dispute.js'
import Investment from '../models/Investment.js'
import KycApplication from '../models/KycApplication.js'
import KycDocument from '../models/KycDocument.js'
import Loan from '../models/Loan.js'
import PlatformSettings from '../models/PlatformSettings.js'
import Repayment from '../models/Repayment.js'
import Transaction from '../models/Transaction.js'
import User from '../models/User.js'
import { buildRepaymentSchedule, roundCurrency } from '../services/repaymentSchedule.js'
import { encryptSensitiveValue, fingerprintSensitiveValue, maskAadhaar, maskPan } from '../services/secureFields.js'

dotenv.config()

const defaults = {
  adminName: 'PeerLend Admin',
  adminEmail: 'admin@peerlend.local',
  adminPhone: '9000000000',
  adminPassword: 'AdminPass123!',
  lenderName: 'Sample Lender',
  lenderEmail: 'lender@peerlend.local',
  lenderPhone: '9000000001',
  lenderPassword: 'LenderPass123!',
  borrowerName: 'Sample Borrower',
  borrowerEmail: 'borrower@peerlend.local',
  borrowerPhone: '9000000002',
  borrowerPassword: 'BorrowerPass123!',
}

const additionalLenders = [
  { name: 'Sample Lender Two', email: 'lender2@peerlend.local', phone: '9000000011' },
  { name: 'Sample Lender Three', email: 'lender3@peerlend.local', phone: '9000000012' },
]
const additionalBorrowers = [
  { name: 'Sample Borrower Two', email: 'borrower2@peerlend.local', phone: '9000000003' },
  { name: 'Sample Borrower Three', email: 'borrower3@peerlend.local', phone: '9000000004' },
  { name: 'Sample Borrower Four', email: 'borrower4@peerlend.local', phone: '9000000005' },
  { name: 'Sample Borrower Five', email: 'borrower5@peerlend.local', phone: '9000000006' },
]

function getCredentials() {
  const credentials = {
    adminName: process.env.ADMIN_NAME || defaults.adminName,
    adminEmail: process.env.ADMIN_EMAIL || defaults.adminEmail,
    adminPhone: process.env.ADMIN_PHONE || defaults.adminPhone,
    adminPassword: process.env.ADMIN_PASSWORD || defaults.adminPassword,
    lenderName: process.env.SEED_LENDER_NAME || defaults.lenderName,
    lenderEmail: process.env.SEED_LENDER_EMAIL || defaults.lenderEmail,
    lenderPhone: process.env.SEED_LENDER_PHONE || defaults.lenderPhone,
    lenderPassword: process.env.SEED_LENDER_PASSWORD || defaults.lenderPassword,
    borrowerName: process.env.SEED_BORROWER_NAME || defaults.borrowerName,
    borrowerEmail: process.env.SEED_BORROWER_EMAIL || defaults.borrowerEmail,
    borrowerPhone: process.env.SEED_BORROWER_PHONE || defaults.borrowerPhone,
    borrowerPassword: process.env.SEED_BORROWER_PASSWORD || defaults.borrowerPassword,
  }
  if (process.env.NODE_ENV === 'production') {
    for (const [key, value] of Object.entries(credentials)) {
      if (value === defaults[key]) {
        throw new Error(`Production seeding requires an explicit value for ${key}.`)
      }
    }
  }
  for (const [key, value] of Object.entries(credentials)) {
    if (key.endsWith('Email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      throw new Error(`${key} must be a valid email address.`)
    }
    if (key.endsWith('Phone') && !/^\d{10}$/.test(value)) {
      throw new Error(`${key} must contain exactly 10 digits.`)
    }
    if (key.endsWith('Password') && (value.length < 12 || Buffer.byteLength(value, 'utf8') > 72)) {
      throw new Error(`${key} must be 12-72 UTF-8 bytes long.`)
    }
  }
  if (new Set([credentials.adminEmail, credentials.lenderEmail, credentials.borrowerEmail].map((email) => email.toLowerCase())).size !== 3) {
    throw new Error('Admin, lender, and borrower seed emails must be different.')
  }
  return credentials
}

async function allocateLenderId() {
  let lenderId
  do {
    const counter = await Counter.findOneAndUpdate(
      { _id: 'lenderId' },
      { $inc: { sequence: 1 } },
      { upsert: true, returnDocument: 'after' },
    )
    lenderId = `LND-${String(counter.sequence).padStart(4, '0')}`
  } while (await User.exists({ lenderId }))
  return lenderId
}

async function upsertAccount({ name, email, phone, password, role, ...extra }) {
  let user = await User.findOne({ email: email.toLowerCase() }).select('+password')
  const created = !user
  let changed = false
  if (!user) {
    user = new User({ name, email, phone, password, role, ...extra })
  } else if (process.env.SEED_RESET_PASSWORDS === 'true') {
    Object.assign(user, { name, phone, password, role, ...extra })
    changed = true
  } else if (user.role.toUpperCase() !== role) {
    throw new Error(`Existing account ${email} is not a ${role} account; no account changes were made.`)
  } else if (extra.lenderId && !user.lenderId) {
    user.lenderId = extra.lenderId
    changed = true
  }
  if (created || changed) await user.save()
  return { user, created }
}

function reference() {
  return `PL-SEED-${randomUUID()}`
}

async function seedSampleLoans(lender, borrowers) {
  const purposes = [
    'Education materials',
    'Home repair',
    'Small business inventory',
    'Medical expenses',
    'Farm equipment',
    'Vocational training',
    'Solar water pump',
    'Shop renovation',
  ]
  const activeSamples = [
    { key: 'peerlend-demo-active-1', amount: 1200, rate: 12, duration: 6 },
    { key: 'peerlend-demo-active-2', amount: 900, rate: 10, duration: 6 },
  ]
  const approvedKeys = purposes.map((_, index) => `peerlend-demo-approved-${index + 1}`)
  const marketSampleKeys = [...approvedKeys, ...activeSamples.map((sample) => sample.key)]
  const approvedCount = await Loan.countDocuments({ seedKey: { $in: approvedKeys } })
  if (approvedCount === 8) {
    const activePurposes = ['Sample funded education loan', 'Sample funded home repair']
    for (const [index, sample] of activeSamples.entries()) {
      await Loan.updateOne(
        {
          seedKey: { $exists: false },
          borrower: borrowers[index]._id,
          amount: sample.amount,
          interestRate: null,
          duration: sample.duration,
          purpose: activePurposes[index],
          description: 'Seeded funded loan with a persisted EMI schedule and lender investment history for testing.',
          status: 'ACTIVE',
        },
        { $set: { seedKey: sample.key, interestRate: sample.rate } },
      )
    }
  }
  const existingCount = await Loan.countDocuments({ seedKey: { $in: marketSampleKeys } })
  if (existingCount === marketSampleKeys.length) {
    console.log('Sample marketplace loans and investments already exist; keeping current records.')
    return
  }
  if (existingCount > 0) {
    throw new Error(`Found ${existingCount} partial demo loans. Resolve these records before reseeding.`)
  }

  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      await User.updateOne({ _id: lender._id }, { $inc: { walletBalance: 5000 } }, { session })
      await Transaction.create([{
        user: lender._id,
        amount: 5000,
        type: 'DEPOSIT',
        reference: reference(),
        status: 'COMPLETED',
        simulated: true,
      }], { session })

      const loans = []
      for (let index = 0; index < purposes.length; index += 1) {
        const approvedAt = new Date(Date.now() - index * 86400000)
        loans.push({
          seedKey: `peerlend-demo-approved-${index + 1}`,
          borrower: borrowers[index % borrowers.length]._id,
          address: {
            houseStreet: `${index + 1} PeerLend Sample Street`,
            villageTown: 'Sample Town',
            mandal: 'Sample Mandal',
            postOffice: 'Sample Post Office',
            pinCode: '500001',
            district: 'Hyderabad',
            state: 'Telangana',
            country: 'India',
          },
          amount: 800 + index * 250,
          purpose: purposes[index],
          description: `Seeded demonstration request for ${purposes[index].toLowerCase()} with sample borrower information.`,
          duration: [6, 9, 12, 6, 18, 12, 24, 9][index],
          interestRate: [8.5, 10, 12, 9.5, 14, 11, 16, 13][index],
          riskGrade: ['A', 'B', 'A', 'C', 'B', 'A', 'C', 'B'][index],
          repaymentFrequency: 'MONTHLY',
          fundedAmount: 0,
          remainingAmount: 800 + index * 250,
          status: 'APPROVED',
          approvedAt,
          fundingDeadline: new Date(approvedAt.getTime() + 30 * 86400000),
        })
      }

      const activeLoans = activeSamples.map(({ key, rate, ...sample }, index) => {
        const scheduleStart = new Date(Date.now() - 45 * 86400000)
        const schedule = buildRepaymentSchedule(
          sample.amount,
          sample.rate,
          sample.duration,
          'MONTHLY',
          scheduleStart,
        )
        return {
          ...sample,
          seedKey: key,
          interestRate: rate,
          borrower: borrowers[index]._id,
          address: {
            houseStreet: `${index + 20} PeerLend Sample Street`,
            villageTown: 'Sample Town',
            mandal: 'Sample Mandal',
            postOffice: 'Sample Post Office',
            pinCode: '500001',
            district: 'Hyderabad',
            state: 'Telangana',
            country: 'India',
          },
          purpose: index === 0 ? 'Sample funded education loan' : 'Sample funded home repair',
          description: 'Seeded funded loan with a persisted EMI schedule and lender investment history for testing.',
          repaymentFrequency: 'MONTHLY',
          fundedAmount: sample.amount,
          remainingAmount: 0,
          status: 'ACTIVE',
          riskGrade: index === 0 ? 'A' : 'B',
          approvedAt: scheduleStart,
          fundingDeadline: new Date(scheduleStart.getTime() + 30 * 86400000),
          repaymentStartDate: schedule[0].dueDate,
          dueDate: schedule[schedule.length - 1].dueDate,
          totalRepayable: roundCurrency(schedule.reduce((total, item) => total + item.amount, 0)),
          schedule,
        }
      })

      const createdLoans = await Loan.create([...loans, ...activeLoans], { session, ordered: true })
      const activeLoanDocs = createdLoans.slice(loans.length)
      const totalInvested = activeSamples.reduce((sum, item) => sum + item.amount, 0)
      await User.updateOne(
        { _id: lender._id, walletBalance: { $gte: totalInvested } },
        { $inc: { walletBalance: -totalInvested } },
        { session },
      )

      for (const [index, loan] of activeLoanDocs.entries()) {
        const sample = activeSamples[index]
        const schedule = activeLoans[index].schedule
        const interestTotal = roundCurrency(schedule.reduce((total, item) => total + item.interestAmount, 0))
        const firstInstallment = index === 0
          ? {
              ...schedule[0],
              paidAmount: schedule[0].amount,
              principalPaid: schedule[0].principalAmount,
              interestPaid: schedule[0].interestAmount,
              status: 'PAID',
            }
          : schedule[0]
        const persistedSchedule = [firstInstallment, ...schedule.slice(1)].map((item) => ({
          ...item,
          loan: loan._id,
        }))
        await Repayment.insertMany(persistedSchedule, { session })
        await Investment.create([{
          lender: lender._id,
          loan: loan._id,
          amountInvested: sample.amount,
          principalRepaid: index === 0 ? firstInstallment.principalPaid : 0,
          interestEarned: index === 0 ? firstInstallment.interestPaid : 0,
          expectedInterest: interestTotal,
          status: 'ACTIVE',
        }], { session, ordered: true })
        await Transaction.create([{
          user: lender._id,
          lender: lender._id,
          borrower: loan.borrower,
          loan: loan._id,
          amount: sample.amount,
          type: 'FUNDING',
          reference: reference(),
          status: 'COMPLETED',
          simulated: true,
        }], { session })
        if (index === 0) {
          await Loan.updateOne(
            { _id: loan._id },
            {
              $set: {
                paidAmount: firstInstallment.principalPaid,
                interestPaidAmount: firstInstallment.interestPaid,
                totalRepaidAmount: firstInstallment.amount,
              },
            },
            { session },
          )
          await User.updateOne(
            { _id: lender._id },
            { $inc: { walletBalance: firstInstallment.amount } },
            { session },
          )
          await Transaction.create([
            {
              user: loan.borrower,
              borrower: loan.borrower,
              loan: loan._id,
              amount: firstInstallment.amount,
              type: 'REPAYMENT',
              reference: reference(),
              status: 'COMPLETED',
              simulated: true,
            },
            {
              user: lender._id,
              lender: lender._id,
              borrower: loan.borrower,
              loan: loan._id,
              amount: firstInstallment.principalAmount,
              type: 'REPAYMENT_RECEIVED',
              reference: reference(),
              status: 'COMPLETED',
              simulated: true,
            },
            {
              user: lender._id,
              lender: lender._id,
              borrower: loan.borrower,
              loan: loan._id,
              amount: firstInstallment.interestAmount,
              type: 'INTEREST',
              reference: reference(),
              status: 'COMPLETED',
              simulated: true,
            },
          ], { session, ordered: true })
        }
      }
    })
  } finally {
    await session.endSession()
  }
}

async function ensureSeedBorrowerWallet(borrower) {
  const seedReference = 'PL-SEED-BORROWER-TEST-WALLET'
  if (await Transaction.exists({ reference: seedReference })) return

  const amount = 2000
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      if (await Transaction.exists({ reference: seedReference }).session(session)) return
      const account = await User.findByIdAndUpdate(
        borrower._id,
        { $inc: { walletBalance: amount } },
        { returnDocument: 'after', session },
      )
      if (!account) throw new Error('Seed borrower account was not found.')
      await Transaction.create([{
        user: borrower._id,
        borrower: borrower._id,
        amount,
        type: 'DEPOSIT',
        reference: seedReference,
        status: 'COMPLETED',
        simulated: true,
      }], { session })
    })
  } finally {
    await session.endSession()
  }
}

async function ensureSeedKycProfiles(borrowers) {
  const statuses = ['VERIFIED', 'SUBMITTED', 'SUBMITTED', 'REJECTED', 'DRAFT']
  const panNumbers = ['ABCDE1234F', 'BCDEF2345G', 'CDEFG3456H', 'DEFGH4567J', 'EFGHI5678K']
  const accountNumbers = ['123456780001', '123456780002', '123456780003', '123456780004', '123456780005']
  for (const [index, borrower] of borrowers.entries()) {
    let application = await KycApplication.findOne({ borrower: borrower._id }).select('+seedKey')
    const seedKey = `peerlend-demo-kyc-${index + 1}`
    if (!application) {
      const currentAddress = {
        line1: `${index + 1} PeerLend Sample Street`,
        line2: 'Sample locality',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500001',
        country: 'India',
      }
      const pan = panNumbers[index]
      const aadhaarLast4 = String(1234 + index).padStart(4, '0')
      application = await KycApplication.create({
        seedKey,
        borrower: borrower._id,
        status: statuses[index],
        currentStep: 7,
        personal: {
          dateOfBirth: new Date('1992-04-15'),
          gender: index % 2 ? 'FEMALE' : 'MALE',
          fatherOrSpouseName: `Sample Guardian ${index + 1}`,
          maritalStatus: 'SINGLE',
          nationality: 'Indian',
          currentAddress,
          permanentAddress: currentAddress,
          permanentSameAsCurrent: true,
          yearsAtResidence: 4,
        },
        identity: {
          panEncrypted: encryptSensitiveValue(pan),
          panFingerprint: fingerprintSensitiveValue(pan),
          panMasked: maskPan(pan),
          aadhaarLast4,
          aadhaarMasked: maskAadhaar(aadhaarLast4),
          verificationMode: 'SANDBOX',
        },
        employment: {
          type: 'SALARIED',
          employerName: 'Sample Services Pvt Ltd',
          designation: 'Operations Associate',
          experienceYears: 4,
          monthlyIncome: 65000,
          otherMonthlyIncome: 5000,
          monthlyObligations: 9000,
          workAddress: 'Sample business district, Hyderabad',
        },
        bank: {
          accountHolderName: borrower.name,
          bankName: 'Sample State Bank',
          accountNumberEncrypted: encryptSensitiveValue(accountNumbers[index]),
          accountNumberLast4: accountNumbers[index].slice(-4),
          ifsc: 'SBIN0000001',
          branchName: 'Sample Main Branch',
        },
        references: [
          { name: `Sample Reference ${index + 1}A`, relationship: 'Colleague', phone: `91000000${String(index + 1).padStart(2, '0')}` },
          { name: `Sample Reference ${index + 1}B`, relationship: 'Relative', phone: `92000000${String(index + 1).padStart(2, '0')}` },
        ],
        declarations: {
          informationAccurate: true,
          creditCheckConsent: true,
          termsAccepted: true,
          privacyAccepted: true,
          declaredAt: new Date(),
          declarationIp: '127.0.0.1',
        },
        submittedAt: ['SUBMITTED', 'REJECTED'].includes(statuses[index]) ? new Date() : null,
        reviewReason: statuses[index] === 'REJECTED' ? 'Seed sample: please upload a clearer proof of address.' : '',
        requiredFixes: statuses[index] === 'REJECTED' ? ['Replace address proof with a clear, current document.'] : [],
      })
    }
    if (!application.seedKey) application.seedKey = seedKey
    if (application.seedKey === seedKey) {
      application.status = statuses[index]
      application.currentStep = 7
      application.submittedAt = statuses[index] === 'DRAFT' ? null : new Date()
      application.reviewReason = statuses[index] === 'REJECTED'
        ? 'Seed sample: please upload a clearer proof of address.'
        : ''
      application.requiredFixes = statuses[index] === 'REJECTED'
        ? ['Replace address proof with a clear, current document.']
        : []
      application.reviewedAt = null
      application.reviewedBy = null
    }
    await application.save()
    borrower.kycStatus = application.status
    borrower.contactVerification = { emailVerified: true, phoneVerified: true }
    await borrower.save()
  }
}

function samplePdf(title) {
  const escapedTitle = title.replace(/[()\\]/g, '\\$&')
  const stream = `BT\n/F1 18 Tf\n72 720 Td\n(${escapedTitle}) Tj\n0 -30 Td\n(Sample document for PeerLend admin workflow testing.) Tj\nET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream`,
  ]
  let content = '%PDF-1.4\n'
  const offsets = [0]
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(content, 'ascii'))
    content += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xrefOffset = Buffer.byteLength(content, 'ascii')
  content += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`
  for (const offset of offsets.slice(1)) content += `${String(offset).padStart(10, '0')} 00000 n \n`
  content += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(content, 'ascii')
}

function privateStorageDirectory() {
  return path.resolve(
    process.env.PRIVATE_UPLOAD_DIR
      || path.join(path.dirname(fileURLToPath(import.meta.url)), '../private_uploads'),
  )
}

async function ensureSeedKycDocuments(borrowers) {
  const requiredTypes = [
    'PAN_CARD',
    'AADHAAR_FRONT',
    'AADHAAR_BACK',
    'ADDRESS_PROOF',
    'SELFIE',
    'SIGNATURE',
    'INCOME_PROOF',
    'CANCELLED_CHEQUE',
  ]
  const applications = await KycApplication.find({
    borrower: { $in: borrowers.map((borrower) => borrower._id) },
    status: { $in: ['VERIFIED', 'SUBMITTED', 'UNDER_REVIEW'] },
  }).select('_id borrower status')
  const storageDirectory = privateStorageDirectory()
  await mkdir(storageDirectory, { recursive: true })

  for (const application of applications) {
    if (application.status !== 'VERIFIED') {
      await KycDocument.updateMany(
        { application: application._id },
        { $set: { status: 'PENDING', reviewReason: '', reviewedBy: null, reviewedAt: null } },
      )
    }
    const savedTypes = new Set(await KycDocument.distinct('type', { application: application._id }))
    for (const type of requiredTypes) {
      if (savedTypes.has(type)) continue
      const storageName = `seed-kyc-${application._id}-${type.toLowerCase()}-${randomUUID()}.pdf`
      const filePath = path.join(storageDirectory, storageName)
      const content = samplePdf(`SEED TEST DOCUMENT - ${type.replaceAll('_', ' ')}`)
      await writeFile(filePath, content, { flag: 'wx' })
      try {
        await KycDocument.create({
          borrower: application.borrower,
          application: application._id,
          type,
          storageName,
          originalName: `${type.toLowerCase().replaceAll('_', '-')}-sample.pdf`,
          mimeType: 'application/pdf',
          size: content.length,
          status: application.status === 'VERIFIED' ? 'APPROVED' : 'PENDING',
        })
      } catch (error) {
        await unlink(filePath).catch((cleanupError) => {
          if (cleanupError.code !== 'ENOENT') throw cleanupError
        })
        if (error.code !== 11000) throw error
      }
    }
  }
}

async function nextSeedApplicationNumber() {
  let applicationNumber
  do {
    const counter = await Counter.findOneAndUpdate(
      { _id: 'loanApplication' },
      { $inc: { sequence: 1 } },
      { upsert: true, returnDocument: 'after' },
    )
    applicationNumber = `APP-${new Date().getFullYear()}-${String(counter.sequence).padStart(6, '0')}`
  } while (await Loan.exists({ applicationNumber }))
  return applicationNumber
}

async function ensureSeedLoanReviewQueue(borrowers) {
  const verifiedProfiles = await KycApplication.find({
    borrower: { $in: borrowers.map((borrower) => borrower._id) },
    status: 'VERIFIED',
  }).select('borrower employment').lean()
  if (!verifiedProfiles.length) {
    throw new Error('At least one seeded borrower must have verified KYC before sample loan-review records can be created.')
  }
  const samples = [
    { key: 'peerlend-demo-review-1', amount: 1400, purpose: 'Tuition and course materials', duration: 12, rate: 11 },
    { key: 'peerlend-demo-review-2', amount: 2100, purpose: 'Professional certification costs', duration: 18, rate: 12.5 },
  ]
  for (const [index, sample] of samples.entries()) {
    const existingLoan = await Loan.findOne({ seedKey: sample.key })
      .select('+seedKey fundedAmount paidAmount')
    if (existingLoan) {
      const [hasInvestments, hasRepayments] = await Promise.all([
        Investment.exists({ loan: existingLoan._id }),
        Repayment.exists({ loan: existingLoan._id }),
      ])
      if (!hasInvestments && !hasRepayments && !existingLoan.fundedAmount && !existingLoan.paidAmount) {
        await Loan.updateOne(
          { _id: existingLoan._id },
          {
            $set: {
              status: 'SUBMITTED',
              interestRate: null,
              approvedAt: null,
              fundingDeadline: null,
              rejectionReason: '',
              remainingAmount: sample.amount,
              totalRepayable: 0,
            },
          },
        )
      }
      continue
    }
    const profile = verifiedProfiles[index % verifiedProfiles.length]
    const income = Number(profile.employment?.monthlyIncome || 0)
      + Number(profile.employment?.otherMonthlyIncome || 0)
    const obligations = Number(profile.employment?.monthlyObligations || 0)
    const applicationNumber = await nextSeedApplicationNumber()
    await Loan.create({
      seedKey: sample.key,
      borrower: profile.borrower,
      applicationNumber,
      purposeCategory: 'EDUCATION',
      address: {
        houseStreet: 'PeerLend seed sample address',
        villageTown: 'Hyderabad',
        mandal: 'Hyderabad',
        postOffice: 'Hyderabad',
        pinCode: '500001',
        district: 'Hyderabad',
        state: 'Telangana',
        country: 'India',
      },
      amount: sample.amount,
      purpose: sample.purpose,
      description: `Seeded submitted application for ${sample.purpose.toLowerCase()} to test the admin review queue.`,
      duration: sample.duration,
      interestRate: null,
      preferredInterestRate: sample.rate,
      riskGrade: index === 0 ? 'A' : 'B',
      riskScore: index === 0 ? 730 : 690,
      debtToIncomePercent: income ? Math.round((obligations / income) * 10000) / 100 : null,
      monthlyIncomeAtApplication: income,
      borrowerConsentAt: new Date(),
      borrowerConsentIp: '127.0.0.1',
      repaymentFrequency: 'MONTHLY',
      fundedAmount: 0,
      remainingAmount: sample.amount,
      status: 'SUBMITTED',
    })
  }
}

async function ensureSeedDispute(borrower) {
  const seedKey = 'peerlend-demo-dispute-1'
  const existingDispute = await Dispute.findOne({ seedKey }).select('+seedKey')
  if (existingDispute) {
    existingDispute.status = 'OPEN'
    existingDispute.adminResolution = ''
    existingDispute.reviewedBy = null
    existingDispute.reviewedAt = null
    await existingDispute.save()
    return
  }
  const loan = await Loan.findOne({ borrower: borrower._id, status: 'ACTIVE' }).select('_id')
  await Dispute.create({
    seedKey,
    borrower: borrower._id,
    loan: loan?._id || null,
    category: 'PAYMENT',
    subject: 'Seed sample repayment allocation question',
    description: 'Seeded open complaint to verify the admin dispute queue and audited resolution actions.',
    status: 'OPEN',
  })
}

async function seed() {
  const credentials = getCredentials()
  await connectDB()

  const { user: admin, created: adminCreated } = await upsertAccount({
    name: credentials.adminName,
    email: credentials.adminEmail,
    phone: credentials.adminPhone,
    password: credentials.adminPassword,
    role: 'ADMIN',
    isActive: true,
    passwordChangeRequired: false,
  })

  const existingLender = await User.findOne({ email: credentials.lenderEmail.toLowerCase() })
  const lenderId = existingLender?.lenderId || await allocateLenderId()
  const { user: lender, created: lenderCreated } = await upsertAccount({
    name: credentials.lenderName,
    email: credentials.lenderEmail,
    phone: credentials.lenderPhone,
    password: credentials.lenderPassword,
    role: 'LENDER',
    lenderId,
    provisionedBy: admin._id,
    isActive: true,
    passwordChangeRequired: true,
  })

  const { user: borrower, created: borrowerCreated } = await upsertAccount({
    name: credentials.borrowerName,
    email: credentials.borrowerEmail,
    phone: credentials.borrowerPhone,
    password: credentials.borrowerPassword,
    role: 'BORROWER',
    isActive: true,
    passwordChangeRequired: false,
  })

  const extraLenders = []
  for (const item of additionalLenders) {
    const existing = await User.findOne({ email: item.email }).select('lenderId')
    const account = await upsertAccount({
      ...item,
      password: process.env.SEED_LENDER_PASSWORD || defaults.lenderPassword,
      role: 'LENDER',
      lenderId: existing?.lenderId || await allocateLenderId(),
      provisionedBy: admin._id,
      isActive: true,
      passwordChangeRequired: true,
    })
    extraLenders.push(account.user)
  }
  const extraBorrowers = []
  for (const item of additionalBorrowers) {
    const account = await upsertAccount({
      ...item,
      password: process.env.SEED_BORROWER_PASSWORD || defaults.borrowerPassword,
      role: 'BORROWER',
      isActive: true,
      passwordChangeRequired: false,
    })
    extraBorrowers.push(account.user)
  }
  await ensureSeedKycProfiles([borrower, ...extraBorrowers])
  await ensureSeedKycDocuments([borrower, ...extraBorrowers])
  await seedSampleLoans(lender, [borrower, ...extraBorrowers])
  await ensureSeedBorrowerWallet(borrower)
  await ensureSeedLoanReviewQueue([borrower, ...extraBorrowers])
  await ensureSeedDispute(borrower)
  await PlatformSettings.updateOne(
    { _id: 'platform' },
    {
      $setOnInsert: {
        minimumLoanAmount: 100,
        maximumLoanAmount: 100000,
        minimumInterestRate: 5,
        maximumInterestRate: 30,
        maximumDebtToIncomePercent: 40,
        platformFeePercent: 0,
        fundingWindowDays: Number(process.env.LOAN_FUNDING_WINDOW_DAYS || 30),
      },
    },
    { upsert: true },
  )

  console.log('Seed complete. Development-only test credentials:')
  console.log(`ADMIN: ${admin.email}${adminCreated ? ` / ${credentials.adminPassword}` : ' (existing password preserved)'}`)
  console.log(`LENDER: ${lender.lenderId} (${lender.email})${lenderCreated ? ` / ${credentials.lenderPassword} (change password on first login)` : ' (existing password preserved)'}`)
  console.log(`BORROWER: ${borrower.email}${borrowerCreated ? ` / ${credentials.borrowerPassword}` : ' (existing password preserved)'}`)
  console.log(`Additional sample users: ${extraLenders.length} lenders and ${extraBorrowers.length} borrowers; demo loans: 8 approved, 2 active, and 2 submitted for admin review.`)
}

seed()
  .catch((error) => {
    console.error(`Seed failed: ${error.message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    const mongoose = await import('mongoose')
    await mongoose.default.disconnect()
  })
