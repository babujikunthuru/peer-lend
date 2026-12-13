import cron from 'node-cron'
import Investment from '../models/Investment.js'
import Loan from '../models/Loan.js'
import Notification from '../models/Notification.js'
import Repayment from '../models/Repayment.js'

async function notifyRepayment(io, repayment, loan, users, isOverdue) {
  const dueDate = new Date(repayment.dueDate).toLocaleDateString()
  const title = isOverdue ? 'EMI overdue' : 'EMI due soon'
  const message = isOverdue
    ? `Installment ${repayment.installmentNumber} for ${loan.purpose} was due ${dueDate}. Outstanding: $${Math.max(0, repayment.amount - repayment.paidAmount).toFixed(2)}.`
    : `Installment ${repayment.installmentNumber} for ${loan.purpose} is due ${dueDate}.`

  for (const userId of users) {
    const alreadyNotified = await Notification.exists({
      user: userId,
      loan: loan._id,
      type: isOverdue ? 'OVERDUE_ALERT' : 'REPAYMENT_REMINDER',
      message,
    })
    if (alreadyNotified) continue

    const notification = await Notification.create({
      user: userId,
      loan: loan._id,
      type: isOverdue ? 'OVERDUE_ALERT' : 'REPAYMENT_REMINDER',
      title,
      message,
    })
    io.to(`user:${userId}`).emit('notificationCreated', notification.toObject())
  }
}

async function processRepayments(io) {
  const now = new Date()
  const reminderLimit = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000)
  const dueRepayments = await Repayment.find({
    status: { $in: ['UPCOMING', 'PARTIAL'] },
    dueDate: { $lte: reminderLimit },
  }).populate('loan', 'borrower purpose amount status').lean()

  const newlyOverdueLoans = new Set()
  for (const repayment of dueRepayments) {
    const loan = repayment.loan
    if (!loan) continue
    const isOverdue = repayment.dueDate <= now
    if (isOverdue) {
      const updatedRepayment = await Repayment.findOneAndUpdate(
        {
          _id: repayment._id,
          status: { $in: ['UPCOMING', 'PARTIAL'] },
          dueDate: { $lte: now },
        },
        { $set: { status: 'OVERDUE' } },
        { returnDocument: 'after' },
      ).lean()
      if (!updatedRepayment) continue

      const updatedLoan = await Loan.findOneAndUpdate(
        { _id: loan._id, status: { $in: ['FUNDED', 'ACTIVE'] } },
        { $set: { status: 'OVERDUE' } },
        { returnDocument: 'after' },
      ).lean()
      if (updatedLoan) {
        await Investment.updateMany(
          { loan: loan._id, status: 'ACTIVE' },
          { $set: { status: 'OVERDUE' } },
        )
        newlyOverdueLoans.add(loan._id.toString())
      }
    }

    const investments = await Investment.find({ loan: loan._id }).select('lender').lean()
    const recipients = [loan.borrower, ...investments.map((item) => item.lender)]
    await notifyRepayment(io, repayment, loan, recipients, isOverdue)
  }

  for (const loanId of newlyOverdueLoans) {
    io.to('role:admin').emit('adminActivity', {
      type: 'LOAN_OVERDUE',
      loanId,
      createdAt: new Date(),
    })
  }
}

export function startLoanMaintenance(io) {
  const task = cron.schedule('0 8 * * *', () => {
    processRepayments(io).catch((error) => {
      console.error(`Scheduled repayment maintenance failed: ${error.message}`)
    })
  })
  return task
}
