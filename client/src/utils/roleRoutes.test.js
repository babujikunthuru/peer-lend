import test from 'node:test'
import assert from 'node:assert/strict'
import { getPostLoginPath, isBorrowerDashboardPath } from './roleRoutes.js'

test('unverified borrowers can land on their dashboard after sign-in', () => {
  assert.equal(getPostLoginPath({
    role: 'BORROWER',
    contactVerification: { emailVerified: false, mobileVerified: false },
  }), '/borrower')
  assert.equal(isBorrowerDashboardPath('BORROWER', '/borrower'), true)
  assert.equal(isBorrowerDashboardPath('BORROWER', '/borrower/dashboard'), true)
})

test('contact verification remains required before non-borrower workspaces', () => {
  assert.equal(getPostLoginPath({
    role: 'LENDER',
    contactVerification: { emailVerified: false, mobileVerified: false },
  }), '/verify-contact')
  assert.equal(isBorrowerDashboardPath('LENDER', '/borrower'), false)
})

test('borrower workspace selection works for accounts with both roles', () => {
  const user = {
    role: 'BOTH',
    contactVerification: { emailVerified: false, mobileVerified: false },
  }
  assert.equal(getPostLoginPath(user, 'BORROWER'), '/borrower')
  assert.equal(getPostLoginPath(user, 'LENDER'), '/verify-contact')
  assert.equal(isBorrowerDashboardPath('BOTH', '/dashboard'), true)
})

test('password changes still take precedence over dashboard navigation', () => {
  assert.equal(getPostLoginPath({
    role: 'BORROWER',
    passwordChangeRequired: true,
    contactVerification: { emailVerified: false, mobileVerified: false },
  }), '/change-password')
})
