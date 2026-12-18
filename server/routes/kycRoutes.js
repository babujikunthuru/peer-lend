import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import {
  downloadKycDocument,
  getLoanSettings,
  getMyKyc,
  lookupIfsc,
  saveKycDocument,
  saveKycDraft,
  sendContactOtp,
  submitKyc,
  validateDocumentType,
  verifyContactOtp,
} from '../controllers/kycController.js'
import authMiddleware from '../middleware/authMiddleware.js'
import requireBorrower from '../middleware/requireBorrower.js'
import requireKycAccount from '../middleware/requireKycAccount.js'
import uploadKycDocument from '../middleware/privateUpload.js'
import { isDemoOtpMode } from '../config/otpMode.js'
import requireMobileOtpProvider from '../middleware/requireMobileOtpProvider.js'

const router = Router()
const otpSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => isDemoOtpMode() ? 100 : 6,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many verification code requests. Try again in one hour.' },
})
const otpVerifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => isDemoOtpMode() ? 100 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many code verification attempts. Try again in one hour.' },
})
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many document uploads. Try again later.' },
})

router.get('/settings', authMiddleware, requireBorrower, getLoanSettings)
router.get('/me', authMiddleware, requireKycAccount, getMyKyc)
router.patch('/me', authMiddleware, requireKycAccount, saveKycDraft)
router.post('/otp/:channel/send', authMiddleware, requireKycAccount, otpSendLimiter, requireMobileOtpProvider, sendContactOtp)
router.post('/otp/:channel/verify', authMiddleware, requireKycAccount, otpVerifyLimiter, requireMobileOtpProvider, verifyContactOtp)
router.get('/ifsc/:ifsc', authMiddleware, requireKycAccount, lookupIfsc)
router.post('/documents/:type', authMiddleware, requireKycAccount, uploadLimiter, validateDocumentType, uploadKycDocument.single('file'), saveKycDocument)
router.get('/documents/:documentId', authMiddleware, downloadKycDocument)
router.post('/submit', authMiddleware, requireKycAccount, submitKyc)

export default router
