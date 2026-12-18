import assert from 'node:assert/strict'
import test from 'node:test'
import requireKycAccount from './requireKycAccount.js'

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
}

test('borrower, lender, and combined accounts may access KYC', () => {
  for (const role of ['BORROWER', 'LENDER', 'BOTH']) {
    const response = createResponse()
    let continued = false
    requireKycAccount({ user: { role } }, response, () => { continued = true })
    assert.equal(continued, true, `${role} should be allowed`)
  }
})

test('admin accounts cannot use the user KYC endpoints', () => {
  const response = createResponse()
  let continued = false
  requireKycAccount({ user: { role: 'ADMIN' } }, response, () => { continued = true })

  assert.equal(continued, false)
  assert.equal(response.statusCode, 403)
})
