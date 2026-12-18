import assert from 'node:assert/strict'
import test from 'node:test'
import {
  login,
  sendBorrowerLoginOtp,
  verifyBorrowerLoginOtp,
} from './authController.js'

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

test('borrower password login is rejected in favor of mobile OTP', async () => {
  const response = createResponse()
  await login({
    body: { role: 'BORROWER', identifier: '9876543210', password: 'not-used' },
  }, response, (error) => { throw error })

  assert.equal(response.statusCode, 400)
  assert.match(response.body.message, /mobile OTP/i)
})

test('borrower login OTP endpoints reject malformed phone and code inputs', async () => {
  const sendResponse = createResponse()
  const verifyResponse = createResponse()
  const next = (error) => { throw error }

  await sendBorrowerLoginOtp({ body: { phone: '123' } }, sendResponse, next)
  await verifyBorrowerLoginOtp({ body: { phone: '123', code: 'abc' } }, verifyResponse, next)

  assert.equal(sendResponse.statusCode, 400)
  assert.equal(verifyResponse.statusCode, 400)
})
