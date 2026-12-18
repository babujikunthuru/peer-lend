import assert from 'node:assert/strict'
import test from 'node:test'
import requireMobileOtpProvider from './requireMobileOtpProvider.js'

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

test('mobile OTP routes return 503 when MSG91 is not configured', () => {
  const previous = {
    mode: process.env.DEMO_OTP_MODE,
    provider: process.env.SMS_PROVIDER,
    apiKey: process.env.SMS_API_KEY,
    templateId: process.env.SMS_TEMPLATE_ID,
  }
  process.env.DEMO_OTP_MODE = 'false'
  delete process.env.SMS_PROVIDER
  delete process.env.SMS_API_KEY
  delete process.env.SMS_TEMPLATE_ID

  try {
    const response = createResponse()
    let continued = false
    requireMobileOtpProvider({ params: {} }, response, () => { continued = true })

    assert.equal(continued, false)
    assert.equal(response.statusCode, 503)
    assert.equal(response.body.code, 'MOBILE_OTP_UNAVAILABLE')
    assert.match(response.body.message, /configure SMS_PROVIDER=MSG91/i)
  } finally {
    if (previous.mode === undefined) delete process.env.DEMO_OTP_MODE
    else process.env.DEMO_OTP_MODE = previous.mode
    if (previous.provider === undefined) delete process.env.SMS_PROVIDER
    else process.env.SMS_PROVIDER = previous.provider
    if (previous.apiKey === undefined) delete process.env.SMS_API_KEY
    else process.env.SMS_API_KEY = previous.apiKey
    if (previous.templateId === undefined) delete process.env.SMS_TEMPLATE_ID
    else process.env.SMS_TEMPLATE_ID = previous.templateId
  }
})

test('email OTP continues when the SMS provider is unavailable', () => {
  const previous = {
    mode: process.env.DEMO_OTP_MODE,
    provider: process.env.SMS_PROVIDER,
    apiKey: process.env.SMS_API_KEY,
    templateId: process.env.SMS_TEMPLATE_ID,
  }
  process.env.DEMO_OTP_MODE = 'false'
  delete process.env.SMS_PROVIDER
  delete process.env.SMS_API_KEY
  delete process.env.SMS_TEMPLATE_ID

  try {
    let continued = false
    requireMobileOtpProvider({ params: { channel: 'email' } }, createResponse(), () => { continued = true })
    assert.equal(continued, true)
  } finally {
    if (previous.mode === undefined) delete process.env.DEMO_OTP_MODE
    else process.env.DEMO_OTP_MODE = previous.mode
    if (previous.provider === undefined) delete process.env.SMS_PROVIDER
    else process.env.SMS_PROVIDER = previous.provider
    if (previous.apiKey === undefined) delete process.env.SMS_API_KEY
    else process.env.SMS_API_KEY = previous.apiKey
    if (previous.templateId === undefined) delete process.env.SMS_TEMPLATE_ID
    else process.env.SMS_TEMPLATE_ID = previous.templateId
  }
})

test('mobile OTP is available in demo mode and with complete MSG91 configuration', () => {
  const previous = {
    mode: process.env.DEMO_OTP_MODE,
    provider: process.env.SMS_PROVIDER,
    apiKey: process.env.SMS_API_KEY,
    templateId: process.env.SMS_TEMPLATE_ID,
  }

  try {
    process.env.DEMO_OTP_MODE = 'true'
    delete process.env.SMS_PROVIDER
    delete process.env.SMS_API_KEY
    delete process.env.SMS_TEMPLATE_ID
    let demoContinued = false
    requireMobileOtpProvider({ params: {} }, createResponse(), () => { demoContinued = true })
    assert.equal(demoContinued, true)

    process.env.DEMO_OTP_MODE = 'false'
    process.env.SMS_PROVIDER = 'MSG91'
    process.env.SMS_API_KEY = 'test-key'
    process.env.SMS_TEMPLATE_ID = 'test-template'
    let realSmsContinued = false
    requireMobileOtpProvider({ params: {} }, createResponse(), () => { realSmsContinued = true })
    assert.equal(realSmsContinued, true)
  } finally {
    if (previous.mode === undefined) delete process.env.DEMO_OTP_MODE
    else process.env.DEMO_OTP_MODE = previous.mode
    if (previous.provider === undefined) delete process.env.SMS_PROVIDER
    else process.env.SMS_PROVIDER = previous.provider
    if (previous.apiKey === undefined) delete process.env.SMS_API_KEY
    else process.env.SMS_API_KEY = previous.apiKey
    if (previous.templateId === undefined) delete process.env.SMS_TEMPLATE_ID
    else process.env.SMS_TEMPLATE_ID = previous.templateId
  }
})
