import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatRepaymentFrequency,
  getRepaymentScheduleError,
  normalizeLoanStatus,
  parseBorrowerLoans,
} from './borrowerDashboardData.js'

test('requires a valid loans array in the borrower API response', () => {
  assert.deepEqual(parseBorrowerLoans({ data: { loans: [] } }), [])
  assert.throws(() => parseBorrowerLoans({ data: {} }), /invalid borrower loan list/)
  assert.throws(() => parseBorrowerLoans({ data: { loans: null } }), /invalid borrower loan list/)
  assert.throws(() => parseBorrowerLoans({ data: { loans: [null] } }), /invalid borrower loan list/)
})

test('formats missing and supported repayment frequencies safely', () => {
  assert.equal(formatRepaymentFrequency(null), 'Not specified')
  assert.equal(formatRepaymentFrequency(undefined), 'Not specified')
  assert.equal(formatRepaymentFrequency('MONTHLY'), 'monthly')
  assert.equal(formatRepaymentFrequency('BIWEEKLY'), 'every two weeks')
})

test('normalizes known loan statuses without inventing a value for missing status', () => {
  assert.equal(normalizeLoanStatus(' active '), 'ACTIVE')
  assert.equal(normalizeLoanStatus(null), null)
  assert.equal(normalizeLoanStatus(''), null)
})

test('only displays a repayment error for the matching active loan', () => {
  assert.equal(getRepaymentScheduleError(null, undefined), '')
  assert.equal(getRepaymentScheduleError({ loanId: 'loan-1', message: 'Unavailable' }, undefined), '')
  assert.equal(getRepaymentScheduleError({ loanId: 'loan-1', message: 'Unavailable' }, 'loan-2'), '')
  assert.equal(getRepaymentScheduleError({ loanId: 'loan-1', message: 'Unavailable' }, 'loan-1'), 'Unavailable')
})
