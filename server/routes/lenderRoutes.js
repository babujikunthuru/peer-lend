import { Router } from 'express'
import {
  addWalletFunds,
  fundLoan,
  getInvestmentDetails,
  getInvestments,
  getLenderProfile,
  getLenderRepayments,
  getLenderSummary,
  getMarketplace,
  getMarketplaceLoanDetails,
  getWallet,
  requestWalletWithdrawal,
  updateLenderProfile,
} from '../controllers/lenderController.js'
import { getTransactions } from '../controllers/transactionController.js'
import authMiddleware from '../middleware/authMiddleware.js'
import requireLender from '../middleware/requireLender.js'

const router = Router()
router.use(authMiddleware, requireLender)
router.get('/summary', getLenderSummary)
router.get('/overview', getLenderSummary)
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
