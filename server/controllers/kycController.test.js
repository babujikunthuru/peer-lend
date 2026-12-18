import assert from 'node:assert/strict'
import test from 'node:test'
import User from '../models/User.js'
import { verifyContactOtp } from './kycController.js'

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

test('demo KYC phone OTP still enforces the attempt ceiling', async () => {
  const previousMode = process.env.DEMO_OTP_MODE
  const originalFindById = User.findById
  const account = {
    contactVerification: {
      emailVerified: true,
      phoneVerified: false,
      mobileVerified: false,
      phoneCodeHash: 'stored-hash',
      phoneCodeExpiresAt: new Date(Date.now() + 60_000),
      phoneCodeAttempts: 3,
    },
  }
  process.env.DEMO_OTP_MODE = 'true'
  User.findById = () => ({ select: async () => account })

  try {
    const response = createResponse()
    await verifyContactOtp({
      params: { channel: 'phone' },
      body: { code: '000000' },
      user: { _id: 'account-id' },
    }, response, (error) => { throw error })

    assert.equal(response.statusCode, 429)
    assert.match(response.body.message, /Maximum verification attempts/)
  } finally {
    User.findById = originalFindById
    if (previousMode === undefined) delete process.env.DEMO_OTP_MODE
    else process.env.DEMO_OTP_MODE = previousMode
  }
})
