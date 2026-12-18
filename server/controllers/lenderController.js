import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import AuditLog from '../models/AuditLog.js'
import Investment from '../models/Investment.js'
import KycApplication from '../models/KycApplication.js'
import KycDocument from '../models/KycDocument.js'
import Loan from '../models/Loan.js'
import Notification from '../models/Notification.js'
import Repayment from '../models/Repayment.js'
import Transaction from '../models/Transaction.js'
import User from '../models/User.js'
import { buildRepaymentSchedule, roundCurrency } from '../services/repaymentSchedule.js'
import { appendLoanStatus } from '../services/loanWorkflow.js'
import { emitAdminActivity, emitLoanFunded } from '../utils/loanEvents.js'

const walletTransactionTypes = ['DEPOSIT', 'WITHDRAWAL']
const minimumInvestmentAmount = 1
const lenderReviewStatuses = ['PENDING', 'SUBMITTED']
const lenderReviewSections = ['IDENTITY', 'ADDRESS', 'INCOME', 'BANK', 'REFERENCES']

function privateStorageDirectory() {
  return path.resolve(
    process.env.PRIVATE_UPLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../private_uploads'),
  )
}

function lenderSafeKyc(application) {
  if (!application) return null
  const data = application.toObject ? application.toObject() : { ...application }
  delete data.identity?.panEncrypted
  delete data.identity?.panFingerprint
  delete data.bank?.accountNumberEncrypted
  data.bank = {
    ...data.bank,
    accountNumberMasked: data.bank?.accountNumberLast4 ? `XXXX${data.bank.accountNumberLast4}` : '',
  }
  delete data.bank.accountNumberLast4
  return data
}

function fail(response, status, message) {
  return response.status(status).json({ success: false, message })
}

function pageOptions(query) {
  const page = Number(query.page ?? 1)
  const limit = Number(query.limit ?? 12)
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return null
  }
  return { page, limit }
}

function parseAmount(raw) {
  const amount = typeof raw === 'number' ? raw : Number(raw)
  if (
    raw === undefined
    || raw === ''
    || !Number.isFinite(amount)
    || amount < 0.01
    || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7
  ) {
    return null
  }
  return roundCurrency(amount)
}

function maskName(name = '') {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0].toUpperCase()).join('.') || 'P.B.'
}

function publicLoan(loan) {
  const fields = [
    '_id',
    'applicationNumber',
    'purposeCategory',
    'purpose',
    'description',
    'amount',
    'duration',
    'repaymentFrequency',
    'interestRate',
    'riskGrade',
    'status',
    'fundedAmount',
    'remainingAmount',
    'dueDate',
    'approvedAt',
    'fundingDeadline',
    'repaymentStartDate',
    'createdAt',
    'updatedAt',
  ]
  const data = Object.fromEntries(fields
    .filter((field) => loan[field] !== undefined)
    .map((field) => [field, loan[field]]))
  data.borrower = loan.borrower
    ? {
        initials: maskName(loan.borrower.name),
        kycVerified: loan.borrower.kycStatus === 'VERIFIED',
      }
    : null
  return data
}

function publicInvestment(investment) {
  const data = { ...investment }
  if (data.loan) data.loan = publicLoan(data.loan)
  return data
}

function marketplaceLoan(loan) {
  const data = publicLoan(loan)
  if (data.borrower && loan.borrower?.name) data.borrower.name = loan.borrower.name
  const schedule = Number.isFinite(loan.interestRate)
    ? buildRepaymentSchedule(
        loan.amount,
        loan.interestRate,
        loan.duration,
        loan.repaymentFrequency,
        loan.repaymentStartDate || new Date(),
      )
    : []
  data.emiAmount = schedule[0]?.amount ?? 0
  data.expectedInterest = roundCurrency(
    schedule.reduce((total, installment) => total + installment.interestAmount, 0),
  )
  data.daysLeft = loan.fundingDeadline
    ? Math.max(0, Math.ceil((new Date(loan.fundingDeadline) - Date.now()) / 86400000))
    : null
  return data
}

function incomeRange(monthlyIncome) {
  const amount = Number(monthlyIncome) || 0
  if (amount < 25000) return 'Below 25,000 / month'
  if (amount < 50000) return '25,000-49,999 / month'
  if (amount < 100000) return '50,000-99,999 / month'
  return '100,000+ / month'
}

function transactionReference() {
  return `PL-${randomUUID()}`
}

export async function fundLoan(request, response, next) {
  const amount = parseAmount(request.body?.amount)
  if (amount === null) return fail(response, 400, 'Enter a valid funding amount of at least 0.01 with no more than two decimal places.')
  if (amount < minimumInvestmentAmount) {
    return fail(response, 400, `The minimum test-mode investment is $${minimumInvestmentAmount.toFixed(2)}.`)
  }
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) return fail(response, 400, 'Invalid loan request ID.')

  const session = await mongoose.startSession()
  let committed
  try {
    await session.withTransaction(async () => {
      const loan = await Loan.findOne({
        _id: request.params.loanId,
        seedKey: { $exists: false },
      }).session(session)
      if (!loan) throw Object.assign(new Error('Loan request not found.'), { statusCode: 404 })
      if (loan.borrower.equals(request.user._id)) {
        throw Object.assign(new Error('You cannot fund your own loan request.'), { statusCode: 403 })
      }
      if (!['APPROVED', 'FUNDING'].includes(loan.status) || loan.remainingAmount <= 0) {
        throw Object.assign(new Error('This loan is not currently available for funding.'), { statusCode: 409 })
      }
      if (loan.fundingDeadline && loan.fundingDeadline <= new Date()) {
        throw Object.assign(new Error('The funding window for this loan has ended.'), { statusCode: 409 })
      }
      if (amount > loan.remainingAmount) {
        throw Object.assign(new Error(`Funding amount cannot exceed the remaining ${roundCurrency(loan.remainingAmount)}.`), { statusCode: 400 })
      }
      if (!Number.isFinite(loan.interestRate)) {
        throw Object.assign(new Error('This loan has no approved interest rate. Contact the administrator.'), { statusCode: 409 })
      }

      const account = await User.findOneAndUpdate(
        { _id: request.user._id, walletBalance: { $gte: amount } },
        { $inc: { walletBalance: -amount } },
        { returnDocument: 'after', session },
      )
      if (!account) {
        throw Object.assign(new Error('Your test wallet does not have enough available funds. Add funds and try again.'), { statusCode: 409 })
      }

      const remainingAmount = roundCurrency(loan.remainingAmount - amount)
      const fullyFunded = remainingAmount <= 0
      const now = new Date()
      const schedule = fullyFunded
        ? buildRepaymentSchedule(
            loan.amount,
            loan.interestRate,
            loan.duration,
            loan.repaymentFrequency,
            now,
          )
        : []
      const totalRepayable = roundCurrency(schedule.reduce((sum, item) => sum + item.amount, 0))
      const updatedLoan = await Loan.findOneAndUpdate(
        {
          _id: loan._id,
          seedKey: { $exists: false },
          status: { $in: ['APPROVED', 'FUNDING'] },
          remainingAmount: { $gte: amount },
          borrower: { $ne: request.user._id },
          $and: [
            { $or: [{ fundingDeadline: null }, { fundingDeadline: { $gt: now } }] },
          ],
        },
        [
          {
            $set: {
              fundedAmount: { $round: [{ $add: [{ $ifNull: ['$fundedAmount', 0] }, amount] }, 2] },
              remainingAmount: { $round: [{ $subtract: ['$remainingAmount', amount] }, 2] },
              status: {
                $cond: [
                  { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                  'ACTIVE',
                  'FUNDING',
                ],
              },
              repaymentStartDate: {
                $cond: [
                  { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                  { $ifNull: ['$repaymentStartDate', schedule[0]?.dueDate ?? now] },
                  '$repaymentStartDate',
                ],
              },
              dueDate: {
                $cond: [
                  { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                  { $ifNull: ['$dueDate', schedule[schedule.length - 1]?.dueDate ?? now] },
                  '$dueDate',
                ],
              },
              totalRepayable: {
                $cond: [
                  { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                  totalRepayable,
                  { $ifNull: ['$totalRepayable', 0] },
                ],
              },
              updatedAt: '$$NOW',
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true, session },
      )
      if (!updatedLoan) {
        throw Object.assign(new Error('This loan changed while you were funding it. Refresh and try again.'), { statusCode: 409 })
      }

      const investment = await Investment.findOneAndUpdate(
        { lender: request.user._id, loan: loan._id },
        {
          $inc: { amountInvested: amount },
          $set: { status: fullyFunded ? 'ACTIVE' : 'FUNDING' },
          $setOnInsert: { principalRepaid: 0, interestEarned: 0, expectedInterest: 0 },
        },
        { returnDocument: 'after', upsert: true, session, setDefaultsOnInsert: true },
      )
      const [transaction] = await Transaction.create([{
        user: request.user._id,
        lender: request.user._id,
        borrower: loan.borrower,
        loan: loan._id,
        amount,
        type: 'FUNDING',
        reference: transactionReference(),
        status: 'COMPLETED',
        simulated: true,
      }], { session })

      let borrowerWalletBalance = null
      let disbursementTransaction = null
      if (fullyFunded) {
        const expectedInterest = roundCurrency(schedule.reduce((sum, item) => sum + item.interestAmount, 0))
        await Repayment.insertMany(
          schedule.map((item) => ({ ...item, loan: loan._id })),
          { session, ordered: true },
        )
        await Investment.updateMany(
          { loan: loan._id },
          [{
            $set: {
              status: 'ACTIVE',
              expectedInterest: {
                $round: [{
                  $multiply: [{ $divide: ['$amountInvested', loan.amount] }, expectedInterest],
                }, 2],
              },
            },
          }],
          { session, updatePipeline: true },
        )
        const borrowerAccount = await User.findByIdAndUpdate(
          loan.borrower,
          { $inc: { walletBalance: loan.amount } },
          { returnDocument: 'after', session },
        )
        if (!borrowerAccount) {
          throw Object.assign(new Error('The borrower account could not receive the funded loan.'), { statusCode: 404 })
        }
        const [createdDisbursement] = await Transaction.create([{
          user: loan.borrower,
          borrower: loan.borrower,
          loan: loan._id,
          amount: loan.amount,
          type: 'DISBURSEMENT',
          reference: transactionReference(),
          status: 'COMPLETED',
          simulated: true,
        }], { session })
        borrowerWalletBalance = roundCurrency(borrowerAccount.walletBalance)
        disbursementTransaction = createdDisbursement.toObject()
      } else {
        investment.status = 'FUNDING'
        await investment.save({ session })
      }

      committed = {
        loanId: loan._id,
        transaction: transaction.toObject(),
        availableBalance: roundCurrency(account.walletBalance),
        borrowerWalletBalance,
        disbursementTransaction,
      }
    })

    const loan = await Loan.findById(committed.loanId)
      .populate('borrower', 'name profileImage kycStatus')
      .lean()
    try {
      await emitLoanFunded(
        request.app.get('io'),
        loan,
        committed.transaction,
        request.user._id.toString(),
      )
      if (committed.disbursementTransaction) {
        request.app.get('io')?.to(`user:${loan.borrower._id}`).emit('walletUpdated', {
          availableBalance: committed.borrowerWalletBalance,
          transaction: committed.disbursementTransaction,
        })
      }
    } catch (error) {
      console.error(`Funding ${committed.transaction._id} committed, but notifications could not be emitted: ${error.message}`)
    }

    return response.json({
      success: true,
      message: 'Test-mode funding recorded successfully.',
      data: {
        loan: publicLoan(loan),
        transaction: committed.transaction,
        availableBalance: committed.availableBalance,
      },
    })
  } catch (error) {
    if (error.statusCode) return fail(response, error.statusCode, error.message)
    return next(error)
  } finally {
    await session.endSession()
  }
}

async function getInvestmentRecords(lenderId) {
  return Investment.find({ lender: lenderId })
    .populate({
      path: 'loan',
      select: 'purpose amount duration repaymentFrequency interestRate riskGrade status dueDate repaymentStartDate',
      populate: { path: 'borrower', select: 'name kycStatus' },
    })
    .sort({ createdAt: -1 })
    .lean()
}

export async function getLenderSummary(request, response, next) {
  try {
    const [account, investments] = await Promise.all([
      User.findById(request.user._id).select('walletBalance'),
      getInvestmentRecords(request.user._id),
    ])
    const validInvestments = investments.filter((investment) => investment.loan)
    const loanIds = validInvestments.map((investment) => investment.loan._id)
    const repaymentRows = loanIds.length
      ? await Repayment.find({ loan: { $in: loanIds } }).select('loan dueDate amount paidAmount status').lean()
      : []
    const investmentByLoan = new Map(
      validInvestments.map((investment) => [investment.loan._id.toString(), investment]),
    )
    const overdueAmount = repaymentRows.reduce((total, repayment) => {
      const investment = investmentByLoan.get(repayment.loan.toString())
      if (!investment || (repayment.status !== 'OVERDUE' && repayment.dueDate >= new Date())) return total
      const share = investment.amountInvested / investment.loan.amount
      return total + Math.max(0, repayment.amount - repayment.paidAmount) * share
    }, 0)
    const totalInvested = validInvestments.reduce((total, investment) => total + investment.amountInvested, 0)
    const principalRepaid = validInvestments.reduce((total, investment) => total + investment.principalRepaid, 0)
    const totalInterestEarned = validInvestments.reduce((total, investment) => total + investment.interestEarned, 0)
    const pendingPrincipal = validInvestments.reduce(
      (total, investment) => total + Math.max(0, investment.amountInvested - investment.principalRepaid),
      0,
    )
    const expectedReturns = validInvestments.reduce(
      (total, investment) => total + Math.max(
        0,
        investment.amountInvested - investment.principalRepaid
          + investment.expectedInterest - investment.interestEarned,
      ),
      0,
    )
    const portfolio = validInvestments.reduce((result, investment) => {
      const status = investment.status || 'FUNDING'
      result[status] = (result[status] || 0) + 1
      return result
    }, {})
    const riskGradeDistribution = validInvestments.reduce((result, investment) => {
      const grade = investment.loan.riskGrade
      if (['A', 'B', 'C', 'D'].includes(grade)) result[grade] += 1
      return result
    }, { A: 0, B: 0, C: 0, D: 0 })
    const monthlyEarnings = await Transaction.aggregate([
      { $match: { user: request.user._id, type: 'INTEREST', status: 'COMPLETED' } },
      {
        $group: {
          _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ])

    return response.json({
      success: true,
      data: {
        stats: {
          totalInvested: roundCurrency(totalInvested),
          activeInvestments: validInvestments.filter(
            (investment) => ['FUNDING', 'ACTIVE', 'OVERDUE'].includes(investment.status),
          ).length,
          principalRepaid: roundCurrency(principalRepaid),
          pendingPrincipal: roundCurrency(pendingPrincipal),
          totalInterestEarned: roundCurrency(totalInterestEarned),
          expectedReturns: roundCurrency(expectedReturns),
          overdueAmount: roundCurrency(overdueAmount),
          availableBalance: roundCurrency(account?.walletBalance || 0),
        },
        portfolio,
        riskGradeDistribution,
        monthlyEarnings,
        investments: validInvestments.slice(0, 8).map(publicInvestment),
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getLenderRequests(request, response, next) {
  const pagination = pageOptions(request.query)
  if (!pagination) return fail(response, 400, 'Page must be positive and page size must be between 1 and 50.')

  try {
    const filter = {
      seedKey: { $exists: false },
      status: { $in: lenderReviewStatuses },
      borrower: { $ne: request.user._id },
    }
    const [loans, total] = await Promise.all([
      Loan.find(filter)
        .select('applicationNumber purposeCategory purpose description amount duration repaymentFrequency preferredInterestRate riskScore riskGrade status statusHistory createdAt borrower')
        .populate('borrower', 'name kycStatus')
        .sort({ createdAt: -1 })
        .skip((pagination.page - 1) * pagination.limit)
        .limit(pagination.limit)
        .lean(),
      Loan.countDocuments(filter),
    ])

    return response.json({
      success: true,
      data: {
        requests: loans,
        pagination: {
          ...pagination,
          total,
          totalPages: Math.ceil(total / pagination.limit),
        },
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getLenderRequestDetails(request, response, next) {
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
    return fail(response, 400, 'Invalid loan request ID.')
  }

  try {
    const loan = await Loan.findOne({
      _id: request.params.loanId,
      seedKey: { $exists: false },
      status: { $in: lenderReviewStatuses },
      borrower: { $ne: request.user._id },
    })
      .select('applicationNumber purposeCategory purpose description amount duration repaymentFrequency preferredInterestRate riskScore riskGrade status rejectionReason statusHistory lenderReview kycApplication createdAt borrower')
      .populate('borrower', 'name email phone kycStatus')
      .lean()
    if (!loan) return fail(response, 404, 'This request is no longer waiting for lender review.')

    const application = loan.kycApplication
      ? await KycApplication.findOne({ _id: loan.kycApplication, borrower: loan.borrower._id })
        .select('status currentStep personal identity.panMasked identity.aadhaarMasked identity.aadhaarLast4 employment bank.accountHolderName bank.bankName bank.accountNumberLast4 bank.ifsc bank.branchName references declarations reviewReason requiredFixes submittedAt reviewedAt')
      : await KycApplication.findOne({ borrower: loan.borrower._id })
        .select('status currentStep personal identity.panMasked identity.aadhaarMasked identity.aadhaarLast4 employment bank.accountHolderName bank.bankName bank.accountNumberLast4 bank.ifsc bank.branchName references declarations reviewReason requiredFixes submittedAt reviewedAt')
      .lean()
    const documents = application
      ? await KycDocument.find({ application: application._id })
        .select('type originalName mimeType size status reviewReason createdAt')
        .sort({ type: 1 })
        .lean()
      : []

    return response.json({
      success: true,
      data: {
        request: loan,
        kycApplication: lenderSafeKyc(application),
        documents,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function requestLoanCorrections(request, response, next) {
  const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId) || reason.length < 10 || reason.length > 1000) {
    return fail(response, 400, 'Enter a clear correction request between 10 and 1000 characters.')
  }

  try {
    const loan = await Loan.findOne({
      _id: request.params.loanId,
      seedKey: { $exists: false },
      status: { $in: lenderReviewStatuses },
      borrower: { $ne: request.user._id },
    }).populate('borrower', 'name email')
    if (!loan) return fail(response, 409, 'This request is no longer waiting for lender review.')
    appendLoanStatus(loan, {
      toStatus: 'MORE_INFO_REQUIRED',
      actor: request.user._id,
      actorRole: request.user.role,
      remark: reason,
    })
    loan.rejectionReason = reason
    await loan.save()

    const notification = await Notification.create({
      user: loan.borrower._id,
      title: 'Please update your loan request',
      message: `A lender requested a clarification for ${loan.purpose}: ${reason}`.slice(0, 500),
      type: 'ADMIN_MESSAGE',
      loan: loan._id,
    })
    const io = request.app.get('io')
    io?.to(`user:${loan.borrower._id}`).emit('notificationCreated', notification.toObject())
    io?.to(`user:${loan.borrower._id}`).emit('loanUpdated', { loan: loan.toObject() })
    io?.to('role:admin').emit('adminActivity', {
      type: 'LOAN_MORE_INFO_REQUESTED',
      loanId: loan._id,
      createdAt: loan.updatedAt,
    })

    return response.json({
      success: true,
      message: 'Correction request sent to the borrower. The application is now waiting for an update.',
      data: { request: loan },
    })
  } catch (error) {
    return next(error)
  }
}

export async function reviewLenderRequest(request, response, next) {
  const action = typeof request.body?.action === 'string' ? request.body.action.toUpperCase() : ''
  const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''
  const suppliedItems = Array.isArray(request.body?.items) ? request.body.items : []
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)
    || !['SUBMIT', 'RETURN', 'REJECT'].includes(action)
    || reason.length > 1000
    || (['RETURN', 'REJECT'].includes(action) && reason.length < 10)) {
    return fail(response, 400, 'Choose a valid review action and provide a reason of 10 to 1000 characters when returning or rejecting.')
  }

  const seenSections = new Set()
  const items = []
  for (const item of suppliedItems) {
    const section = typeof item?.section === 'string' ? item.section.toUpperCase() : ''
    const decision = typeof item?.decision === 'string' ? item.decision.toUpperCase() : ''
    const remark = typeof item?.remark === 'string' ? item.remark.trim() : ''
    const documentIds = Array.isArray(item?.documentIds) ? item.documentIds : []
    if (!lenderReviewSections.includes(section) || seenSections.has(section)
      || !['VERIFIED', 'NOT_VERIFIED', 'NEEDS_CORRECTION'].includes(decision)
      || remark.length > 1000
      || documentIds.some((id) => typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id))
      || new Set(documentIds).size !== documentIds.length) {
      return fail(response, 400, 'Each checklist section must have one valid decision and a remark of at most 1000 characters.')
    }
    seenSections.add(section)
    items.push({ section, decision, remark, documentIds, reviewedBy: request.user._id, reviewedAt: new Date() })
  }
  if (action === 'SUBMIT' && lenderReviewSections.some((section) => !seenSections.has(section))) {
    return fail(response, 400, 'Complete all five lender review checklist sections before sending this request to admin.')
  }
  if (action === 'SUBMIT' && items.some((item) => item.decision !== 'VERIFIED')) {
    return fail(response, 400, 'Return the request for correction when any checklist section is not verified.')
  }
  if (action === 'RETURN' && !items.some((item) => item.decision !== 'VERIFIED')) {
    return fail(response, 400, 'Mark at least one checklist section as not verified or needing correction.')
  }
  if (action === 'RETURN' && items.some((item) => item.decision !== 'VERIFIED' && item.remark.length < 10)) {
    return fail(response, 400, 'Add a clear correction instruction of at least 10 characters for each affected section.')
  }

  try {
    const loan = await Loan.findOne({
      _id: request.params.loanId,
      seedKey: { $exists: false },
      status: { $in: lenderReviewStatuses },
      borrower: { $ne: request.user._id },
    }).populate('borrower', 'name email')
    if (!loan) return fail(response, 409, 'This request is no longer waiting for lender review.')
    const application = loan.kycApplication
      ? await KycApplication.findOne({ _id: loan.kycApplication, borrower: loan.borrower._id }).select('_id')
      : await KycApplication.findOne({ borrower: loan.borrower._id }).select('_id')
    if (!application) return fail(response, 409, 'The KYC application linked to this request is unavailable.')

    const requestedDocumentIds = [...new Set(items.flatMap((item) => item.documentIds))]
    const reviewDocuments = requestedDocumentIds.length
      ? await KycDocument.find({
        _id: { $in: requestedDocumentIds },
        borrower: loan.borrower._id,
        application: application._id,
      }).select('_id type').lean()
      : []
    if (reviewDocuments.length !== requestedDocumentIds.length) {
      return fail(response, 400, 'One or more selected documents do not belong to this borrower’s KYC application.')
    }
    const documentTypesById = new Map(reviewDocuments.map((document) => [document._id.toString(), document.type]))
    const allowedDocumentTypes = {
      IDENTITY: ['PAN_CARD', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'SELFIE', 'SIGNATURE'],
      ADDRESS: ['ADDRESS_PROOF'],
      INCOME: ['INCOME_PROOF', 'LOAN_SUPPORT'],
      BANK: ['CANCELLED_CHEQUE'],
      REFERENCES: [],
    }
    if (items.some((item) => item.documentIds.some((id) => !allowedDocumentTypes[item.section].includes(documentTypesById.get(id))))) {
      return fail(response, 400, 'Selected documents must match their checklist section.')
    }

    const toStatus = action === 'SUBMIT' ? 'UNDER_REVIEW' : action === 'RETURN' ? 'MORE_INFO_REQUIRED' : 'REJECTED'
    const correctionDetails = items
      .filter((item) => item.decision !== 'VERIFIED')
      .map((item) => {
        const documentLabels = item.documentIds
          .map((id) => documentTypesById.get(id))
          .filter(Boolean)
          .join(', ')
        return `${item.section}${documentLabels ? ` (${documentLabels})` : ''}: ${item.decision.replaceAll('_', ' ')} — ${item.remark}`
      })
    const statusRemark = (action === 'RETURN' ? `${reason}\n${correctionDetails.join('\n')}` : reason)
      .trim()
      .slice(0, 1000)
      || 'Lender completed the verification checklist and sent the request for administrator approval.'
    loan.lenderReview = {
      items,
      reviewedBy: request.user._id,
      reviewedAt: new Date(),
      remark: statusRemark,
    }
    loan.rejectionReason = action === 'SUBMIT' ? '' : statusRemark
    appendLoanStatus(loan, { toStatus, actor: request.user._id, actorRole: request.user.role, remark: statusRemark })
    if (action === 'RETURN') {
      const affectedItems = items.filter((item) => item.decision !== 'VERIFIED')
      const requiredFixes = [
        ...affectedItems.flatMap((item) => item.documentIds.length
          ? item.documentIds.map((id) => `DOC:${documentTypesById.get(id)}`)
          : [`SECTION:${item.section}`]),
      ]
      const applicationForCorrection = await KycApplication.findById(application._id)
      applicationForCorrection.status = 'RESUBMISSION_REQUIRED'
      applicationForCorrection.reviewReason = statusRemark
      applicationForCorrection.requiredFixes = [...new Set(requiredFixes)]
      applicationForCorrection.reviewedAt = new Date()
      applicationForCorrection.reviewedBy = request.user._id
      await applicationForCorrection.save()
      await User.updateOne({ _id: loan.borrower._id }, { $set: { kycStatus: 'RESUBMISSION_REQUIRED' } })
    }
    await loan.save()

    await AuditLog.create({
      actor: request.user._id,
      action: `LENDER_LOAN_${action}`,
      targetType: 'Loan',
      targetId: loan._id.toString(),
      ip: request.ip,
      details: { status: toStatus, reason, checklist: items.map(({ section, decision, remark, documentIds }) => ({ section, decision, remark, documentIds })) },
    })

    const message = action === 'SUBMIT'
      ? `Lender review is complete for ${loan.purpose}. Your request is now pending administrator approval.`
      : action === 'RETURN'
        ? `Please update ${loan.purpose}: ${statusRemark}`
        : `Your request for ${loan.purpose} was declined after lender review: ${reason}`
    const notification = await Notification.create({
      user: loan.borrower._id,
      title: action === 'SUBMIT' ? 'Lender review completed' : action === 'RETURN' ? 'Please update your loan request' : 'Loan request update',
      message: message.slice(0, 500),
      type: action === 'REJECT' ? 'LOAN_REJECTED' : 'ADMIN_MESSAGE',
      loan: loan._id,
    })
    const io = request.app.get('io')
    io?.to(`user:${loan.borrower._id}`).emit('notificationCreated', notification.toObject())
    io?.to(`user:${loan.borrower._id}`).emit('loanUpdated', { loan: loan.toObject() })
    if (action === 'RETURN') {
      io?.to(`user:${loan.borrower._id}`).emit('kycStatusChanged', {
        status: 'RESUBMISSION_REQUIRED',
        applicationId: application._id,
        reason: statusRemark,
        requiredFixes: [...new Set(items.filter((item) => item.decision !== 'VERIFIED').flatMap((item) => (
          item.documentIds.length
            ? item.documentIds.map((id) => `DOC:${documentTypesById.get(id)}`)
            : [`SECTION:${item.section}`]
        )))],
      })
    }
    io?.to('role:admin').emit('adminActivity', { type: `LENDER_LOAN_${action}`, loanId: loan._id, createdAt: loan.updatedAt })
    return response.json({ success: true, message, data: { loan } })
  } catch (error) {
    return next(error)
  }
}

export async function downloadLenderRequestDocument(request, response, next) {
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)
    || !/^[0-9a-fA-F]{24}$/.test(request.params.documentId)) {
    return fail(response, 400, 'Invalid loan or document ID.')
  }
  try {
    const loan = await Loan.findOne({
      _id: request.params.loanId,
      seedKey: { $exists: false },
      status: { $in: lenderReviewStatuses },
      borrower: { $ne: request.user._id },
    }).select('borrower kycApplication')
    if (!loan) return fail(response, 404, 'This loan request is not available for lender review.')
    const application = loan.kycApplication
      ? await KycApplication.findOne({ _id: loan.kycApplication, borrower: loan.borrower }).select('_id')
      : await KycApplication.findOne({ borrower: loan.borrower }).select('_id')
    if (!application) return fail(response, 404, 'The borrower KYC application is unavailable.')
    const document = await KycDocument.findOne({
      _id: request.params.documentId,
      borrower: loan.borrower,
      application: application._id,
    }).select('storageName mimeType type')
    if (!document) return fail(response, 404, 'KYC document not found.')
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

export async function getMarketplace(request, response, next) {
  const pagination = pageOptions(request.query)
  if (!pagination) return fail(response, 400, 'Page must be positive and page size must be between 1 and 50.')

  const numericFilters = ['minAmount', 'maxAmount', 'minRate', 'maxRate', 'tenure']
  const filters = {}
  for (const name of numericFilters) {
    if (request.query[name] === undefined || request.query[name] === '') continue
    const value = Number(request.query[name])
    if (!Number.isFinite(value) || value < 0) return fail(response, 400, `Invalid ${name} filter.`)
    filters[name] = value
  }
  if (filters.tenure !== undefined && (!Number.isInteger(filters.tenure) || filters.tenure > 60)) {
    return fail(response, 400, 'Tenure must be a whole number between 1 and 60 months.')
  }
  if (filters.tenure === 0) return fail(response, 400, 'Tenure must be a whole number between 1 and 60 months.')
  if (filters.minAmount !== undefined && filters.maxAmount !== undefined && filters.minAmount > filters.maxAmount) {
    return fail(response, 400, 'Minimum amount cannot exceed maximum amount.')
  }
  if (filters.minRate !== undefined && filters.maxRate !== undefined && filters.minRate > filters.maxRate) {
    return fail(response, 400, 'Minimum interest rate cannot exceed maximum interest rate.')
  }
  if (request.query.riskGrade && !['A', 'B', 'C', 'D', 'UNRATED'].includes(request.query.riskGrade)) {
    return fail(response, 400, 'Risk grade must be A, B, C, D, or UNRATED.')
  }
  if (request.query.sort && !['newest', 'highest-interest', 'lowest-risk'].includes(request.query.sort)) {
    return fail(response, 400, 'Choose a supported marketplace sort order.')
  }

  try {
    const query = {
      seedKey: { $exists: false },
      status: { $in: ['APPROVED', 'FUNDING'] },
      remainingAmount: { $gt: 0 },
      borrower: { $ne: request.user._id },
      $and: [
        { $or: [{ fundingDeadline: null }, { fundingDeadline: { $gt: new Date() } }] },
      ],
    }
    if (filters.minAmount !== undefined || filters.maxAmount !== undefined) {
      query.amount = {}
      if (filters.minAmount !== undefined) query.amount.$gte = filters.minAmount
      if (filters.maxAmount !== undefined) query.amount.$lte = filters.maxAmount
    }
    if (filters.minRate !== undefined || filters.maxRate !== undefined) {
      query.interestRate = {}
      if (filters.minRate !== undefined) query.interestRate.$gte = filters.minRate
      if (filters.maxRate !== undefined) query.interestRate.$lte = filters.maxRate
    }
    if (filters.tenure !== undefined) query.duration = filters.tenure
    if (request.query.riskGrade) query.riskGrade = request.query.riskGrade

    const search = typeof request.query.search === 'string' ? request.query.search.trim() : ''
    if (search.length > 100) return fail(response, 400, 'Search must be 100 characters or fewer.')
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      query.$and.push({ $or: [
        { purpose: new RegExp(escaped, 'i') },
        { description: new RegExp(escaped, 'i') },
      ] })
    }

    const sort = request.query.sort === 'highest-interest'
      ? { interestRate: -1, createdAt: -1 }
      : request.query.sort === 'lowest-risk'
        ? { riskGrade: 1, createdAt: -1 }
        : { createdAt: -1 }
    const [loans, total, account] = await Promise.all([
      Loan.find(query)
        .select('applicationNumber purposeCategory purpose description amount duration repaymentFrequency interestRate riskGrade status fundedAmount remainingAmount dueDate approvedAt fundingDeadline repaymentStartDate createdAt updatedAt borrower')
        .populate('borrower', 'name kycStatus')
        .sort(sort)
        .skip((pagination.page - 1) * pagination.limit)
        .limit(pagination.limit)
        .lean(),
      Loan.countDocuments(query),
      User.findById(request.user._id).select('walletBalance'),
    ])
    const borrowerIds = [...new Set(loans.map((loan) => loan.borrower?._id?.toString()).filter(Boolean))]
    const kycProfiles = borrowerIds.length
      ? await KycApplication.find({ borrower: { $in: borrowerIds } }).select('borrower employment.monthlyIncome employment.otherMonthlyIncome').lean()
      : []
    const incomeByBorrower = new Map(kycProfiles.filter((profile) => profile.borrower).map((profile) => [
      profile.borrower.toString(),
      Number(profile.employment?.monthlyIncome || 0) + Number(profile.employment?.otherMonthlyIncome || 0),
    ]))
    const safeLoans = loans.map((loan) => {
      const data = marketplaceLoan(loan)
      if (data.borrower) {
        const borrowerId = loan.borrower?._id?.toString()
        data.borrower.incomeRange = incomeRange(borrowerId ? incomeByBorrower.get(borrowerId) : 0)
      }
      return data
    })
    return response.json({
      success: true,
      data: {
        loans: safeLoans,
        pagination: {
          ...pagination,
          total,
          totalPages: Math.ceil(total / pagination.limit),
        },
        availableBalance: roundCurrency(account?.walletBalance || 0),
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getMarketplaceLoanDetails(request, response, next) {
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
    return fail(response, 400, 'Invalid loan request ID.')
  }

  try {
    const loan = await Loan.findOne({
      _id: request.params.loanId,
      seedKey: { $exists: false },
      status: { $in: ['APPROVED', 'FUNDING'] },
      remainingAmount: { $gt: 0 },
      borrower: { $ne: request.user._id },
      $or: [{ fundingDeadline: null }, { fundingDeadline: { $gt: new Date() } }],
    })
      .select('applicationNumber purposeCategory purpose description amount duration repaymentFrequency interestRate riskGrade status fundedAmount remainingAmount dueDate approvedAt fundingDeadline repaymentStartDate createdAt updatedAt borrower')
      .populate('borrower', 'name kycStatus')
      .lean()
    if (!loan) return fail(response, 404, 'This loan is no longer available in the marketplace.')

    const priorLoans = await Loan.find({
      borrower: loan.borrower._id,
      _id: { $ne: loan._id },
      status: { $in: ['ACTIVE', 'FUNDED', 'COMPLETED', 'REPAID', 'OVERDUE', 'DEFAULTED'] },
    }).select('status').lean()
    const kycProfile = await KycApplication.findOne({ borrower: loan.borrower._id })
      .select('employment.monthlyIncome employment.otherMonthlyIncome').lean()
    const income = Number(kycProfile?.employment?.monthlyIncome || 0) + Number(kycProfile?.employment?.otherMonthlyIncome || 0)
    const repaymentHistory = {
      completed: priorLoans.filter((item) => ['COMPLETED', 'REPAID'].includes(item.status)).length,
      overdue: priorLoans.filter((item) => item.status === 'OVERDUE').length,
      defaulted: priorLoans.filter((item) => item.status === 'DEFAULTED').length,
      active: priorLoans.filter((item) => ['ACTIVE', 'FUNDED'].includes(item.status)).length,
    }
    const emiPreview = Number.isFinite(loan.interestRate)
      ? buildRepaymentSchedule(
          loan.amount,
          loan.interestRate,
          loan.duration,
          loan.repaymentFrequency,
          loan.repaymentStartDate || new Date(),
        )
      : []

    return response.json({
      success: true,
      data: {
        loan: marketplaceLoan(loan),
        borrowerProfile: {
          initials: maskName(loan.borrower.name),
          kycVerified: loan.borrower.kycStatus === 'VERIFIED',
          riskGrade: loan.riskGrade || 'UNRATED',
          incomeRange: incomeRange(income),
          repaymentHistory,
        },
        emiPreview,
        expectedInterest: roundCurrency(emiPreview.reduce((sum, item) => sum + item.interestAmount, 0)),
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getInvestments(request, response, next) {
  const pagination = pageOptions(request.query)
  if (!pagination) return fail(response, 400, 'Page must be positive and page size must be between 1 and 50.')
  try {
    const [investments, total] = await Promise.all([
      Investment.find({ lender: request.user._id })
        .populate({
          path: 'loan',
          select: 'purpose amount duration repaymentFrequency interestRate riskGrade status dueDate borrower',
          populate: { path: 'borrower', select: 'name kycStatus' },
        })
        .sort({ createdAt: -1 })
        .skip((pagination.page - 1) * pagination.limit)
        .limit(pagination.limit)
        .lean(),
      Investment.countDocuments({ lender: request.user._id }),
    ])
    const loanIds = investments.map((investment) => investment.loan?._id).filter(Boolean)
    const nextRepayments = loanIds.length
      ? await Repayment.find({ loan: { $in: loanIds }, status: { $ne: 'PAID' } })
        .sort({ dueDate: 1 })
        .select('loan dueDate amount paidAmount status')
        .lean()
      : []
    const nextByLoan = new Map()
    for (const repayment of nextRepayments) {
      const key = repayment.loan.toString()
      if (!nextByLoan.has(key)) nextByLoan.set(key, repayment)
    }
    return response.json({
      success: true,
      data: {
        investments: investments.map((investment) => ({
          ...publicInvestment(investment),
          nextRepayment: nextByLoan.get(investment.loan?._id?.toString()) || null,
        })),
        pagination: { ...pagination, total, totalPages: Math.ceil(total / pagination.limit) },
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getInvestmentDetails(request, response, next) {
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.investmentId)) {
    return fail(response, 400, 'Invalid investment ID.')
  }
  try {
    const investment = await Investment.findOne({
      _id: request.params.investmentId,
      lender: request.user._id,
    })
      .populate({
        path: 'loan',
        select: 'purpose amount duration repaymentFrequency interestRate riskGrade status dueDate borrower',
        populate: { path: 'borrower', select: 'name kycStatus' },
      })
      .lean()
    if (!investment) return fail(response, 404, 'Investment not found.')
    const [repayments, transactions] = await Promise.all([
      Repayment.find({ loan: investment.loan._id }).sort({ installmentNumber: 1 }).lean(),
      Transaction.find({
        user: request.user._id,
        loan: investment.loan._id,
        type: { $in: ['REPAYMENT_RECEIVED', 'INTEREST'] },
      }).sort({ createdAt: -1 }).lean(),
    ])
    return response.json({
      success: true,
      data: {
        investment: publicInvestment(investment),
        repayments: repayments.map((repayment) => {
          const share = investment.loan.amount > 0
            ? investment.amountInvested / investment.loan.amount
            : 0
          return {
            ...repayment,
            principalAmount: roundCurrency(repayment.principalAmount * share),
            interestAmount: roundCurrency(repayment.interestAmount * share),
            amount: roundCurrency(repayment.amount * share),
            paidAmount: roundCurrency(repayment.paidAmount * share),
            principalPaid: roundCurrency(repayment.principalPaid * share),
            interestPaid: roundCurrency(repayment.interestPaid * share),
          }
        }),
        transactions,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getLenderRepayments(request, response, next) {
  try {
    const investments = await Investment.find({ lender: request.user._id })
      .select('loan amountInvested')
      .lean()
    const investmentByLoan = new Map(investments.map((item) => [item.loan.toString(), item]))
    const loanIds = investments.map((item) => item.loan)
    const [repayments, received] = loanIds.length
      ? await Promise.all([
          Repayment.find({ loan: { $in: loanIds } })
            .populate('loan', 'purpose amount status borrower')
            .sort({ dueDate: 1 })
            .lean(),
          Transaction.find({
            user: request.user._id,
            type: { $in: ['REPAYMENT_RECEIVED', 'INTEREST'] },
          }).populate('loan', 'purpose').sort({ createdAt: -1 }).limit(100).lean(),
        ])
      : [[], []]

    const now = new Date()
    const items = repayments.map((repayment) => {
      const investment = investmentByLoan.get(repayment.loan._id.toString())
      const share = investment && repayment.loan.amount
        ? investment.amountInvested / repayment.loan.amount
        : 0
      return {
        ...repayment,
        loan: {
          _id: repayment.loan._id,
          purpose: repayment.loan.purpose,
          status: repayment.loan.status,
        },
        lenderAmount: roundCurrency(repayment.amount * share),
        lenderReceived: roundCurrency(repayment.paidAmount * share),
        daysOverdue: repayment.dueDate < now
          ? Math.max(1, Math.floor((now.getTime() - repayment.dueDate.getTime()) / 86400000))
          : 0,
      }
    })
    const nextThirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    return response.json({
      success: true,
      data: {
        upcoming: items.filter((item) => (
          ['UPCOMING', 'PARTIAL'].includes(item.status) && item.dueDate >= now && item.dueDate <= nextThirtyDays
        )),
        overdue: items.filter((item) => item.status === 'OVERDUE' || (
          item.status !== 'PAID' && item.dueDate < now
        )),
        schedule: items,
        received,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getWallet(request, response, next) {
  try {
    const [account, investments, pendingWithdrawals, recentTransactions] = await Promise.all([
      User.findById(request.user._id).select('walletBalance'),
      Investment.find({ lender: request.user._id }).select('amountInvested principalRepaid interestEarned').lean(),
      Transaction.aggregate([
        { $match: { user: request.user._id, type: 'WITHDRAWAL', status: 'PENDING' } },
        { $group: { _id: null, amount: { $sum: '$amount' } } },
      ]),
      Transaction.find({ user: request.user._id, type: { $in: walletTransactionTypes } })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ])
    return response.json({
      success: true,
      data: {
        availableBalance: roundCurrency(account?.walletBalance || 0),
        lockedAmount: roundCurrency(investments.reduce(
          (sum, item) => sum + Math.max(0, item.amountInvested - item.principalRepaid),
          0,
        )),
        totalReturns: roundCurrency(investments.reduce((sum, item) => sum + item.interestEarned, 0)),
        pendingWithdrawals: roundCurrency(pendingWithdrawals[0]?.amount || 0),
        transactions: recentTransactions,
        mode: 'TEST',
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function addWalletFunds(request, response, next) {
  const amount = parseAmount(request.body?.amount)
  if (amount === null) return fail(response, 400, 'Enter a valid amount of at least 0.01 with no more than two decimal places.')

  const session = await mongoose.startSession()
  let transaction
  let availableBalance
  try {
    await session.withTransaction(async () => {
      const account = await User.findByIdAndUpdate(
        request.user._id,
        { $inc: { walletBalance: amount } },
        { returnDocument: 'after', session },
      )
      if (!account) throw Object.assign(new Error('Lender account not found.'), { statusCode: 404 })
      availableBalance = roundCurrency(account.walletBalance)
      ;[transaction] = await Transaction.create([{
        user: request.user._id,
        amount,
        type: 'DEPOSIT',
        reference: transactionReference(),
        status: 'COMPLETED',
        simulated: true,
      }], { session })
    })
    const io = request.app.get('io')
    io?.to(`user:${request.user._id}`).emit('walletUpdated', {
      availableBalance,
      transaction: transaction.toObject(),
    })
    emitAdminActivity(io, {
      type: 'WALLET_DEPOSIT',
      targetType: 'Transaction',
      targetId: transaction._id,
      createdAt: transaction.createdAt,
    })
    return response.status(201).json({
      success: true,
      message: 'Test-mode funds added to your wallet.',
      data: { transaction },
    })
  } catch (error) {
    if (error.statusCode) return fail(response, error.statusCode, error.message)
    return next(error)
  } finally {
    await session.endSession()
  }
}

export async function requestWalletWithdrawal(request, response, next) {
  const amount = parseAmount(request.body?.amount)
  if (amount === null) return fail(response, 400, 'Enter a valid withdrawal amount of at least 0.01.')

  const session = await mongoose.startSession()
  let transaction
  let availableBalance
  try {
    await session.withTransaction(async () => {
      const account = await User.findOneAndUpdate(
        { _id: request.user._id, walletBalance: { $gte: amount } },
        { $inc: { walletBalance: -amount } },
        { returnDocument: 'after', session },
      )
      if (!account) throw Object.assign(new Error('Insufficient available wallet balance.'), { statusCode: 409 })
      availableBalance = roundCurrency(account.walletBalance)
      ;[transaction] = await Transaction.create([{
        user: request.user._id,
        amount,
        type: 'WITHDRAWAL',
        reference: transactionReference(),
        status: 'PENDING',
        simulated: true,
      }], { session })
    })
    const io = request.app.get('io')
    io?.to(`user:${request.user._id}`).emit('walletUpdated', {
      availableBalance,
      transaction: transaction.toObject(),
    })
    emitAdminActivity(io, {
      type: 'WITHDRAWAL_REQUESTED',
      targetType: 'Transaction',
      targetId: transaction._id,
      createdAt: transaction.createdAt,
    })
    return response.status(201).json({
      success: true,
      message: 'Test-mode withdrawal request sent to the admin for approval.',
      data: { transaction },
    })
  } catch (error) {
    if (error.statusCode) return fail(response, error.statusCode, error.message)
    return next(error)
  } finally {
    await session.endSession()
  }
}

export async function getLenderProfile(request, response, next) {
  try {
    const user = await User.findById(request.user._id)
      .select('name email phone lenderId kycStatus bankDetails notificationPreferences')
      .lean()
    if (!user) return fail(response, 404, 'Lender account not found.')
    return response.json({ success: true, data: { profile: user } })
  } catch (error) {
    return next(error)
  }
}

export async function updateLenderProfile(request, response, next) {
  const bankDetails = request.body?.bankDetails
  const preferences = request.body?.notificationPreferences
  const hasBankDetails = bankDetails && (
    String(bankDetails.bankName || '').trim()
    || String(bankDetails.accountHolder || '').trim()
    || String(bankDetails.accountNumberLast4 || '').trim()
  )
  if (bankDetails !== undefined && (
    !bankDetails
    || typeof bankDetails.bankName !== 'string'
    || bankDetails.bankName.trim().length > 100
    || typeof bankDetails.accountHolder !== 'string'
    || bankDetails.accountHolder.trim().length > 100
    || typeof bankDetails.accountNumberLast4 !== 'string'
    || (hasBankDetails && (
      !bankDetails.bankName.trim()
      || !bankDetails.accountHolder.trim()
      || !/^\d{4}$/.test(bankDetails.accountNumberLast4)
    ))
  )) {
    return fail(response, 400, 'Provide all bank details, using exactly four account-number digits, or leave every field blank.')
  }
  if (preferences !== undefined && (
    !preferences
    || typeof preferences.inApp !== 'boolean'
    || typeof preferences.email !== 'boolean'
  )) {
    return fail(response, 400, 'Notification preferences must include in-app and email settings.')
  }

  try {
    const update = {}
    if (bankDetails !== undefined) {
      update.bankDetails = {
        bankName: bankDetails.bankName.trim(),
        accountHolder: bankDetails.accountHolder.trim(),
        accountNumberLast4: bankDetails.accountNumberLast4,
      }
    }
    if (preferences !== undefined) update.notificationPreferences = preferences
    const profile = await User.findByIdAndUpdate(request.user._id, update, {
      returnDocument: 'after',
      runValidators: true,
    }).select('name email phone lenderId kycStatus bankDetails notificationPreferences')
    if (!profile) return fail(response, 404, 'Lender account not found.')
    return response.json({ success: true, message: 'Profile settings updated.', data: { profile } })
  } catch (error) {
    return next(error)
  }
}
