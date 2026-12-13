import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { changePassword, getCurrentUser, login, refresh, register } from '../controllers/authController.js'
import authMiddleware from '../middleware/authMiddleware.js'

const router = Router()

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many sign-in attempts. Try again in 15 minutes.' },
})

router.post('/register', register)
router.post('/login', loginLimiter, login)
router.post('/refresh', refresh)
router.post('/change-password', authMiddleware, changePassword)
router.get('/me', authMiddleware, getCurrentUser)

export default router
