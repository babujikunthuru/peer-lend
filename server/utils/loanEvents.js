import Notification from '../models/Notification.js'
import Investment from '../models/Investment.js'
import User from '../models/User.js'

const lenderLoanFields = [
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

function borrowerInitials(name = '') {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0].toUpperCase()).join('.') || 'P.B.'
}

function loanPayload(loan, transaction, includeAddress = false) {
  const publicLoan = includeAddress
    ? { ...loan }
    : Object.fromEntries(lenderLoanFields
      .filter((field) => loan[field] !== undefined)
      .map((field) => [field, loan[field]]))
  if (!includeAddress && loan.borrower?.name) {
    publicLoan.borrower = {
      initials: borrowerInitials(loan.borrower.name),
      kycVerified: loan.borrower.kycStatus === 'VERIFIED',
    }
  }

  return {
    loan: includeAddress ? loan : publicLoan,
    transaction: transaction
      ? {
          _id: transaction._id,
          loan: transaction.loan,
          amount: transaction.amount,
          type: transaction.type,
          status: transaction.status,
          reference: transaction.reference,
          createdAt: transaction.createdAt,
          simulated: true,
        }
      : null,
  }
}

async function createNotification(io, userId, details, loanId) {
  const notification = await Notification.create({
    user: userId,
    ...details,
    loan: loanId,
  })
  const payload = {
    ...notification.toObject(),
    loanId: notification.loan?.toString() ?? null,
  }

  io.to(`user:${userId}`).emit('notificationCreated', payload)
  return payload
}

async function notifyLenders(io, borrowerId, details, loanId) {
  const lenders = await User.find({
    role: { $in: ['LENDER', 'lender', 'BOTH', 'both'] },
    isActive: true,
    _id: { $ne: borrowerId },
  }).select('_id').lean()

  if (lenders.length === 0) return []

  const notifications = await Notification.insertMany(
    lenders.map((lender) => ({
      user: lender._id,
      ...details,
      loan: loanId,
    })),
  )

  for (const notification of notifications) {
    io.to(`user:${notification.user}`).emit('notificationCreated', {
      ...notification.toObject(),
      loanId: notification.loan?.toString() ?? null,
    })
  }

  return notifications
}

export async function emitLoanCreated(io, loan, borrowerId) {
  io.to('role:admin').emit('adminActivity', {
    type: 'LOAN_SUBMITTED',
    loanId: loan._id,
    createdAt: loan.createdAt,
  })
  io.to(`user:${borrowerId}`).emit('loanCreated', loanPayload(loan, null, true))
  await createNotification(io, borrowerId, {
    type: 'LOAN_SUBMITTED',
    title: 'Loan application submitted',
    message: `Your request for ${loan.purpose} was submitted and is waiting for lender review.`,
  }, loan._id)
  await notifyLenders(io, borrowerId, {
    type: 'LOAN_SUBMITTED',
    title: 'New borrower request to review',
    message: `${loan.purpose} · $${Number(loan.amount).toFixed(2)}. Review the request and contact the borrower if anything needs clarification.`,
  }, loan._id)
}

export function emitAdminActivity(io, { type, targetType, targetId, createdAt = new Date() }) {
  io?.to('role:admin').emit('adminActivity', {
    type,
    targetType,
    targetId: String(targetId),
    createdAt,
  })
}

export async function emitLoanApproved(io, loan) {
  const borrowerId = loan.borrower?._id?.toString() ?? loan.borrower?.toString()
  if (!borrowerId) return

  const payload = loanPayload(loan, null, true)
  io.to('role:lender').emit('loanApproved', {
    loanId: loan._id,
    status: loan.status,
    createdAt: loan.createdAt,
  })
  io.to(`user:${borrowerId}`).emit('loanApproved', payload)
  io.to(`user:${borrowerId}`).emit('loanUpdated', payload)
  await createNotification(io, borrowerId, {
    type: 'LOAN_APPROVED',
    title: 'Your loan request was approved',
    message: `Your request for ${loan.purpose} is approved and ready for community funding.`,
  }, loan._id)
  await notifyLenders(io, borrowerId, {
    type: 'LOAN_APPROVED',
    title: 'A new loan is ready to fund',
    message: `An approved request for ${loan.purpose} is now available in the marketplace.`,
  }, loan._id)
}

export async function emitLoanFunded(io, loan, transaction, lenderId) {
  const borrowerId = loan.borrower?._id?.toString() ?? loan.borrower?.toString()
  const lenderUpdate = loanPayload(loan, null)
  const lenderPayload = loanPayload(loan, transaction)
  const borrowerPayload = loanPayload(loan, transaction, true)

  io.to('role:lender').emit('loanUpdated', lenderUpdate)
  if (borrowerId) io.to(`user:${borrowerId}`).emit('loanUpdated', borrowerPayload)
  io.to('role:admin').emit('adminActivity', {
    type: 'LOAN_FUNDED',
    loanId: loan._id,
    createdAt: new Date(),
  })
  io.to(`user:${lenderId}`).emit('loanFunded', lenderPayload)
  if (borrowerId) io.to(`user:${borrowerId}`).emit('loanFunded', borrowerPayload)
  io.to(`user:${lenderId}`).emit('walletUpdated', {
    loanId: loan._id,
    transactionId: transaction._id,
    createdAt: transaction.createdAt,
  })

  if (borrowerId) {
    await createNotification(io, borrowerId, {
      type: 'LOAN_FUNDED',
      title: 'Your loan received funding',
      message: `A lender contributed $${Number(transaction.amount).toFixed(2)} to your loan request.`,
    }, loan._id)
  }
  if (loan.status === 'ACTIVE') {
    const investments = await Investment.find({ loan: loan._id }).select('lender').lean()
    const lenderIds = [...new Set(investments.map((item) => item.lender.toString()))]
    const notifications = await Notification.insertMany(lenderIds.map((investorId) => ({
      user: investorId,
      loan: loan._id,
      type: 'LOAN_FUNDED',
      title: 'Loan fully funded',
      message: `${loan.purpose} reached its funding target and is now active.`,
    })))
    for (const notification of notifications) {
      io.to(`user:${notification.user}`).emit('notificationCreated', {
        ...notification.toObject(),
        loanId: notification.loan?.toString() ?? null,
      })
    }
  } else {
    await createNotification(io, lenderId, {
      type: 'LOAN_FUNDED',
      title: 'Funding recorded',
      message: `Your contribution of $${Number(transaction.amount).toFixed(2)} to ${loan.purpose} was recorded.`,
    }, loan._id)
  }
}

export async function emitRepaymentMade(io, loan, transaction, lenderIds) {
  const borrowerId = loan.borrower?._id?.toString() ?? loan.borrower?.toString()
  const lenderPayload = loanPayload(loan, transaction)
  const borrowerPayload = loanPayload(loan, transaction, true)
  io.to('role:admin').emit('adminActivity', {
    type: 'REPAYMENT_MADE',
    loanId: loan._id,
    transactionId: transaction._id,
    createdAt: transaction.createdAt,
  })

  if (borrowerId) {
    io.to(`user:${borrowerId}`).emit('loanUpdated', borrowerPayload)
    io.to(`user:${borrowerId}`).emit('repaymentMade', borrowerPayload)
  }

  const details = lenderIds.map((lenderId) => ({
    user: lenderId,
    loan: loan._id,
    type: 'REPAYMENT_RECEIVED',
    title: 'Repayment activity',
    message: `A borrower recorded a simulated repayment of $${Number(transaction.amount).toFixed(2)}.`,
  }))

  if (loan.status === 'COMPLETED' && borrowerId) {
    details.push({
      user: borrowerId,
      loan: loan._id,
      type: 'PAYMENT_COMPLETED',
      title: 'Loan repaid in full',
      message: `You completed the simulated repayment of ${loan.purpose}.`,
    })
  }

  const notifications = details.length > 0
    ? await Notification.insertMany(details)
    : []

  for (const lenderId of lenderIds) {
    const room = `user:${lenderId}`
    io.to(room).emit('loanUpdated', lenderPayload)
    io.to(room).emit('repaymentMade', lenderPayload)
    io.to(room).emit('paymentReceived', lenderPayload)
    io.to(room).emit('walletUpdated', {
      loanId: loan._id,
      transactionId: transaction._id,
      createdAt: transaction.createdAt,
    })
  }

  for (const notification of notifications) {
    io.to(`user:${notification.user}`).emit('notificationCreated', {
      ...notification.toObject(),
      loanId: notification.loan.toString(),
    })
  }

  if (loan.status === 'COMPLETED') {
    io.to(`user:${borrowerId}`).emit('paymentCompleted', borrowerPayload)
    for (const lenderId of lenderIds) {
      io.to(`user:${lenderId}`).emit('paymentCompleted', lenderPayload)
    }
  }
}
