import { Router } from 'express'
import {
  createLoan,
  getMyLoans,
  saveLoanDraft,
  submitLoanDraft,
} from '../controllers/loanController.js'
import {
  fundLoan,
  getMarketplace,
  getMarketplaceLoanDetails,
} from '../controllers/lenderController.js'
import {
  addBorrowerWalletFunds,
  getBorrowerWallet,
  getRepaymentDetails,
  repayLoan,
} from '../controllers/repaymentController.js'
import authMiddleware from '../middleware/authMiddleware.js'
import requireBorrower from '../middleware/requireBorrower.js'
import requireLender from '../middleware/requireLender.js'

const router = Router()

router.post('/:loanId/fund', authMiddleware, requireLender, fundLoan)
router.get('/wallet', authMiddleware, requireBorrower, getBorrowerWallet)
router.post('/wallet/deposit', authMiddleware, requireBorrower, addBorrowerWalletFunds)
router.get('/:loanId/repayments', authMiddleware, requireBorrower, getRepaymentDetails)
router.post('/:loanId/repay', authMiddleware, requireBorrower, repayLoan)
router.post('/draft', authMiddleware, requireBorrower, saveLoanDraft)
router.patch('/:loanId/draft', authMiddleware, requireBorrower, saveLoanDraft)
router.patch('/:loanId/submit', authMiddleware, requireBorrower, submitLoanDraft)
router.get('/marketplace', authMiddleware, requireLender, getMarketplace)
router.get('/marketplace/:loanId', authMiddleware, requireLender, getMarketplaceLoanDetails)
router.post('/', authMiddleware, requireBorrower, createLoan)
router.get('/', authMiddleware, requireBorrower, getMyLoans)

export default router
