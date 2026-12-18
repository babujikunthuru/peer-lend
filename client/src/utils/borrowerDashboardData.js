import translateApiMessage from './translateApiMessage.js'

export function parseBorrowerLoans(responseBody) {
  const loans = responseBody?.data?.loans
  if (!Array.isArray(loans) || loans.some((loan) => !loan || typeof loan !== 'object' || Array.isArray(loan))) {
    throw new TypeError('సర్వర్ నుంచి చెల్లని రుణ జాబితా అందింది.')
  }
  return loans
}

export function formatRepaymentFrequency(value) {
  if (typeof value !== 'string' || !value.trim()) return 'పేర్కొనలేదు'
  const frequency = value.trim().toUpperCase()
  return {
    BIWEEKLY: 'ప్రతి రెండు వారాలకు',
    MONTHLY: 'ప్రతి నెల',
    WEEKLY: 'ప్రతి వారం',
  }[frequency] || value.trim()
}

export function normalizeLoanStatus(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  return value.trim().toUpperCase()
}

export function getRepaymentScheduleError(issue, activeLoanId) {
  if (!activeLoanId || !issue || issue.loanId !== activeLoanId) return ''
  return typeof issue.message === 'string' ? translateApiMessage(issue.message) : ''
}
