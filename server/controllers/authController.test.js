import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcrypt'
import {
  login,
  register,
  sendBorrowerLoginOtp,
  verifyBorrowerLoginOtp,
} from './authController.js'
import User from '../models/User.js'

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

test('borrower registration creates an unverified borrower account without an SMS provider', async () => {
  const originalExists = User.exists
  const originalCreate = User.create
  let createdAccount
  User.exists = async () => false
  User.create = async (details) => {
    createdAccount = details
    return {
      toJSON: () => ({
        name: details.name,
        email: details.email,
        phone: details.phone,
        role: details.role,
        contactVerification: details.contactVerification,
      }),
    }
  }

  try {
    const response = createResponse()
    await register({
      body: {
        name: 'Test Borrower',
        email: 'test.borrower@example.test',
        phone: '9876543210',
        password: 'Valid-Test-Password-1',
        confirmPassword: 'Valid-Test-Password-1',
        accountType: 'BORROWER',
      },
    }, response, (error) => { throw error })

    assert.equal(response.statusCode, 201)
    assert.equal(createdAccount.role, 'BORROWER')
    assert.deepEqual(createdAccount.contactVerification, {
      emailVerified: false,
      phoneVerified: false,
      mobileVerified: false,
    })
  } finally {
    User.exists = originalExists
    User.create = originalCreate
  }
})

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

test('demo borrower OTP login issues a session only after code verification', async () => {
  const previous = {
    mode: process.env.DEMO_OTP_MODE,
    code: process.env.DEMO_OTP_CODE,
    secret: process.env.JWT_SECRET,
    smsProvider: process.env.SMS_PROVIDER,
    smsApiKey: process.env.SMS_API_KEY,
    smsTemplateId: process.env.SMS_TEMPLATE_ID,
  }
  const originalFindOne = User.findOne
  const account = {
    _id: 'demo-borrower-id',
    isActive: true,
    role: 'BORROWER',
    contactVerification: {
      phoneVerified: false,
      mobileVerified: false,
      loginOtpHash: '',
      loginOtpExpiresAt: null,
      loginOtpSentAt: null,
      loginOtpAttempts: 0,
    },
    save: async () => {},
    toJSON() {
      return {
        _id: this._id,
        role: this.role,
        contactVerification: {
          phoneVerified: this.contactVerification.phoneVerified,
          mobileVerified: this.contactVerification.mobileVerified,
        },
      }
    },
  }
  process.env.DEMO_OTP_MODE = 'true'
  process.env.DEMO_OTP_CODE = '482731'
  process.env.JWT_SECRET = 'test-only-jwt-secret-longer-than-thirty-two-characters'
  delete process.env.SMS_PROVIDER
  delete process.env.SMS_API_KEY
  delete process.env.SMS_TEMPLATE_ID
  User.findOne = () => ({ select: async () => account })

  try {
    const sendResponse = createResponse()
    await sendBorrowerLoginOtp({ body: { phone: '9876543210' } }, sendResponse, (error) => { throw error })
    assert.equal(sendResponse.body.data.demoMode, true)
    assert.equal(sendResponse.body.data.demoCode, '482731')
    assert.equal(account.contactVerification.mobileVerified, false)

    const verifyResponse = createResponse()
    await verifyBorrowerLoginOtp({
      body: { phone: '9876543210', code: '482731' },
    }, verifyResponse, (error) => { throw error })

    assert.equal(verifyResponse.statusCode, 200)
    assert.ok(verifyResponse.body.data.token)
    assert.ok(verifyResponse.body.data.refreshToken)
    assert.equal(account.contactVerification.mobileVerified, true)
  } finally {
    User.findOne = originalFindOne
    if (previous.mode === undefined) delete process.env.DEMO_OTP_MODE
    else process.env.DEMO_OTP_MODE = previous.mode
    if (previous.code === undefined) delete process.env.DEMO_OTP_CODE
    else process.env.DEMO_OTP_CODE = previous.code
    if (previous.secret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previous.secret
    if (previous.smsProvider === undefined) delete process.env.SMS_PROVIDER
    else process.env.SMS_PROVIDER = previous.smsProvider
    if (previous.smsApiKey === undefined) delete process.env.SMS_API_KEY
    else process.env.SMS_API_KEY = previous.smsApiKey
    if (previous.smsTemplateId === undefined) delete process.env.SMS_TEMPLATE_ID
    else process.env.SMS_TEMPLATE_ID = previous.smsTemplateId
  }
})

test('lender and admin password login still issue sessions', async () => {
  const previousSecret = process.env.JWT_SECRET
  const originalFindOne = User.findOne
  process.env.JWT_SECRET = 'test-only-jwt-secret-longer-than-thirty-two-characters'
  const password = 'Valid-Test-Password-1'
  const passwordHash = await bcrypt.hash(password, 4)

  try {
    for (const role of ['LENDER', 'ADMIN']) {
      const account = {
        _id: `${role.toLowerCase()}-id`,
        role,
        lenderId: role === 'LENDER' ? 'LND-0001' : '',
        isActive: true,
        password: passwordHash,
        failedLoginAttempts: 0,
        lockUntil: null,
        save: async () => {},
        toJSON() { return { _id: this._id, role: this.role } },
      }
      User.findOne = () => ({ select: async () => account })
      const response = createResponse()
      await login({
        body: {
          role,
          identifier: `${role.toLowerCase()}@example.test`,
          password,
        },
      }, response, (error) => { throw error })

      assert.equal(response.statusCode, 200, `${role} login should succeed`)
      assert.ok(response.body.data.token)
      assert.ok(response.body.data.refreshToken)
    }
  } finally {
    User.findOne = originalFindOne
    if (previousSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousSecret
  }
})

test('demo borrower login OTP still enforces the attempt ceiling', async () => {
  const previousMode = process.env.DEMO_OTP_MODE
  const originalFindOne = User.findOne
  const account = {
    isActive: true,
    role: 'BORROWER',
    contactVerification: {
      loginOtpHash: 'stored-hash',
      loginOtpExpiresAt: new Date(Date.now() + 60_000),
      loginOtpAttempts: 3,
    },
  }
  process.env.DEMO_OTP_MODE = 'true'
  User.findOne = () => ({ select: async () => account })

  try {
    const response = createResponse()
    await verifyBorrowerLoginOtp({
      body: { phone: '9876543210', code: '000000' },
    }, response, (error) => { throw error })

    assert.equal(response.statusCode, 429)
    assert.match(response.body.message, /Maximum OTP attempts/)
  } finally {
    User.findOne = originalFindOne
    if (previousMode === undefined) delete process.env.DEMO_OTP_MODE
    else process.env.DEMO_OTP_MODE = previousMode
  }
})
