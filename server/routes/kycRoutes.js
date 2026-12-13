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
import uploadKycDocument from '../middleware/privateUpload.js'

const router = Router()
const otpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 6,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many verification code requests. Try again in one hour.' },
})
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many document uploads. Try again later.' },
})

router.get('/settings', authMiddleware, requireBorrower, getLoanSettings)
router.get('/me', authMiddleware, requireBorrower, getMyKyc)
router.patch('/me', authMiddleware, requireBorrower, saveKycDraft)
router.post('/otp/:channel/send', authMiddleware, requireBorrower, otpLimiter, sendContactOtp)
router.post('/otp/:channel/verify', authMiddleware, requireBorrower, otpLimiter, verifyContactOtp)
router.get('/ifsc/:ifsc', authMiddleware, requireBorrower, lookupIfsc)
router.post('/documents/:type', authMiddleware, requireBorrower, uploadLimiter, validateDocumentType, uploadKycDocument.single('file'), saveKycDocument)
router.get('/documents/:documentId', authMiddleware, downloadKycDocument)
router.post('/submit', authMiddleware, requireBorrower, submitKyc)

export default router
