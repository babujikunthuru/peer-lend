import test from 'node:test'
import assert from 'node:assert/strict'
import buildAdminActivity from './adminActivity.js'

test('builds a newest-first activity feed with names and record links', () => {
  const activity = buildAdminActivity({
    loans: [{
      _id: 'loan-1',
      status: 'APPROVED',
      amount: 12500,
      purpose: 'Education',
      borrower: { name: 'Ravi' },
      statusHistory: [{
        toStatus: 'APPROVED',
        actor: { name: 'Admin One' },
        createdAt: '2025-01-02T10:00:00.000Z',
      }],
    }],
    transactions: [{
      _id: 'transaction-1',
      type: 'REPAYMENT',
      status: 'COMPLETED',
      amount: 700,
      reference: 'PL-123',
      user: { name: 'Ravi' },
      loan: { _id: 'loan-1', purpose: 'Education' },
      createdAt: '2025-01-03T10:00:00.000Z',
    }],
  })

  assert.equal(activity[0].title, 'Repayment made')
  assert.equal(activity[0].actorName, 'Ravi')
  assert.equal(activity[0].reference, 'PL-123')
  assert.equal(activity[0].targetType, 'Transaction')
  assert.equal(activity[1].actorName, 'Admin One')
  assert.equal(activity[1].applicationId, undefined)
  assert.equal(activity[1].loanId, 'loan-1')
})

test('skips duplicate loan, KYC, and dispute audit entries and respects the limit', () => {
  const activity = buildAdminActivity({
    auditLogs: [
      { _id: 'audit-loan', targetType: 'Loan', targetId: 'loan-1', action: 'LOAN_APPROVED', createdAt: '2025-01-03' },
      { _id: 'audit-kyc', targetType: 'KycApplication', targetId: 'kyc-1', action: 'KYC_VERIFIED', createdAt: '2025-01-02' },
      { _id: 'audit-user', targetType: 'User', targetId: 'user-1', action: 'LENDER_CREATED', actor: { name: 'Admin' }, createdAt: '2025-01-01' },
    ],
  }, 1)

  assert.equal(activity.length, 1)
  assert.equal(activity[0].title, 'Lender Created')
  assert.equal(activity[0].targetType, 'User')
})

test('links reviewed KYC and dispute activity to their persisted actors and records', () => {
  const activity = buildAdminActivity({
    kycApplications: [{
      _id: 'kyc-1',
      status: 'VERIFIED',
      borrower: { name: 'Ravi' },
      reviewedBy: { name: 'Admin One' },
      reviewedAt: '2025-01-03T10:00:00.000Z',
      reviewReason: 'Documents verified.',
    }],
    disputes: [{
      _id: 'dispute-1',
      status: 'RESOLVED',
      borrower: { name: 'Ravi' },
      reviewedBy: { name: 'Admin One' },
      subject: 'Payment question',
      adminResolution: 'Payment confirmed.',
      reviewedAt: '2025-01-04T10:00:00.000Z',
    }],
  })

  assert.equal(activity[0].title, 'Dispute Resolved')
  assert.equal(activity[0].actorName, 'Admin One')
  assert.equal(activity[0].targetType, 'Dispute')
  assert.equal(activity[1].title, 'KYC Verified')
  assert.equal(activity[1].actorName, 'Admin One')
  assert.equal(activity[1].applicationId, 'kyc-1')
})
