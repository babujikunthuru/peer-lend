import { Router } from 'express'
import {
  addWalletFunds,
  downloadLenderRequestDocument,
  fundLoan,
  getInvestmentDetails,
  getInvestments,
  getLenderRequestDetails,
  getLenderRequests,
  getLenderProfile,
  getLenderRepayments,
  getLenderSummary,
  getMarketplace,
  getMarketplaceLoanDetails,
  getWallet,
  requestWalletWithdrawal,
  requestLoanCorrections,
  reviewLenderRequest,
  updateLenderProfile,
} from '../controllers/lenderController.js'
import { getTransactions } from '../controllers/transactionController.js'
import authMiddleware from '../middleware/authMiddleware.js'
import requireLender from '../middleware/requireLender.js'
import requireContactVerification from '../middleware/requireContactVerification.js'

const router = Router()
router.use(authMiddleware, requireLender, requireContactVerification)
router.get('/summary', getLenderSummary)
router.get('/overview', getLenderSummary)
router.get('/requests', getLenderRequests)
router.get('/requests/:loanId', getLenderRequestDetails)
router.post('/requests/:loanId/more-info', requestLoanCorrections)
router.post('/requests/:loanId/review', reviewLenderRequest)
router.get('/requests/:loanId/documents/:documentId', downloadLenderRequestDocument)
router.get('/marketplace', getMarketplace)
router.get('/loans/:loanId', getMarketplaceLoanDetails)
router.post('/loans/:loanId/fund', fundLoan)
router.get('/investments', getInvestments)
router.get('/investments/:investmentId', getInvestmentDetails)
router.get('/repayments', getLenderRepayments)
router.get('/transactions', getTransactions)
router.get('/wallet', getWallet)
router.post('/wallet/deposit', addWalletFunds)
router.post('/wallet/withdrawals', requestWalletWithdrawal)
router.get('/profile', getLenderProfile)
router.patch('/profile', updateLenderProfile)

export default router
