import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import AuditLog from '../models/AuditLog.js'
import Counter from '../models/Counter.js'
import Dispute from '../models/Dispute.js'
import KycApplication from '../models/KycApplication.js'
import Loan from '../models/Loan.js'
import Notification from '../models/Notification.js'
import PlatformSettings from '../models/PlatformSettings.js'
import Repayment from '../models/Repayment.js'
import Transaction from '../models/Transaction.js'
import User from '../models/User.js'
import { recordAdminAction } from '../services/auditService.js'
import { assessBorrowerRisk } from '../services/riskAssessment.js'
import { sendStatusEmail } from '../services/otpDelivery.js'
import { emitLoanApproved } from '../utils/loanEvents.js'
import { appendLoanStatus } from '../services/loanWorkflow.js'
import buildAdminActivity from '../services/adminActivity.js'

const userRoles = {
  lenders: ['LENDER', 'lender', 'BOTH', 'both'],
  borrowers: ['BORROWER', 'borrower', 'both'],
}

function temporaryPassword() {
  return randomBytes(12).toString('base64url')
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

function validId(id) {
  return /^[0-9a-fA-F]{24}$/.test(id)
}

function safeUser(user) {
  const data = user.toObject ? user.toObject() : user
  delete data.password
  delete data.failedLoginAttempts
  delete data.lockUntil
  return data
}

export async function getOverview(request, response, next) {
  try {
    const [
      totalUsers, lenders, borrowers, activeLoans, pendingApprovals,
      pendingKyc, defaulters, defaultedLoans, closedLoans,
      funded, repaid, platformFees, overdue, recentLoans, recentTransactions, recentAudit,
      recentKycApplications, recentDisputes,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ role: { $in: userRoles.lenders } }),
      User.countDocuments({ role: { $in: userRoles.borrowers } }),
      Loan.countDocuments({ status: { $in: ['FUNDED', 'ACTIVE', 'OVERDUE'] } }),
      Loan.countDocuments({ status: { $in: ['PENDING', 'SUBMITTED', 'UNDER_REVIEW'] } }),
      KycApplication.countDocuments({ status: { $in: ['SUBMITTED', 'UNDER_REVIEW'] } }),
      Loan.distinct('borrower', { status: 'DEFAULTED' }),
      Loan.countDocuments({ status: 'DEFAULTED' }),
      Loan.countDocuments({ status: { $in: ['COMPLETED', 'REPAID', 'DEFAULTED'] } }),
      Transaction.aggregate([
        { $match: { type: 'FUNDING', status: 'COMPLETED' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Transaction.aggregate([
        { $match: { type: 'REPAYMENT', status: 'COMPLETED' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Transaction.aggregate([
        { $match: { type: 'PLATFORM_FEE', status: 'COMPLETED' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Repayment.aggregate([
        { $match: { status: 'OVERDUE' } },
        { $group: { _id: null, total: { $sum: { $max: [0, { $subtract: ['$amount', { $ifNull: ['$paidAmount', 0] }] }] } } } },
      ]),
      Loan.find().sort({ updatedAt: -1 }).limit(8)
        .populate('borrower', 'name email')
        .populate('statusHistory.actor', 'name email')
        .lean(),
      Transaction.find().sort({ createdAt: -1 }).limit(8)
        .populate('user', 'name email')
        .populate('loan', 'purpose')
        .lean(),
      AuditLog.find().sort({ createdAt: -1 }).limit(10).populate('actor', 'name email').lean(),
      KycApplication.find({ status: { $ne: 'DRAFT' } }).sort({ updatedAt: -1 }).limit(8)
        .populate('borrower', 'name email')
        .populate('reviewedBy', 'name email')
        .lean(),
      Dispute.find().sort({ updatedAt: -1 }).limit(8)
        .populate('borrower', 'name email')
        .populate('reviewedBy', 'name email')
        .populate('loan', 'purpose applicationNumber')
        .lean(),
    ])

    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1)
    const [
      loanStatusCounts, repaymentTotals, kycStatusCounts, disputeStatusCounts,
      usersByRole, revenueByMonth, disbursed,
    ] = await Promise.all([
      Loan.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Repayment.aggregate([{
        $group: {
          _id: null,
          scheduled: { $sum: '$amount' },
          collected: { $sum: { $ifNull: ['$paidAmount', 0] } },
        },
      }]),
      KycApplication.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Dispute.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Transaction.aggregate([
        { $match: { type: 'PLATFORM_FEE', status: 'COMPLETED', createdAt: { $gte: monthStart } } },
        {
          $group: {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            amount: { $sum: '$amount' },
          },
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),
      Transaction.aggregate([
        { $match: { type: 'DISBURSEMENT', status: 'COMPLETED' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ])
    const loanCounts = Object.fromEntries(loanStatusCounts.map(({ _id, count }) => [_id, count]))
    const fundableStatuses = ['APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID', 'DEFAULTED']
    const fundedStatuses = ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID', 'DEFAULTED']
    const fundableCount = fundableStatuses.reduce((total, status) => total + (loanCounts[status] || 0), 0)
    const fundedCount = fundedStatuses.reduce((total, status) => total + (loanCounts[status] || 0), 0)
    const kycCounts = Object.fromEntries(kycStatusCounts.map(({ _id, count }) => [_id, count]))
    const reviewedKycCount = ['VERIFIED', 'REJECTED', 'RESUBMISSION_REQUIRED']
      .reduce((total, status) => total + (kycCounts[status] || 0), 0)
    const disputeCounts = Object.fromEntries(disputeStatusCounts.map(({ _id, count }) => [_id, count]))
    const totalDisputes = Object.values(disputeCounts).reduce((total, count) => total + count, 0)
    const resolvedDisputes = (disputeCounts.RESOLVED || 0) + (disputeCounts.DISMISSED || 0)
    const repaymentSummary = repaymentTotals[0]
    const platformHealth = {
      loanFundingRate: fundableCount ? Math.round((fundedCount / fundableCount) * 10000) / 100 : null,
      loanFundingCounts: { funded: fundedCount, eligible: fundableCount },
      collectionEfficiency: repaymentSummary?.scheduled
        ? Math.min(100, Math.round((repaymentSummary.collected / repaymentSummary.scheduled) * 10000) / 100)
        : null,
      collectionAmounts: {
        collected: repaymentSummary?.collected ?? 0,
        scheduled: repaymentSummary?.scheduled ?? 0,
      },
      kycPassRate: reviewedKycCount
        ? Math.round(((kycCounts.VERIFIED || 0) / reviewedKycCount) * 10000) / 100
        : null,
      kycCounts: { verified: kycCounts.VERIFIED || 0, reviewed: reviewedKycCount },
      disputesResolved: totalDisputes
        ? Math.round((resolvedDisputes / totalDisputes) * 10000) / 100
        : null,
      disputeCounts: { resolved: resolvedDisputes, total: totalDisputes },
    }
    const activity = buildAdminActivity({
      loans: recentLoans,
      kycApplications: recentKycApplications,
      transactions: recentTransactions,
      disputes: recentDisputes,
      auditLogs: recentAudit,
    })

    const usersByMonth = await User.aggregate([
      { $match: { createdAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1) } } },
      { $group: {
        _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
        count: { $sum: 1 },
      } },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ])
    const loansByMonth = await Loan.aggregate([
      { $match: { createdAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1) } } },
      { $group: {
        _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
        count: { $sum: 1 },
        amount: { $sum: '$amount' },
      } },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ])
    const fundingRows = await Transaction.aggregate([
      { $match: { type: { $in: ['FUNDING', 'REPAYMENT'] }, status: 'COMPLETED' } },
      { $group: {
        _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' }, type: '$type' },
        amount: { $sum: '$amount' },
      } },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ])
    const fundingByMonth = new Map()
    for (const row of fundingRows) {
      const key = `${row._id.year}-${row._id.month}`
      const month = fundingByMonth.get(key) || {
        year: row._id.year,
        month: row._id.month,
        funded: 0,
        repaid: 0,
      }
      month[row._id.type === 'FUNDING' ? 'funded' : 'repaid'] = row.amount
      fundingByMonth.set(key, month)
    }

    return response.json({
      success: true,
      data: {
        stats: {
          totalUsers, lenders, borrowers, activeLoans, pendingApprovals,
          pendingKyc, defaulters: defaulters.length, defaultedLoans,
          totalFunded: funded[0]?.total ?? 0,
          totalRepaid: repaid[0]?.total ?? 0,
          overdueAmount: overdue[0]?.total ?? 0,
          platformRevenue: platformFees[0]?.total ?? 0,
          totalDisbursed: disbursed[0]?.total ?? 0,
          defaultRate: closedLoans ? Math.round((defaultedLoans / closedLoans) * 10000) / 100 : null,
        },
        loansByMonth,
        usersByMonth,
        usersByRole,
        revenueByMonth,
        platformHealth,
        fundingVsRepaymentByMonth: [...fundingByMonth.values()],
        recentLoans,
        recentTransactions,
        activity,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function listLenders(request, response, next) {
  try {
    const search = typeof request.query.search === 'string' ? request.query.search.trim() : ''
    const status = request.query.status
    const filter = { role: { $in: userRoles.lenders } }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      filter.$or = [
        { name: new RegExp(escaped, 'i') },
        { email: new RegExp(escaped, 'i') },
        { lenderId: new RegExp(escaped, 'i') },
      ]
    }
    if (status === 'active') filter.isActive = true
    if (status === 'suspended') filter.isActive = false
    const lenders = await User.find(filter).sort({ createdAt: -1 }).select('-password').lean()
    return response.json({ success: true, data: { lenders } })
  } catch (error) {
    return next(error)
  }
}

export async function createLender(request, response, next) {
  try {
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : ''
    const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : ''
    const phone = typeof request.body?.phone === 'string' ? request.body.phone.trim() : ''
    const requestedPassword = request.body?.password
    const hasRequestedPassword = typeof requestedPassword === 'string' && requestedPassword.length > 0
    if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !/^\d{10}$/.test(phone)) {
      return response.status(400).json({
        success: false,
        message: 'Enter a name, valid email address, and 10-digit phone number.',
      })
    }
    if (requestedPassword !== undefined && typeof requestedPassword !== 'string') {
      return response.status(400).json({
        success: false,
        message: 'Initial password must be text.',
      })
    }
    if (hasRequestedPassword
      && (!requestedPassword.trim() || requestedPassword.length < 8 || Buffer.byteLength(requestedPassword, 'utf8') > 72)) {
      return response.status(400).json({
        success: false,
        message: 'Initial password must be 8-72 UTF-8 bytes and cannot contain only spaces.',
      })
    }
    if (await User.exists({ email })) {
      return response.status(409).json({ success: false, message: 'An account with this email already exists.' })
    }

    const lenderId = await allocateLenderId()
    const password = hasRequestedPassword ? requestedPassword : temporaryPassword()
    const lender = await User.create({
      name, email, phone, role: 'LENDER', lenderId, password,
      passwordChangeRequired: true, provisionedBy: request.user._id,
    })
    await recordAdminAction(request, 'LENDER_CREATED', 'User', lender._id, { lenderId, email })
    return response.status(201).json({
      success: true,
      message: 'Lender created. Share the temporary password securely; it is shown only once.',
      data: { lender: safeUser(lender), temporaryPassword: password },
    })
  } catch (error) {
    return next(error)
  }
}

export async function updateLender(request, response, next) {
  const { lenderId, action } = request.params
  if (!validId(lenderId) || !['suspend', 'activate', 'reset-password', 'delete'].includes(action)) {
    return response.status(400).json({ success: false, message: 'Invalid lender or action.' })
  }
  try {
    const lender = await User.findOne({ _id: lenderId, role: { $in: userRoles.lenders } }).select('+failedLoginAttempts +lockUntil +password')
    if (!lender) return response.status(404).json({ success: false, message: 'Lender not found.' })

    if (action === 'delete') {
      await User.deleteOne({ _id: lender._id })
      request.app.get('io')?.in(`user:${lender._id}`).disconnectSockets(true)
      await recordAdminAction(request, 'LENDER_DELETED', 'User', lender._id, { lenderId: lender.lenderId })
      return response.json({ success: true, message: 'Lender deleted.' })
    }
    if (action === 'suspend' || action === 'activate') {
      lender.isActive = action === 'activate'
      await lender.save()
      if (!lender.isActive) request.app.get('io')?.in(`user:${lender._id}`).disconnectSockets(true)
      await recordAdminAction(request, action === 'activate' ? 'LENDER_ACTIVATED' : 'LENDER_SUSPENDED', 'User', lender._id)
      return response.json({ success: true, message: `Lender ${action}d.`, data: { lender: safeUser(lender) } })
    }

    const password = temporaryPassword()
    lender.lenderId ||= await allocateLenderId()
    lender.role = 'LENDER'
    lender.provisionedBy = request.user._id
    lender.password = password
    lender.passwordChangeRequired = true
    lender.failedLoginAttempts = 0
    lender.lockUntil = null
    await lender.save()
    await recordAdminAction(request, 'LENDER_PASSWORD_RESET', 'User', lender._id, { lenderId: lender.lenderId })
    return response.json({
      success: true,
      message: 'Password reset. Share the temporary password securely; it is shown only once.',
      data: { lender: safeUser(lender), temporaryPassword: password },
    })
  } catch (error) {
    return next(error)
  }
}

export async function listBorrowers(request, response, next) {
  try {
    const borrowers = await User.find({ role: { $in: userRoles.borrowers } })
      .sort({ createdAt: -1 }).select('-password').lean()
    return response.json({ success: true, data: { borrowers } })
  } catch (error) {
    return next(error)
  }
}

export async function updateBorrower(request, response, next) {
  const { borrowerId, action } = request.params
  if (!validId(borrowerId) || !['block', 'unblock'].includes(action)) {
    return response.status(400).json({ success: false, message: 'Invalid borrower or action.' })
  }
  try {
    const borrower = await User.findOne({ _id: borrowerId, role: { $in: userRoles.borrowers } })
    if (!borrower) return response.status(404).json({ success: false, message: 'Borrower not found.' })
    borrower.isActive = action === 'unblock'
    await borrower.save()
    if (action === 'block') request.app.get('io')?.in(`user:${borrower._id}`).disconnectSockets(true)
    await recordAdminAction(request, `BORROWER_${action.replace('-', '_').toUpperCase()}`, 'User', borrower._id)
    return response.json({ success: true, data: { borrower: safeUser(borrower) } })
  } catch (error) {
    return next(error)
  }
}

export async function listLoans(request, response, next) {
  try {
    const status = typeof request.query.status === 'string' ? request.query.status.toUpperCase() : ''
    const loanStatuses = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'MORE_INFO_REQUIRED', 'PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'COMPLETED', 'REPAID', 'OVERDUE', 'DEFAULTED', 'REJECTED']
    if (status && !loanStatuses.includes(status)) {
      return response.status(400).json({ success: false, message: 'Choose a valid loan status filter.' })
    }
    const filter = status ? { status } : {}
    const loans = await Loan.find(filter).sort({ createdAt: -1 })
      .populate('borrower', 'name email kycStatus')
      .populate('lenderReview.reviewedBy', 'name email role')
      .populate('lenderReview.items.documentIds', 'type originalName')
      .populate('statusHistory.actor', 'name email role')
      .lean()
    const borrowerIds = [...new Set(loans.map((loan) => loan.borrower?._id?.toString()).filter(Boolean))]
    const applicationIds = [...new Set(loans.map((loan) => loan.kycApplication?.toString()).filter(Boolean))]
    const profiles = borrowerIds.length || applicationIds.length
      ? await KycApplication.find({
        $or: [
          ...(applicationIds.length ? [{ _id: { $in: applicationIds } }] : []),
          ...(borrowerIds.length ? [{ borrower: { $in: borrowerIds } }] : []),
        ],
      })
        .select('borrower status employment.monthlyIncome employment.otherMonthlyIncome employment.monthlyObligations')
        .lean()
      : []
    const profileById = new Map(profiles.map((profile) => [profile._id.toString(), profile]))
    const profileByBorrower = new Map(profiles.map((profile) => [profile.borrower.toString(), profile]))
    const loansWithBorrowerFinance = loans.map((loan) => {
      const profile = loan.kycApplication
        ? profileById.get(loan.kycApplication.toString())
        : profileByBorrower.get(loan.borrower?._id?.toString())
      const income = Number(profile?.employment?.monthlyIncome || 0)
        + Number(profile?.employment?.otherMonthlyIncome || 0)
      const obligations = Number(profile?.employment?.monthlyObligations || 0)
      return {
        ...loan,
        borrowerFinancials: {
          kycStatus: profile?.status || loan.borrower?.kycStatus || 'NOT_STARTED',
          monthlyIncome: profile ? income : null,
          monthlyObligations: profile ? obligations : null,
          debtToIncomePercent: loan.debtToIncomePercent ?? (profile && income ? Math.round((obligations / income) * 10000) / 100 : null),
          riskScore: loan.riskScore,
          riskGrade: loan.riskGrade,
        },
      }
    })
    return response.json({ success: true, data: { loans: loansWithBorrowerFinance } })
  } catch (error) {
    return next(error)
  }
}

export async function reviewLoan(request, response, next) {
  const { loanId, decision } = request.params
  const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''
  if (!validId(loanId) || !['approve', 'reject', 'more-info'].includes(decision)
    || reason.length > 1000
    || (decision !== 'approve' && reason.length < 10)) {
    return response.status(400).json({ success: false, message: 'Invalid loan or decision.' })
  }
  try {
    const pendingStatuses = ['PENDING', 'UNDER_REVIEW']
    const toStatus = decision === 'approve' ? 'APPROVED' : decision === 'reject' ? 'REJECTED' : 'MORE_INFO_REQUIRED'
    const update = { rejectionReason: decision === 'approve' ? '' : reason.slice(0, 1000) }
    const loan = await Loan.findOne({ _id: loanId, status: { $in: pendingStatuses } })
      .populate('borrower', 'name email')
    if (!loan) return response.status(409).json({ success: false, message: 'Loan is not pending review.' })
    if (decision === 'approve') {
      const interestRate = Number(request.body?.interestRate)
      const settings = await PlatformSettings.findById('platform').lean()
      const minimumRate = settings?.minimumInterestRate ?? 5
      const maximumRate = settings?.maximumInterestRate ?? 30
      const fundingWindowDays = Number(settings?.fundingWindowDays ?? process.env.LOAN_FUNDING_WINDOW_DAYS ?? 30)
      if (
        request.body?.interestRate === undefined
        || !Number.isFinite(interestRate)
        || interestRate < minimumRate
        || interestRate > maximumRate
        || Math.round(interestRate * 100) !== interestRate * 100
      ) {
        return response.status(400).json({
          success: false,
          message: `Set an annual interest rate from ${minimumRate}% to ${maximumRate}%, with up to two decimal places, before approving.`,
        })
      }
      if (!Number.isInteger(fundingWindowDays) || fundingWindowDays < 1 || fundingWindowDays > 180) {
        return response.status(500).json({ success: false, message: 'LOAN_FUNDING_WINDOW_DAYS must be between 1 and 180.' })
      }
      const kycApplication = loan.kycApplication
        ? await KycApplication.findOne({ _id: loan.kycApplication, borrower: loan.borrower._id }).select('status')
        : await KycApplication.findOne({ borrower: loan.borrower._id }).select('status')
      if (kycApplication?.status !== 'VERIFIED') {
        return response.status(409).json({
          success: false,
          code: 'KYC_REQUIRED',
          message: 'Only borrowers with verified KYC can have a loan approved.',
        })
      }
      const approvedAt = new Date()
      update.interestRate = interestRate
      update.riskGrade = loan.riskScore
        ? loan.riskGrade
        : await assessBorrowerRisk(loan.borrower._id, loan._id)
      update.approvedAt = approvedAt
      update.fundingDeadline = new Date(approvedAt.getTime() + fundingWindowDays * 24 * 60 * 60 * 1000)
    }
    Object.assign(loan, update)
    appendLoanStatus(loan, {
      toStatus,
      actor: request.user._id,
      actorRole: request.user.role,
      remark: reason || 'Loan approved by administrator.',
    })
    await loan.save()
    await recordAdminAction(request, `LOAN_${decision.replace('-', '_').toUpperCase()}`, 'Loan', loan._id, {
      reason,
      interestRate: update.interestRate,
    })
    if (decision === 'approve') await emitLoanApproved(request.app.get('io'), loan.toObject())
    else {
      const notification = await Notification.create({
        user: loan.borrower._id,
        title: 'Loan request update',
        message: (decision === 'reject'
          ? `Your request for ${loan.purpose} was not approved: ${reason}`
          : `Please provide additional information for ${loan.purpose}: ${reason}`).slice(0, 500),
        type: decision === 'reject' ? 'LOAN_REJECTED' : 'ADMIN_MESSAGE',
        loan: loan._id,
      })
      request.app.get('io')?.to(`user:${loan.borrower._id}`).emit('notificationCreated', notification.toObject())
      request.app.get('io')?.to(`user:${loan.borrower._id}`).emit('loanUpdated', loan.toObject())
    }
    if (loan.borrower?.email) {
      const emailMessage = decision === 'approve'
        ? `Your loan request for ${loan.purpose} was approved at ${loan.interestRate}% annual interest.`
        : decision === 'reject'
          ? `Your loan request for ${loan.purpose} was rejected: ${reason}`
          : `More information is required for your loan request for ${loan.purpose}: ${reason}`
      try {
        await sendStatusEmail(loan.borrower.email, 'PeerLend loan status update', emailMessage)
      } catch (emailError) {
        console.error(`Loan status was saved, but status email could not be sent: ${emailError.message}`)
      }
    }
    return response.json({ success: true, data: { loan } })
  } catch (error) {
    return next(error)
  }
}

export async function listTransactions(request, response, next) {
  try {
    const { type, status, from, to } = request.query
    const filter = {}
    const supportedTypes = ['ALL', 'FUNDING', 'REPAYMENT', 'REPAYMENT_RECEIVED', 'INTEREST', 'DEPOSIT', 'WITHDRAWAL', 'REFUND', 'PLATFORM_FEE']
    if (type !== undefined && (typeof type !== 'string' || !supportedTypes.includes(type.toUpperCase()))) {
      return response.status(400).json({ success: false, message: 'Invalid transaction type filter.' })
    }
    if (status !== undefined && (typeof status !== 'string' || !['ALL', 'PENDING', 'COMPLETED', 'FAILED'].includes(status.toUpperCase()))) {
      return response.status(400).json({ success: false, message: 'Invalid transaction status filter.' })
    }
    if (type && type.toUpperCase() !== 'ALL') filter.type = type.toUpperCase()
    if (status && status.toUpperCase() !== 'ALL') filter.status = status.toUpperCase()
    if (from || to) {
      filter.createdAt = {}
      if (from && (typeof from !== 'string' || Number.isNaN(Date.parse(from)))) {
        return response.status(400).json({ success: false, message: 'Invalid start date.' })
      }
      if (to && (typeof to !== 'string' || Number.isNaN(Date.parse(to)))) {
        return response.status(400).json({ success: false, message: 'Invalid end date.' })
      }
      if (from) filter.createdAt.$gte = new Date(from)
      if (to) {
        const endOfDay = new Date(to)
        endOfDay.setHours(23, 59, 59, 999)
        filter.createdAt.$lte = endOfDay
      }
      if (filter.createdAt.$gte && filter.createdAt.$lte && filter.createdAt.$gte > filter.createdAt.$lte) {
        return response.status(400).json({ success: false, message: 'Start date cannot be after end date.' })
      }
    }
    const page = Number(request.query.page || 1)
    const limit = Number(request.query.limit || 25)
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return response.status(400).json({ success: false, message: 'Page must be positive and limit must be from 1 to 100.' })
    }

    const userSearch = typeof request.query.user === 'string' ? request.query.user.trim() : ''
    const search = typeof request.query.search === 'string' ? request.query.search.trim() : ''
    if (userSearch.length > 100 || search.length > 100) {
      return response.status(400).json({ success: false, message: 'Transaction searches must be 100 characters or fewer.' })
    }
    const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (userSearch || search) {
      const getMatchingUserIds = async (value) => {
        if (!value) return []
        const regex = new RegExp(escapeRegex(value), 'i')
        const clauses = [{ name: regex }, { email: regex }, { lenderId: regex }]
        if (/^[0-9a-fA-F]{24}$/.test(value)) clauses.push({ _id: value })
        const users = await User.find({ $or: clauses }).select('_id').lean()
        return users.map((user) => user._id)
      }
      const [userIds, searchUserIds] = await Promise.all([
        getMatchingUserIds(userSearch),
        getMatchingUserIds(search),
      ])
      const conditions = []
      if (userSearch) {
        conditions.push({
          $or: [
            { user: { $in: userIds } },
            { borrower: { $in: userIds } },
            { lender: { $in: userIds } },
          ],
        })
      }
      if (search) {
        const regex = new RegExp(escapeRegex(search), 'i')
        conditions.push({
          $or: [
            { reference: regex },
            { user: { $in: searchUserIds } },
            { borrower: { $in: searchUserIds } },
            { lender: { $in: searchUserIds } },
          ],
        })
      }
      filter.$and = conditions
    }
    const [transactions, total] = await Promise.all([
      Transaction.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate('user', 'name email lenderId').populate('loan', 'purpose').lean(),
      Transaction.countDocuments(filter),
    ])
    return response.json({
      success: true,
      data: {
        transactions,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function listWithdrawalRequests(request, response, next) {
  try {
    const withdrawals = await Transaction.find({ type: 'WITHDRAWAL', status: 'PENDING' })
      .populate('user', 'name email lenderId')
      .sort({ createdAt: 1 })
      .lean()
    return response.json({ success: true, data: { withdrawals } })
  } catch (error) {
    return next(error)
  }
}

export async function reviewWithdrawalRequest(request, response, next) {
  const { transactionId, decision } = request.params
  if (!validId(transactionId) || !['approve', 'reject'].includes(decision)) {
    return response.status(400).json({ success: false, message: 'Invalid withdrawal request or decision.' })
  }

  const session = await mongoose.startSession()
  let withdrawal
  let notification
  let availableBalance
  try {
    await session.withTransaction(async () => {
      withdrawal = await Transaction.findOneAndUpdate(
        { _id: transactionId, type: 'WITHDRAWAL', status: 'PENDING' },
        {
          $set: {
            status: decision === 'approve' ? 'COMPLETED' : 'FAILED',
            failureReason: decision === 'reject' ? 'Withdrawal rejected by administrator.' : '',
          },
        },
        { returnDocument: 'after', session },
      )
      if (!withdrawal) {
        const error = new Error('This withdrawal request is no longer pending.')
        error.statusCode = 409
        throw error
      }
      if (decision === 'reject') {
        const account = await User.findByIdAndUpdate(
          withdrawal.user,
          { $inc: { walletBalance: withdrawal.amount } },
          { returnDocument: 'after', session },
        )
        availableBalance = account?.walletBalance
      } else {
        const account = await User.findById(withdrawal.user).select('walletBalance').session(session)
        availableBalance = account?.walletBalance
      }
      await AuditLog.create([{
        actor: request.user._id,
        action: decision === 'approve' ? 'WITHDRAWAL_APPROVED' : 'WITHDRAWAL_REJECTED',
        targetType: 'Transaction',
        targetId: withdrawal._id.toString(),
        ip: request.ip,
        details: { user: withdrawal.user.toString(), amount: withdrawal.amount },
      }], { session })
      notification = (await Notification.create([{
        user: withdrawal.user,
        title: decision === 'approve' ? 'Withdrawal approved' : 'Withdrawal declined',
        message: decision === 'approve'
          ? `Your test-mode withdrawal of $${withdrawal.amount.toFixed(2)} was approved.`
          : `Your test-mode withdrawal of $${withdrawal.amount.toFixed(2)} was declined and returned to your wallet.`,
        type: 'ADMIN_MESSAGE',
      }], { session }))[0]
    })
    request.app.get('io')?.to(`user:${withdrawal.user}`).emit('walletUpdated', {
      availableBalance,
      transaction: withdrawal.toObject(),
    })
    request.app.get('io')?.to('role:admin').emit('adminActivity', {
      type: decision === 'approve' ? 'WITHDRAWAL_APPROVED' : 'WITHDRAWAL_REJECTED',
      targetType: 'Transaction',
      targetId: withdrawal._id.toString(),
      createdAt: new Date(),
    })
    request.app.get('io')?.to(`user:${withdrawal.user}`).emit('notificationCreated', notification.toObject())
    const statusMessage = decision === 'approve' ? 'approved' : 'rejected'
    return response.json({
      success: true,
      message: `Withdrawal ${statusMessage}.`,
      data: { withdrawal },
    })
  } catch (error) {
    if (error.statusCode) return response.status(error.statusCode).json({ success: false, message: error.message })
    return next(error)
  } finally {
    await session.endSession()
  }
}

export async function listDisputes(request, response, next) {
  const status = typeof request.query.status === 'string' ? request.query.status.toUpperCase() : ''
  const statuses = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED']
  if (status && status !== 'ALL' && !statuses.includes(status)) {
    return response.status(400).json({ success: false, message: 'Choose a valid complaint status filter.' })
  }
  try {
    const filter = status && status !== 'ALL' ? { status } : {}
    const disputes = await Dispute.find(filter)
      .sort({ createdAt: -1 })
      .populate('borrower', 'name email phone')
      .populate('loan', 'applicationNumber purpose amount status')
      .populate('reviewedBy', 'name email')
      .lean()
    return response.json({ success: true, data: { disputes } })
  } catch (error) {
    return next(error)
  }
}

export async function updateDispute(request, response, next) {
  const { disputeId, action } = request.params
  const resolution = typeof request.body?.resolution === 'string' ? request.body.resolution.trim() : ''
  const statusByAction = { review: 'IN_REVIEW', resolve: 'RESOLVED', dismiss: 'DISMISSED' }
  if (!validId(disputeId) || !statusByAction[action]
    || (['resolve', 'dismiss'].includes(action) && !resolution)) {
    return response.status(400).json({
      success: false,
      message: 'Choose a valid complaint action and provide a resolution for closed complaints.',
    })
  }
  try {
    const dispute = await Dispute.findById(disputeId)
    if (!dispute) return response.status(404).json({ success: false, message: 'Complaint or dispute not found.' })
    dispute.status = statusByAction[action]
    dispute.adminResolution = resolution.slice(0, 1000)
    dispute.reviewedBy = request.user._id
    dispute.reviewedAt = new Date()
    await dispute.save()
    await recordAdminAction(request, `DISPUTE_${statusByAction[action]}`, 'Dispute', dispute._id, {
      resolution: dispute.adminResolution,
    })
    const notification = await Notification.create({
      user: dispute.borrower,
      title: 'Complaint status updated',
      message: action === 'review'
        ? 'An administrator is reviewing your complaint.'
        : `Your complaint was ${action === 'resolve' ? 'resolved' : 'dismissed'}: ${dispute.adminResolution}`,
      type: 'ADMIN_MESSAGE',
      loan: dispute.loan,
    })
    request.app.get('io')?.to(`user:${dispute.borrower}`).emit('notificationCreated', notification.toObject())
    const updated = await Dispute.findById(dispute._id)
      .populate('borrower', 'name email phone')
      .populate('loan', 'applicationNumber purpose amount status')
      .populate('reviewedBy', 'name email')
      .lean()
    return response.json({ success: true, message: `Complaint marked ${statusByAction[action].toLowerCase()}.`, data: { dispute: updated } })
  } catch (error) {
    return next(error)
  }
}

export async function getAuditLogs(request, response, next) {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(200)
      .populate('actor', 'name email').lean()
    return response.json({ success: true, data: { logs } })
  } catch (error) {
    return next(error)
  }
}

export async function getPlatformSettings(_request, response, next) {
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
        platformFeePercent: settings?.platformFeePercent ?? 0,
        fundingWindowDays: settings?.fundingWindowDays
          ?? Number(process.env.LOAN_FUNDING_WINDOW_DAYS || 30),
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function updatePlatformSettings(request, response, next) {
  const fields = [
    'minimumLoanAmount',
    'maximumLoanAmount',
    'minimumInterestRate',
    'maximumInterestRate',
    'maximumDebtToIncomePercent',
    'platformFeePercent',
    'fundingWindowDays',
  ]
  const values = Object.fromEntries(fields.map((field) => [field, Number(request.body?.[field])]))
  if (fields.some((field) => !Number.isFinite(values[field]))
    || values.minimumLoanAmount < 1
    || values.maximumLoanAmount < values.minimumLoanAmount
    || values.minimumInterestRate < 0
    || values.maximumInterestRate > 60
    || values.maximumInterestRate < values.minimumInterestRate
    || values.maximumDebtToIncomePercent < 10
    || values.maximumDebtToIncomePercent > 60
    || values.platformFeePercent < 0
    || values.platformFeePercent > 20
    || !Number.isInteger(values.fundingWindowDays)
    || values.fundingWindowDays < 1
    || values.fundingWindowDays > 180) {
    return response.status(400).json({
      success: false,
      message: 'Enter valid loan and interest limits, a 0-20% platform fee, a 1-180 day funding window, and a 10-60% debt-to-income limit.',
    })
  }
  try {
    const settings = await PlatformSettings.findByIdAndUpdate(
      'platform',
      { $set: values },
      { upsert: true, new: true, runValidators: true },
    )
    await recordAdminAction(request, 'PLATFORM_SETTINGS_UPDATED', 'PlatformSettings', 'platform', values)
    return response.json({ success: true, message: 'Platform settings saved.', data: { settings } })
  } catch (error) {
    return next(error)
  }
}
