import { Router } from 'express'
import {
  createLender,
  getAuditLogs,
  getOverview,
  getPlatformSettings,
  listBorrowers,
  listDisputes,
  listLenders,
  listLoans,
  listTransactions,
  listWithdrawalRequests,
  reviewLoan,
  reviewWithdrawalRequest,
  updateBorrower,
  updateDispute,
  updateLender,
  updatePlatformSettings,
} from '../controllers/adminController.js'
import {
  getKycApplication,
  listKycApplications,
  reviewKycApplication,
  reviewKycDocument,
} from '../controllers/adminKycController.js'
import authMiddleware from '../middleware/authMiddleware.js'
import authorize from '../middleware/authorize.js'

const router = Router()
router.use(authMiddleware, authorize('ADMIN'))
router.get('/overview', getOverview)
router.get('/settings', getPlatformSettings)
router.patch('/settings', updatePlatformSettings)
router.get('/lenders', listLenders)
router.post('/lenders', createLender)
router.patch('/lenders/:lenderId/:action', updateLender)
router.get('/borrowers', listBorrowers)
router.patch('/borrowers/:borrowerId/:action', updateBorrower)
router.get('/disputes', listDisputes)
router.patch('/disputes/:disputeId/:action', updateDispute)
router.get('/kyc', listKycApplications)
router.get('/kyc/:applicationId', getKycApplication)
router.patch('/kyc/:applicationId/review', reviewKycApplication)
router.patch('/kyc/:applicationId/documents/:documentId/:decision', reviewKycDocument)
router.get('/loans', listLoans)
router.patch('/loans/:loanId/:decision', reviewLoan)
router.get('/transactions', listTransactions)
router.get('/withdrawals', listWithdrawalRequests)
router.patch('/withdrawals/:transactionId/:decision', reviewWithdrawalRequest)
router.get('/audit-logs', getAuditLogs)

export default router
