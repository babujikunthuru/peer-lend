export function parseBorrowerLoans(responseBody) {
  const loans = responseBody?.data?.loans
  if (!Array.isArray(loans) || loans.some((loan) => !loan || typeof loan !== 'object' || Array.isArray(loan))) {
    throw new TypeError('The server returned an invalid borrower loan list.')
  }
  return loans
}

export function formatRepaymentFrequency(value) {
  if (typeof value !== 'string' || !value.trim()) return 'Not specified'
  return value.trim().toLowerCase().replace('biweekly', 'every two weeks')
}

export function normalizeLoanStatus(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  return value.trim().toUpperCase()
}

export function getRepaymentScheduleError(issue, activeLoanId) {
  if (!activeLoanId || !issue || issue.loanId !== activeLoanId) return ''
  return typeof issue.message === 'string' ? issue.message : ''
}
