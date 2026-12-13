import Loan from '../models/Loan.js'

export async function assessBorrowerRisk(borrowerId, excludeLoanId, session) {
  const query = {
    borrower: borrowerId,
    status: { $in: ['ACTIVE', 'FUNDED', 'COMPLETED', 'REPAID', 'OVERDUE', 'DEFAULTED'] },
  }
  if (excludeLoanId) query._id = { $ne: excludeLoanId }

  let historyQuery = Loan.find(query).select('status')
  if (session) historyQuery = historyQuery.session(session)
  const history = await historyQuery.lean()
  if (!history.length) return 'UNRATED'
  if (history.some((loan) => ['OVERDUE', 'DEFAULTED'].includes(loan.status))) return 'C'
  if (history.every((loan) => ['COMPLETED', 'REPAID'].includes(loan.status))) return 'A'
  return 'B'
}
