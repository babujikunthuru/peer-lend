import KycApplication from '../models/KycApplication.js'
import KycDocument from '../models/KycDocument.js'
import Notification from '../models/Notification.js'
import User from '../models/User.js'
import { recordAdminAction } from '../services/auditService.js'
import { sendStatusEmail } from '../services/otpDelivery.js'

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

function applicationResponse(application, documents) {
  const profile = application.toObject()
  delete profile.identity?.panEncrypted
  delete profile.bank?.accountNumberEncrypted
  profile.bank = {
    ...profile.bank,
    accountNumberMasked: profile.bank.accountNumberLast4 ? `XXXX${profile.bank.accountNumberLast4}` : '',
  }
  delete profile.bank.accountNumberLast4
  return {
    ...profile,
    borrower: application.borrower,
    documents: documents.map((document) => ({
      _id: document._id,
      type: document.type,
      originalName: document.originalName,
      mimeType: document.mimeType,
      size: document.size,
      status: document.status,
      reviewReason: document.reviewReason,
      createdAt: document.createdAt,
      documentUrl: `/api/kyc/documents/${document._id}`,
    })),
  }
}

export async function listKycApplications(request, response, next) {
  try {
    const status = typeof request.query.status === 'string' ? request.query.status.toUpperCase() : ''
    const filter = status ? { status } : {}
    const applications = await KycApplication.find(filter)
      .sort({ submittedAt: -1, updatedAt: -1 })
      .populate('borrower', 'name email phone role kycStatus')
      .lean()
    const applicationIds = applications.map((application) => application._id)
    const documents = applicationIds.length
      ? await KycDocument.find({ application: { $in: applicationIds } })
        .select('application type status')
        .lean()
      : []
    const documentsByApplication = new Map()
    for (const document of documents) {
      const applicationId = document.application.toString()
      const current = documentsByApplication.get(applicationId) || []
      current.push({ _id: document._id, type: document.type, status: document.status })
      documentsByApplication.set(applicationId, current)
    }
    return response.json({
      success: true,
      data: {
        applications: applications.map((application) => ({
          ...application,
          documents: documentsByApplication.get(application._id.toString()) || [],
        })),
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getKycApplication(request, response, next) {
  try {
    if (!/^[0-9a-fA-F]{24}$/.test(request.params.applicationId)) {
      return response.status(400).json({ success: false, message: 'Invalid KYC application ID.' })
    }
    const application = await KycApplication.findById(request.params.applicationId)
      .populate('borrower', 'name email phone role kycStatus createdAt')
    if (!application) return response.status(404).json({ success: false, message: 'KYC application not found.' })
    const documents = await KycDocument.find({ application: application._id }).sort({ type: 1 }).lean()
    return response.json({ success: true, data: { application: applicationResponse(application, documents) } })
  } catch (error) {
    return next(error)
  }
}

export async function reviewKycDocument(request, response, next) {
  const { applicationId, documentId, decision } = request.params
  const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''
  if (!/^[0-9a-fA-F]{24}$/.test(applicationId) || !/^[0-9a-fA-F]{24}$/.test(documentId)
    || !['approve', 'reject'].includes(decision) || (decision === 'reject' && !reason)) {
    return response.status(400).json({ success: false, message: 'Choose a valid document decision and provide a reason when rejecting.' })
  }
  try {
    const document = await KycDocument.findOne({ _id: documentId, application: applicationId })
    if (!document) return response.status(404).json({ success: false, message: 'KYC document not found.' })
    document.status = decision === 'approve' ? 'APPROVED' : 'REJECTED'
    document.reviewReason = decision === 'reject' ? reason.slice(0, 500) : ''
    document.reviewedBy = request.user._id
    document.reviewedAt = new Date()
    await document.save()
    await recordAdminAction(request, `KYC_DOCUMENT_${decision.toUpperCase()}D`, 'KycDocument', document._id, {
      applicationId,
      type: document.type,
      reason: document.reviewReason,
    })
    return response.json({ success: true, message: `Document ${decision}d.`, data: { document } })
  } catch (error) {
    return next(error)
  }
}

export async function reviewKycApplication(request, response, next) {
  const decision = request.body?.decision
  const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''
  const requiredFixes = Array.isArray(request.body?.requiredFixes)
    ? request.body.requiredFixes.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 20)
    : []
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.applicationId)
    || !['UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMISSION_REQUIRED'].includes(decision)
    || (['REJECTED', 'RESUBMISSION_REQUIRED'].includes(decision) && !reason)) {
    return response.status(400).json({ success: false, message: 'Choose a valid review decision and provide a reason for rejection or requested changes.' })
  }
  try {
    const application = await KycApplication.findById(request.params.applicationId)
    if (!application) return response.status(404).json({ success: false, message: 'KYC application not found.' })
    if (decision === 'VERIFIED') {
      const documents = await KycDocument.find({ application: application._id }).select('type status').lean()
      const approvedTypes = new Set(documents.filter((item) => item.status === 'APPROVED').map((item) => item.type))
      const missing = requiredDocumentTypes.filter((type) => !approvedTypes.has(type))
      if (missing.length) {
        return response.status(409).json({
          success: false,
          message: `Approve all required documents before verifying KYC: ${missing.join(', ')}.`,
        })
      }
    }
    application.status = decision
    application.reviewReason = reason.slice(0, 1000)
    application.requiredFixes = decision === 'RESUBMISSION_REQUIRED' ? requiredFixes : []
    application.reviewedAt = new Date()
    application.reviewedBy = request.user._id
    await application.save()
    const account = await User.findByIdAndUpdate(
      application.borrower,
      { $set: { kycStatus: decision } },
      { returnDocument: 'after' },
    ).select('name email role')
    await recordAdminAction(request, `KYC_${decision}`, 'KycApplication', application._id, {
      reason: application.reviewReason,
      requiredFixes: application.requiredFixes,
    })
    const isLender = account?.role?.toUpperCase() === 'LENDER'
    const message = decision === 'VERIFIED'
      ? isLender
        ? 'Your lender identity verification is complete. Your lender account is ready to use.'
        : 'Your identity verification is complete. You can now submit a loan application.'
      : decision === 'REJECTED'
        ? `Your KYC was rejected: ${application.reviewReason}`
        : decision === 'RESUBMISSION_REQUIRED'
          ? `Please update your KYC: ${application.reviewReason}`
          : 'Your KYC is now under review.'
    const notification = await Notification.create({
      user: application.borrower,
      title: 'KYC status updated',
      message: message.slice(0, 500),
      type: 'ADMIN_MESSAGE',
    })
    const io = request.app.get('io')
    io?.to(`user:${application.borrower}`).emit('notificationCreated', notification.toObject())
    io?.to(`user:${application.borrower}`).emit('kycStatusChanged', {
      status: decision,
      applicationId: application._id,
      reason: application.reviewReason,
      requiredFixes: application.requiredFixes,
    })
    if (account?.email) {
      try {
        await sendStatusEmail(account.email, 'PeerLend KYC status update', message)
      } catch (emailError) {
        console.error(`KYC status was saved, but status email could not be sent: ${emailError.message}`)
      }
    }
    const docs = await KycDocument.find({ application: application._id }).sort({ type: 1 }).lean()
    application.borrower = account
    return response.json({
      success: true,
      message: `KYC status updated to ${decision}.`,
      data: { application: applicationResponse(application, docs) },
    })
  } catch (error) {
    return next(error)
  }
}
