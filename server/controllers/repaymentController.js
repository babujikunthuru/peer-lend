import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import Investment from '../models/Investment.js'
import Loan from '../models/Loan.js'
import Repayment from '../models/Repayment.js'
import Transaction from '../models/Transaction.js'
import User from '../models/User.js'
import { roundCurrency } from '../services/repaymentSchedule.js'
import { emitAdminActivity, emitRepaymentMade } from '../utils/loanEvents.js'

function fail(response, status, message) {
  return response.status(status).json({ success: false, message })
}

function parseAmount(raw) {
  const amount = typeof raw === 'number' ? raw : Number(raw)
  if (
    raw === undefined
    || raw === ''
    || !Number.isFinite(amount)
    || amount < 0.01
    || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7
  ) return null
  return roundCurrency(amount)
}

function transactionReference() {
  return `PL-${randomUUID()}`
}

export async function getRepaymentDetails(request, response, next) {
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) return fail(response, 400, 'Invalid loan request ID.')
  try {
    const loan = await Loan.findById(request.params.loanId).lean()
    if (!loan) return fail(response, 404, 'Loan request not found.')
    if (loan.borrower.toString() !== request.user._id.toString()) {
      return fail(response, 403, 'You are not allowed to access this loan.')
    }
    const [transactions, repayments, borrower] = await Promise.all([
      Transaction.find({
        loan: loan._id,
        user: request.user._id,
        type: 'REPAYMENT',
      }).sort({ createdAt: -1 }).lean(),
      Repayment.find({ loan: loan._id }).sort({ installmentNumber: 1 }).lean(),
      User.findById(request.user._id).select('walletBalance').lean(),
    ])
    const nextRepayment = repayments.find((item) => item.status !== 'PAID') || null
    return response.json({
      success: true,
      message: 'Repayment details retrieved successfully.',
      data: {
        loan,
        transactions,
        repayments,
        nextRepayment,
        walletBalance: roundCurrency(borrower?.walletBalance || 0),
        totalOutstanding: roundCurrency(repayments.reduce(
          (sum, item) => sum + Math.max(0, item.amount - item.paidAmount),
          0,
        )),
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function repayLoan(request, response, next) {
  const amount = parseAmount(request.body?.amount)
  if (amount === null) return fail(response, 400, 'Enter a valid repayment amount of at least 0.01 with no more than two decimal places.')
  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) return fail(response, 400, 'Invalid loan request ID.')

  const session = await mongoose.startSession()
  let committed
  try {
    await session.withTransaction(async () => {
      const loan = await Loan.findById(request.params.loanId).session(session)
      if (!loan) throw Object.assign(new Error('Loan request not found.'), { statusCode: 404 })
      if (loan.borrower.toString() !== request.user._id.toString()) {
        throw Object.assign(new Error('You are not allowed to access this loan.'), { statusCode: 403 })
      }
      if (!['ACTIVE', 'OVERDUE', 'FUNDED'].includes(loan.status)) {
        throw Object.assign(new Error('Repayments are available once this loan is fully funded.'), { statusCode: 409 })
      }

      const schedule = await Repayment.find({ loan: loan._id })
        .sort({ installmentNumber: 1 })
        .session(session)
      if (!schedule.length) {
        throw Object.assign(new Error('This loan has no EMI schedule. Contact the administrator.'), { statusCode: 409 })
      }
      const outstanding = roundCurrency(schedule.reduce(
        (sum, item) => sum + Math.max(0, item.amount - item.paidAmount),
        0,
      ))
      if (outstanding <= 0) throw Object.assign(new Error('This loan has already been fully repaid.'), { statusCode: 409 })
      if (amount > outstanding) {
        throw Object.assign(new Error(`Repayment cannot exceed the remaining scheduled balance of ${outstanding.toFixed(2)}.`), { statusCode: 400 })
      }

      const borrower = await User.findOneAndUpdate(
        { _id: request.user._id, walletBalance: { $gte: amount } },
        { $inc: { walletBalance: -amount } },
        { returnDocument: 'after', session },
      )
      if (!borrower) {
        throw Object.assign(new Error('Your test wallet does not have enough available funds. Add test funds and retry.'), { statusCode: 409 })
      }

      let amountLeft = amount
      let principalPaid = 0
      let interestPaid = 0
      const updatedSchedule = []
      for (const installment of schedule) {
        if (amountLeft <= 0) break
        const installmentOutstanding = roundCurrency(installment.amount - installment.paidAmount)
        if (installmentOutstanding <= 0) continue
        const payment = Math.min(amountLeft, installmentOutstanding)
        const interestOutstanding = roundCurrency(installment.interestAmount - installment.interestPaid)
        const paidInterest = Math.min(payment, interestOutstanding)
        const paidPrincipal = roundCurrency(payment - paidInterest)
        const nextPaidAmount = roundCurrency(installment.paidAmount + payment)
        const updatedInstallment = await Repayment.findOneAndUpdate(
          { _id: installment._id, paidAmount: installment.paidAmount },
          {
            $set: {
              paidAmount: nextPaidAmount,
              interestPaid: roundCurrency(installment.interestPaid + paidInterest),
              principalPaid: roundCurrency(installment.principalPaid + paidPrincipal),
              status: nextPaidAmount >= installment.amount ? 'PAID' : 'PARTIAL',
            },
          },
          { returnDocument: 'after', session },
        )
        if (!updatedInstallment) {
          throw Object.assign(new Error('This EMI changed while your payment was processing. Refresh and retry.'), { statusCode: 409 })
        }
        updatedSchedule.push(updatedInstallment)
        amountLeft = roundCurrency(amountLeft - payment)
        principalPaid = roundCurrency(principalPaid + paidPrincipal)
        interestPaid = roundCurrency(interestPaid + paidInterest)
      }
      if (amountLeft > 0) throw new Error('Repayment could not be fully allocated to the EMI schedule.')

      const completed = schedule.every((installment) => {
        const updated = updatedSchedule.find((item) => item._id.equals(installment._id))
        return (updated?.paidAmount ?? installment.paidAmount) >= installment.amount
      })
      const overdue = schedule.some((installment) => {
        const updated = updatedSchedule.find((item) => item._id.equals(installment._id))
        const paid = updated?.paidAmount ?? installment.paidAmount
        return paid < installment.amount && installment.dueDate < new Date()
      })
      const nextStatus = completed ? 'COMPLETED' : overdue ? 'OVERDUE' : 'ACTIVE'
      const previousTotalRepaid = Number(loan.totalRepaidAmount) || 0
      const updatedLoan = await Loan.findOneAndUpdate(
        {
          _id: loan._id,
          borrower: request.user._id,
          status: { $in: ['ACTIVE', 'OVERDUE', 'FUNDED'] },
          $expr: { $eq: [{ $ifNull: ['$totalRepaidAmount', 0] }, previousTotalRepaid] },
        },
        {
          $set: { status: nextStatus },
          $inc: {
            paidAmount: principalPaid,
            interestPaidAmount: interestPaid,
            totalRepaidAmount: amount,
          },
        },
        { returnDocument: 'after', session },
      )
      if (!updatedLoan) {
        throw Object.assign(new Error('This loan changed while your repayment was processing. Refresh and retry.'), { statusCode: 409 })
      }

      const investments = await Investment.find({ loan: loan._id }).session(session)
      if (!investments.length) throw new Error('No lender investments were found for this loan.')
      const borrowerTransaction = (await Transaction.create([{
        user: request.user._id,
        borrower: request.user._id,
        loan: loan._id,
        amount,
        type: 'REPAYMENT',
        reference: transactionReference(),
        status: 'COMPLETED',
        simulated: true,
      }], { session }))[0]
      const lenderIds = []
      let principalAllocated = 0
      let interestAllocated = 0

      for (const [index, investment] of investments.entries()) {
        const share = investment.amountInvested / loan.amount
        const principalRemaining = roundCurrency(principalPaid - principalAllocated)
        const interestRemaining = roundCurrency(interestPaid - interestAllocated)
        const lenderPrincipal = index === investments.length - 1
          ? Math.max(0, principalRemaining)
          : Math.min(principalRemaining, Math.floor(principalPaid * share * 100 + 1e-8) / 100)
        const lenderInterest = index === investments.length - 1
          ? Math.max(0, interestRemaining)
          : Math.min(interestRemaining, Math.floor(interestPaid * share * 100 + 1e-8) / 100)
        principalAllocated = roundCurrency(principalAllocated + lenderPrincipal)
        interestAllocated = roundCurrency(interestAllocated + lenderInterest)
        const lenderId = investment.lender.toString()
        lenderIds.push(lenderId)

        await Investment.findByIdAndUpdate(
          investment._id,
          {
            $inc: { principalRepaid: lenderPrincipal, interestEarned: lenderInterest },
            $set: { status: nextStatus },
          },
          { session },
        )
        const creditedAmount = roundCurrency(lenderPrincipal + lenderInterest)
        if (creditedAmount > 0) {
          await User.findByIdAndUpdate(
            investment.lender,
            { $inc: { walletBalance: creditedAmount } },
            { session },
          )
        }
        if (lenderPrincipal > 0) {
          await Transaction.create([{
            user: investment.lender,
            lender: investment.lender,
            borrower: request.user._id,
            loan: loan._id,
            amount: lenderPrincipal,
            type: 'REPAYMENT_RECEIVED',
            reference: transactionReference(),
            status: 'COMPLETED',
            simulated: true,
          }], { session })
        }
        if (lenderInterest > 0) {
          await Transaction.create([{
            user: investment.lender,
            lender: investment.lender,
            borrower: request.user._id,
            loan: loan._id,
            amount: lenderInterest,
            type: 'INTEREST',
            reference: transactionReference(),
            status: 'COMPLETED',
            simulated: true,
          }], { session })
        }
      }

      committed = {
        loan: updatedLoan.toObject(),
        transaction: borrowerTransaction.toObject(),
        lenderIds,
        walletBalance: roundCurrency(borrower.walletBalance),
      }
    })

    try {
      await emitRepaymentMade(
        request.app.get('io'),
        committed.loan,
        committed.transaction,
        committed.lenderIds,
      )
    } catch (error) {
      console.error(`Repayment ${committed.transaction._id} committed, but notifications could not be emitted: ${error.message}`)
    }
    try {
      request.app.get('io')?.to(`user:${request.user._id}`).emit('walletUpdated', {
        availableBalance: committed.walletBalance,
        transaction: committed.transaction,
      })
    } catch (error) {
      console.error(`Repayment ${committed.transaction._id} committed, but wallet status could not be emitted: ${error.message}`)
    }

    const repayments = await Repayment.find({ loan: request.params.loanId })
      .sort({ installmentNumber: 1 })
      .lean()
    return response.json({
      success: true,
      message: 'Test-mode EMI repayment recorded successfully.',
      data: {
        loan: committed.loan,
        transaction: committed.transaction,
        repayments,
        nextRepayment: repayments.find((item) => item.status !== 'PAID') || null,
        availableBalance: committed.walletBalance,
      },
    })
  } catch (error) {
    if (error.statusCode) return fail(response, error.statusCode, error.message)
    return next(error)
  } finally {
    await session.endSession()
  }
}

export async function getBorrowerWallet(request, response, next) {
  try {
    const borrower = await User.findById(request.user._id).select('walletBalance').lean()
    if (!borrower) return fail(response, 404, 'Borrower account not found.')
    return response.json({
      success: true,
      message: 'Test-mode borrower wallet retrieved successfully.',
      data: { availableBalance: roundCurrency(borrower.walletBalance || 0), mode: 'TEST' },
    })
  } catch (error) {
    return next(error)
  }
}

export async function addBorrowerWalletFunds(request, response, next) {
  const amount = parseAmount(request.body?.amount)
  if (amount === null) return fail(response, 400, 'Enter a valid amount of at least 0.01 with no more than two decimal places.')

  const session = await mongoose.startSession()
  let transaction
  let availableBalance
  try {
    await session.withTransaction(async () => {
      const borrower = await User.findByIdAndUpdate(
        request.user._id,
        { $inc: { walletBalance: amount } },
        { returnDocument: 'after', session },
      )
      if (!borrower) throw Object.assign(new Error('Borrower account not found.'), { statusCode: 404 })
      availableBalance = roundCurrency(borrower.walletBalance)
      ;[transaction] = await Transaction.create([{
        user: request.user._id,
        borrower: request.user._id,
        amount,
        type: 'DEPOSIT',
        reference: transactionReference(),
        status: 'COMPLETED',
        simulated: true,
      }], { session })
    })
    try {
      const io = request.app.get('io')
      io?.to(`user:${request.user._id}`).emit('walletUpdated', {
        availableBalance,
        transaction: transaction.toObject(),
      })
      emitAdminActivity(io, {
        type: 'WALLET_DEPOSIT',
        targetType: 'Transaction',
        targetId: transaction._id,
        createdAt: transaction.createdAt,
      })
    } catch (error) {
      console.error(`Wallet deposit ${transaction._id} committed, but wallet status could not be emitted: ${error.message}`)
    }
    return response.status(201).json({
      success: true,
      message: 'Test-mode funds added to your wallet.',
      data: { transaction, availableBalance },
    })
  } catch (error) {
    if (error.statusCode) return fail(response, error.statusCode, error.message)
    return next(error)
  } finally {
    await session.endSession()
  }
}
