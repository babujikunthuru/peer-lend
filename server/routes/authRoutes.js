import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import {
  changePassword,
  getCurrentUser,
  login,
  refresh,
  register,
  sendBorrowerLoginOtp,
  verifyBorrowerLoginOtp,
} from '../controllers/authController.js'
import { sendContactOtp, verifyContactOtp } from '../controllers/kycController.js'
import authMiddleware from '../middleware/authMiddleware.js'

const router = Router()

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many sign-in attempts. Try again in 15 minutes.' },
})
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many registration attempts. Try again later.' },
})
const otpSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => process.env.DEMO_OTP_MODE?.toLowerCase() === 'true' ? 100 : 6,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many verification code requests. Try again later.' },
})
const otpVerifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => process.env.DEMO_OTP_MODE?.toLowerCase() === 'true' ? 100 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many code verification attempts. Try again later.' },
})
const loginOtpSendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => process.env.DEMO_OTP_MODE?.toLowerCase() === 'true' ? 100 : 6,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many OTP requests. Try again later.' },
})
const loginOtpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => process.env.DEMO_OTP_MODE?.toLowerCase() === 'true' ? 100 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many OTP verification attempts. Try again later.' },
})

router.post('/register', registerLimiter, register)
router.post('/login', loginLimiter, login)
router.post('/login/otp/send', loginOtpSendLimiter, sendBorrowerLoginOtp)
router.post('/login/otp/verify', loginOtpVerifyLimiter, verifyBorrowerLoginOtp)
router.post('/refresh', refresh)
router.post('/otp/:channel/send', authMiddleware, otpSendLimiter, sendContactOtp)
router.post('/otp/:channel/verify', authMiddleware, otpVerifyLimiter, verifyContactOtp)
router.post('/change-password', authMiddleware, changePassword)
router.get('/me', authMiddleware, getCurrentUser)

export default router
