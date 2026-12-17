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
import requireContactVerification from '../middleware/requireContactVerification.js'

const router = Router()

router.post('/:loanId/fund', authMiddleware, requireLender, requireContactVerification, fundLoan)
router.get('/wallet', authMiddleware, requireBorrower, requireContactVerification, getBorrowerWallet)
router.post('/wallet/deposit', authMiddleware, requireBorrower, requireContactVerification, addBorrowerWalletFunds)
router.get('/:loanId/repayments', authMiddleware, requireBorrower, requireContactVerification, getRepaymentDetails)
router.post('/:loanId/repay', authMiddleware, requireBorrower, requireContactVerification, repayLoan)
router.post('/draft', authMiddleware, requireBorrower, requireContactVerification, saveLoanDraft)
router.patch('/:loanId/draft', authMiddleware, requireBorrower, requireContactVerification, saveLoanDraft)
router.patch('/:loanId/submit', authMiddleware, requireBorrower, requireContactVerification, submitLoanDraft)
router.get('/marketplace', authMiddleware, requireLender, requireContactVerification, getMarketplace)
router.get('/marketplace/:loanId', authMiddleware, requireLender, requireContactVerification, getMarketplaceLoanDetails)
router.post('/', authMiddleware, requireBorrower, requireContactVerification, createLoan)
router.get('/', authMiddleware, requireBorrower, requireContactVerification, getMyLoans)

export default router
