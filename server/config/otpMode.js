export function isDemoOtpMode(environment = process.env) {
  return environment.DEMO_OTP_MODE?.trim().toLowerCase() === 'true'
}

export function isMsg91OtpConfigured(environment = process.env) {
  return environment.SMS_PROVIDER?.trim().toUpperCase() === 'MSG91'
    && Boolean(environment.SMS_API_KEY?.trim())
    && Boolean(environment.SMS_TEMPLATE_ID?.trim())
}

export const mobileOtpUnavailableMessage = 'Mobile OTP is temporarily unavailable because SMS is not configured. Configure SMS_PROVIDER=MSG91, SMS_API_KEY, and SMS_TEMPLATE_ID to enable mobile verification.'

export function validateOtpConfiguration(environment = process.env) {
  const nodeEnvironment = environment.NODE_ENV?.trim().toLowerCase()
  const demoMode = isDemoOtpMode(environment)

  if (demoMode && nodeEnvironment === 'production') {
    throw new Error('DEMO_OTP_MODE must be disabled in production. Configure real email and SMS OTP delivery instead.')
  }
  if (demoMode && !/^\d{6}$/.test(environment.DEMO_OTP_CODE || '')) {
    throw new Error('DEMO_OTP_CODE must be configured as a six-digit code when DEMO_OTP_MODE=true.')
  }
}
