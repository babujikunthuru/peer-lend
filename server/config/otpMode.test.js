import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isDemoOtpMode,
  isMsg91OtpConfigured,
  validateOtpConfiguration,
} from './otpMode.js'
import { sendPhoneOtp } from '../services/otpDelivery.js'

test('demo mode is opt-in and accepts a six-digit configured code without MSG91 credentials', () => {
  const environment = {
    NODE_ENV: 'development',
    DEMO_OTP_MODE: ' true ',
    DEMO_OTP_CODE: '482731',
  }

  assert.equal(isDemoOtpMode(environment), true)
  assert.doesNotThrow(() => validateOtpConfiguration(environment))
})

test('demo mode requires an explicit six-digit test code', () => {
  assert.throws(
    () => validateOtpConfiguration({ NODE_ENV: 'development', DEMO_OTP_MODE: 'true' }),
    /six-digit code/,
  )
})

test('production rejects demo mode regardless of configured SMS credentials', () => {
  assert.throws(
    () => validateOtpConfiguration({
      NODE_ENV: ' Production ',
      DEMO_OTP_MODE: 'TRUE',
      DEMO_OTP_CODE: '482731',
      SMS_PROVIDER: 'MSG91',
      SMS_API_KEY: 'test-key',
      SMS_TEMPLATE_ID: 'test-template',
    }),
    /disabled in production/,
  )
})

test('production real mode requires MSG91 credentials', () => {
  const noSmsConfiguration = { NODE_ENV: 'production', DEMO_OTP_MODE: 'false' }
  assert.doesNotThrow(() => validateOtpConfiguration(noSmsConfiguration))
  assert.equal(isMsg91OtpConfigured(noSmsConfiguration), false)
  assert.equal(isMsg91OtpConfigured({
    SMS_PROVIDER: 'MSG91',
    SMS_API_KEY: 'configured-key',
  }), false)
  assert.doesNotThrow(() => validateOtpConfiguration({
    NODE_ENV: 'production',
    DEMO_OTP_MODE: 'false',
    SMS_PROVIDER: ' msg91 ',
    SMS_API_KEY: 'configured-key',
    SMS_TEMPLATE_ID: 'configured-template',
  }))
  assert.equal(isMsg91OtpConfigured({
    SMS_PROVIDER: ' msg91 ',
    SMS_API_KEY: ' configured-key ',
    SMS_TEMPLATE_ID: ' configured-template ',
  }), true)
})

test('phone SMS delivery returns an explicit unavailable error when not configured', async () => {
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
    await assert.rejects(
      sendPhoneOtp('9000000000', '482731'),
      (error) => error.code === 'MOBILE_OTP_UNAVAILABLE' && error.statusCode === 503,
    )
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
