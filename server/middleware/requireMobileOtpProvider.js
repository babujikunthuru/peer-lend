import {
  isDemoOtpMode,
  isMsg91OtpConfigured,
  mobileOtpUnavailableMessage,
} from '../config/otpMode.js'

function requireMobileOtpProvider(request, response, next) {
  if (request.params.channel && request.params.channel !== 'phone') return next()
  if (isDemoOtpMode() || isMsg91OtpConfigured()) return next()

  return response.status(503).json({
    success: false,
    code: 'MOBILE_OTP_UNAVAILABLE',
    message: mobileOtpUnavailableMessage,
  })
}

export default requireMobileOtpProvider
