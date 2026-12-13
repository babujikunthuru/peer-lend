import { Router } from 'express'
import {
  getNotifications,
  markNotificationRead,
  markNotificationUnread,
} from '../controllers/notificationController.js'
import authMiddleware from '../middleware/authMiddleware.js'

const router = Router()

router.use(authMiddleware)
router.get('/', getNotifications)
router.patch('/:notificationId/read', markNotificationRead)
router.patch('/:notificationId/unread', markNotificationUnread)
router.put('/:notificationId/read', markNotificationRead)

export default router
