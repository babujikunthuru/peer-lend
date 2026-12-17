import { randomUUID } from 'node:crypto'
import Counter from '../models/Counter.js'
import KycApplication from '../models/KycApplication.js'
import KycDocument from '../models/KycDocument.js'
import Loan from '../models/Loan.js'
import PlatformSettings from '../models/PlatformSettings.js'
import Repayment from '../models/Repayment.js'
import Transaction from '../models/Transaction.js'
import { assessLoanApplication, calculateMaximumEligibleAmount } from '../services/applicationAssessment.js'
import { sendStatusEmail } from '../services/otpDelivery.js'
import { emitLoanCreated, emitLoanFunded, emitRepaymentMade } from '../utils/loanEvents.js'
import { appendLoanStatus } from '../services/loanWorkflow.js'

const marketplaceStatuses = ['APPROVED', 'FUNDING']

function addCalendarMonths(date, months) {
  const result = new Date(date)
  const day = result.getDate()
  result.setDate(1)
  result.setMonth(result.getMonth() + months)
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()
  result.setDate(Math.min(day, lastDay))
  return result
}

function withoutBorrowerAddress(loan) {
  const publicLoan = { ...loan }
  delete publicLoan.address
  return publicLoan
}

function validateLoanRequest(body) {
  const errors = {}
  const amount = typeof body.amount === 'number' ? body.amount : Number(body.amount)
  const purpose = typeof body.purpose === 'string' ? body.purpose.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const duration = typeof body.duration === 'number' ? body.duration : Number(body.duration)
  const repaymentFrequency = typeof body.repaymentFrequency === 'string'
    ? body.repaymentFrequency.trim().toUpperCase()
    : ''
  const addressFields = [
    ['houseStreet', 'House, flat, or street address', 150],
    ['villageTown', 'Village or town', 100],
    ['mandal', 'Mandal or taluk', 100],
    ['postOffice', 'Post office', 100],
    ['district', 'District', 100],
    ['state', 'State', 100],
    ['country', 'Country', 100],
  ]
  const address = {}

  for (const [field, label, maxLength] of addressFields) {
    const value = typeof body.address?.[field] === 'string'
      ? body.address[field].trim()
      : ''
    if (!value) errors[`address.${field}`] = `${label} is required.`
    else if (value.length > maxLength) {
      errors[`address.${field}`] = `${label} cannot exceed ${maxLength} characters.`
    }
    address[field] = value
  }

  const pinCode = typeof body.address?.pinCode === 'string'
    ? body.address.pinCode.trim()
    : ''
  if (!pinCode) errors['address.pinCode'] = 'PIN code is required.'
  else if (!/^\d{6}$/.test(pinCode)) {
    errors['address.pinCode'] = 'Enter a valid 6-digit Indian PIN code.'
  }
  address.pinCode = pinCode

  if (body.amount === undefined || body.amount === '') {
    errors.amount = 'Loan amount is required.'
  } else if (!Number.isFinite(amount) || amount < 1 || !Number.isInteger(Math.round(amount * 100))) {
    errors.amount = 'Enter a valid amount of at least 1.'
  } else if (Math.round(amount * 100) !== amount * 100) {
    errors.amount = 'Amount can have no more than 2 decimal places.'
  }

  if (!purpose) errors.purpose = 'Loan purpose is required.'
  else if (purpose.length < 2 || purpose.length > 100) {
    errors.purpose = 'Purpose must be between 2 and 100 characters.'
  }

  if (!description) errors.description = 'Loan description is required.'
  else if (description.length < 20 || description.length > 2000) {
    errors.description = 'Description must be between 20 and 2000 characters.'
  }

  if (body.duration === undefined || body.duration === '') {
    errors.duration = 'Loan duration is required.'
  } else if (!Number.isInteger(duration) || duration < 1 || duration > 60) {
    errors.duration = 'Duration must be a whole number between 1 and 60 months.'
  }

  if (!['WEEKLY', 'BIWEEKLY', 'MONTHLY'].includes(repaymentFrequency)) {
    errors.repaymentFrequency = 'Choose weekly, biweekly, or monthly repayments.'
  }

  return {
    errors,
    values: { amount, purpose, description, duration, repaymentFrequency, address },
  }
}

export async function createLoan(request, response, next) {
  return submitLoanApplication(request, response, next)
}

async function getSubmittedKyc(userId) {
  const application = await KycApplication.findOne({ borrower: userId })
    .select('+identity.panEncrypted +bank.accountNumberEncrypted')
  if (!application || !['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED'].includes(application.status)) return null
  return application
}

function addressFromKyc(application) {
  const address = application.personal.currentAddress
  const street = `${address.line1 || ''} ${address.line2 || ''}`.trim().slice(0, 150)
  return {
    houseStreet: street,
    villageTown: address.city,
    mandal: address.city,
    postOffice: address.city,
    pinCode: address.pincode,
    district: address.city,
    state: address.state,
    country: address.country || 'India',
  }
}

async function newApplicationNumber() {
  const counter = await Counter.findOneAndUpdate(
    { _id: 'loanApplication' },
    { $inc: { sequence: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
  return `APP-${new Date().getFullYear()}-${String(counter.sequence).padStart(6, '0')}`
}

function draftValues(body, kyc) {
  const amount = body.amount === undefined || body.amount === '' ? 0 : Number(body.amount)
  const duration = body.duration === undefined || body.duration === '' ? 1 : Number(body.duration)
  return {
    amount: Number.isFinite(amount) ? amount : 0,
    purpose: typeof body.purpose === 'string' ? body.purpose.trim().slice(0, 100) : '',
    purposeCategory: typeof body.purposeCategory === 'string' ? body.purposeCategory.toUpperCase() : '',
    description: typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '',
    duration: Number.isInteger(duration) ? duration : 1,
    preferredInterestRate: body.preferredInterestRate === undefined || body.preferredInterestRate === ''
      ? null
      : Number(body.preferredInterestRate),
    repaymentFrequency: 'MONTHLY',
    address: addressFromKyc(kyc),
  }
}

export async function saveLoanDraft(request, response, next) {
  try {
    const kyc = await getSubmittedKyc(request.user._id)
    if (!kyc) {
      return response.status(403).json({ success: false, code: 'KYC_REQUIRED', message: 'Complete and submit your KYC application before starting a loan application.' })
    }
    const values = draftValues(request.body ?? {}, kyc)
    let loan
    if (request.params.loanId) {
      if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
        return response.status(400).json({ success: false, message: 'Invalid loan draft ID.' })
      }
      loan = await Loan.findOne({ _id: request.params.loanId, borrower: request.user._id, status: { $in: ['DRAFT', 'MORE_INFO_REQUIRED'] } })
      if (!loan) {
        const belongsToAnotherBorrower = await Loan.exists({ _id: request.params.loanId, borrower: { $ne: request.user._id } })
        return response.status(belongsToAnotherBorrower ? 403 : 404).json({
          success: false,
          message: belongsToAnotherBorrower ? 'You are not allowed to access this loan application.' : 'Loan draft not found.',
        })
      }
      Object.assign(loan, values)
      appendLoanStatus(loan, {
        toStatus: 'DRAFT',
        actor: request.user._id,
        actorRole: request.user.role,
        remark: loan.status === 'MORE_INFO_REQUIRED' ? 'Borrower reopened the returned application for corrections.' : '',
      })
    } else {
      loan = new Loan({
        borrower: request.user._id,
        applicationNumber: await newApplicationNumber(),
        ...values,
        remainingAmount: 0,
        status: 'DRAFT',
        statusHistory: [{
          fromStatus: '',
          toStatus: 'DRAFT',
          actor: request.user._id,
          actorRole: request.user.role,
          remark: 'Loan application draft created.',
          createdAt: new Date(),
        }],
      })
    }
    await loan.save()
    return response.json({ success: true, message: 'Loan application draft saved.', data: { loan } })
  } catch (error) {
    return next(error)
  }
}

export async function submitLoanDraft(request, response, next) {
  return submitLoanApplication(request, response, next)
}

async function submitLoanApplication(request, response, next) {
  try {
    const kyc = await getSubmittedKyc(request.user._id)
    if (!kyc) {
      return response.status(403).json({ success: false, code: 'KYC_REQUIRED', message: 'Complete and submit your KYC application before applying for a loan.' })
    }
    const body = request.body ?? {}
    const requestBody = {
      ...body,
      repaymentFrequency: 'MONTHLY',
      address: addressFromKyc(kyc),
    }
    const { errors, values } = validateLoanRequest(requestBody)

    if (Object.keys(errors).length > 0) {
      return response.status(400).json({
        success: false,
        message: 'Please correct the loan request details.',
        errors,
      })
    }

    const settings = await PlatformSettings.findById('platform').lean()
    const minimumAmount = settings?.minimumLoanAmount ?? 100
    const maximumAmount = settings?.maximumLoanAmount ?? 100000
    const minimumRate = settings?.minimumInterestRate ?? 5
    const maximumRate = settings?.maximumInterestRate ?? 30
    const maxDtiPercent = settings?.maximumDebtToIncomePercent ?? 40
    const preferredInterestRate = Number(body.preferredInterestRate)
    if (!Number.isFinite(preferredInterestRate)
      || preferredInterestRate < minimumRate
      || preferredInterestRate > maximumRate
      || Math.round(preferredInterestRate * 100) !== preferredInterestRate * 100) {
      return response.status(400).json({
        success: false,
        message: `Choose a preferred annual interest rate between ${minimumRate}% and ${maximumRate}%, with up to two decimal places.`,
      })
    }
    if (values.amount < minimumAmount || values.amount > maximumAmount) {
      return response.status(400).json({
        success: false,
        message: `Loan amount must be between ${minimumAmount} and ${maximumAmount}.`,
      })
    }
    const signatureErrors = {}
    const normalizeSignatureName = (value) => String(value || '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase()
    if (normalizeSignatureName(body.typedName) !== normalizeSignatureName(request.user.name)) {
      signatureErrors.typedName = `Type your full account name as registered: ${request.user.name.trim()}.`
    }
    if (body.esignConsent !== true) {
      signatureErrors.esignConsent = 'Accept the electronic signature declaration before submitting.'
    }
    if (Object.keys(signatureErrors).length > 0) {
      return response.status(400).json({
        success: false,
        message: 'Correct the electronic signature and declaration fields before submitting.',
        errors: signatureErrors,
      })
    }
    const employment = kyc.employment
    const monthlyIncome = Number(employment.monthlyIncome || 0) + Number(employment.otherMonthlyIncome || 0)
    const maximumEligibleAmount = calculateMaximumEligibleAmount(
      monthlyIncome,
      Number(employment.monthlyObligations || 0),
      preferredInterestRate,
      values.duration,
      maxDtiPercent,
    )
    if (values.amount > maximumEligibleAmount) {
      return response.status(400).json({
        success: false,
        message: `Based on the income and obligations on your verified profile, the maximum eligible amount for this term is ${Math.floor(maximumEligibleAmount)}.`,
        errors: { amount: `Reduce the requested amount to ${Math.floor(maximumEligibleAmount)} or less.` },
      })
    }
    const category = String(body.purposeCategory || '').toUpperCase()
    if (!['EDUCATION', 'MEDICAL', 'BUSINESS', 'HOME_IMPROVEMENT', 'PERSONAL', 'OTHER'].includes(category)) {
      return response.status(400).json({ success: false, message: 'Choose a supported loan purpose.' })
    }
    const supportDocuments = ['MEDICAL', 'BUSINESS'].includes(category)
      ? await KycDocument.find({ application: kyc._id, type: 'LOAN_SUPPORT' }).select('_id').lean()
      : []
    if (['MEDICAL', 'BUSINESS'].includes(category) && !supportDocuments.length) {
      return response.status(400).json({
        success: false,
        message: 'Upload a supporting document for medical or business loan requests.',
        errors: { supportingDocument: 'Upload a supporting document before submitting.' },
      })
    }
    const assessment = await assessLoanApplication(kyc, request.user._id)
    let loan
    if (request.params.loanId) {
      if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
        return response.status(400).json({ success: false, message: 'Invalid loan draft ID.' })
      }
      loan = await Loan.findOne({ _id: request.params.loanId, borrower: request.user._id, status: { $in: ['DRAFT', 'MORE_INFO_REQUIRED'] } })
      if (!loan) {
        const belongsToAnotherBorrower = await Loan.exists({ _id: request.params.loanId, borrower: { $ne: request.user._id } })
        return response.status(belongsToAnotherBorrower ? 403 : 404).json({
          success: false,
          message: belongsToAnotherBorrower ? 'You are not allowed to access this loan application.' : 'Loan draft not found.',
        })
      }
      Object.assign(loan, values)
    } else {
      loan = new Loan({
        borrower: request.user._id,
        applicationNumber: await newApplicationNumber(),
        status: 'DRAFT',
      })
      Object.assign(loan, values)
    }
    loan.applicationNumber ||= await newApplicationNumber()
    loan.purposeCategory = category
    loan.preferredInterestRate = preferredInterestRate
    loan.riskScore = assessment.score
    loan.riskGrade = assessment.grade
    loan.debtToIncomePercent = assessment.debtToIncomePercent
    loan.monthlyIncomeAtApplication = monthlyIncome
    loan.borrowerConsentAt = new Date()
    loan.borrowerConsentIp = request.ip
    loan.supportingDocuments = supportDocuments.map((document) => document._id)
    loan.kycApplication = kyc._id
    loan.fundedAmount = 0
    loan.remainingAmount = values.amount
    appendLoanStatus(loan, {
      toStatus: 'SUBMITTED',
      actor: request.user._id,
      actorRole: request.user.role,
      remark: 'Borrower submitted the loan application for review.',
    })
    await loan.save()

    const loanData = loan.toObject()
    try {
      await sendStatusEmail(
        request.user.email,
        'PeerLend loan application submitted',
        `Your loan application ${loan.applicationNumber} has been submitted for administrator review.`,
      )
    } catch (emailError) {
      console.error(`Loan was submitted, but status email could not be sent: ${emailError.message}`)
    }
    try {
      await emitLoanCreated(request.app.get('io'), loanData, request.user._id.toString())
    } catch (error) {
      console.error(`Loan ${loan._id} was created, but its realtime events could not be emitted: ${error.message}`)
    }

    return response.status(201).json({
      success: true,
      message: 'Loan request submitted successfully.',
      data: { loan: loanData },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getMyLoans(request, response, next) {
  try {
    const loans = await Loan.find({ borrower: request.user._id })
      .sort({ createdAt: -1 })
      .lean()
    const repayments = loans.length
      ? await Repayment.find({ loan: { $in: loans.map((loan) => loan._id) } })
        .sort({ loan: 1, installmentNumber: 1 })
        .lean()
      : []
    const repaymentsByLoan = new Map()
    for (const repayment of repayments) {
      const loanId = repayment.loan.toString()
      const schedule = repaymentsByLoan.get(loanId) || []
      schedule.push(repayment)
      repaymentsByLoan.set(loanId, schedule)
    }
    const loansWithRepaymentSummary = loans.map((loan) => {
      const schedule = repaymentsByLoan.get(loan._id.toString()) || []
      const nextRepayment = schedule.find((item) => item.status !== 'PAID')
      return {
        ...loan,
        emiAmount: schedule[0]?.amount ?? null,
        nextEmiAmount: nextRepayment
          ? Math.max(0, nextRepayment.amount - nextRepayment.paidAmount)
          : 0,
        nextEmiDueDate: nextRepayment?.dueDate ?? null,
        remainingRepaymentAmount: schedule.reduce(
          (total, item) => total + Math.max(0, item.amount - item.paidAmount),
          0,
        ),
      }
    })

    return response.json({
      success: true,
      message: 'Loan requests retrieved successfully.',
      data: {
        loans: loansWithRepaymentSummary,
        count: loansWithRepaymentSummary.length,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getMarketplaceLoans(request, response, next) {
  try {
    const loans = await Loan.find({
      status: { $in: marketplaceStatuses },
      remainingAmount: { $gt: 0 },
      borrower: { $ne: request.user._id },
    })
      .select('-address')
      .populate('borrower', 'name profileImage')
      .sort({ createdAt: -1 })
      .lean()

    return response.json({
      success: true,
      message: 'Available loan requests retrieved successfully.',
      data: {
        loans,
        count: loans.length,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function getMarketplaceLoan(request, response, next) {
  try {
    if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
      return response.status(400).json({
        success: false,
        message: 'Invalid loan request ID.',
      })
    }

    const loan = await Loan.findOne({
      _id: request.params.loanId,
      status: { $in: marketplaceStatuses },
      remainingAmount: { $gt: 0 },
      borrower: { $ne: request.user._id },
    })
      .select('-address')
      .populate('borrower', 'name profileImage')
      .lean()

    if (!loan) {
      return response.status(404).json({
        success: false,
        message: 'This loan request is not available in the marketplace.',
      })
    }

    return response.json({
      success: true,
      message: 'Loan request retrieved successfully.',
      data: { loan },
    })
  } catch (error) {
    return next(error)
  }
}

export async function fundLoan(request, response, next) {
  const amount = typeof request.body?.amount === 'number'
    ? request.body.amount
    : Number(request.body?.amount)

  if (
    request.body?.amount === undefined
    || request.body.amount === ''
    || !Number.isFinite(amount)
    || amount < 0.01
    || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7
  ) {
    return response.status(400).json({
      success: false,
      message: 'Enter a valid funding amount of at least 0.01 with no more than 2 decimal places.',
      errors: { amount: 'Funding amount must be at least 0.01 with up to 2 decimal places.' },
    })
  }

  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
    return response.status(400).json({
      success: false,
      message: 'Invalid loan request ID.',
    })
  }

  let transaction
  let fundingApplied = false
  let updatedLoan
  let completedTransaction

  try {
    const loan = await Loan.findById(request.params.loanId)

    if (!loan) {
      return response.status(404).json({
        success: false,
        message: 'Loan request not found.',
      })
    }

    if (loan.borrower.equals(request.user._id)) {
      return response.status(403).json({
        success: false,
        message: 'You cannot fund your own loan request.',
      })
    }

    if (!marketplaceStatuses.includes(loan.status) || loan.remainingAmount <= 0) {
      return response.status(409).json({
        success: false,
        message: 'This loan is not currently available for funding.',
      })
    }

    if (amount > loan.remainingAmount) {
      return response.status(400).json({
        success: false,
        message: 'Funding amount cannot exceed the remaining loan amount.',
        errors: { amount: `The remaining amount is ${loan.remainingAmount}.` },
      })
    }

    transaction = await Transaction.create({
      user: request.user._id,
      loan: loan._id,
      borrower: loan.borrower,
      lender: request.user._id,
      amount,
      type: 'FUNDING',
      reference: `PL-${randomUUID()}`,
      status: 'PENDING',
      simulated: true,
    })

    const repaymentStartDate = new Date()
    const dueDate = addCalendarMonths(repaymentStartDate, loan.duration)
    updatedLoan = await Loan.findOneAndUpdate(
      {
        _id: loan._id,
        borrower: { $ne: request.user._id },
        status: { $in: marketplaceStatuses },
        remainingAmount: { $gte: amount },
      },
      [
        {
          $set: {
            fundedAmount: {
              $round: [{ $add: [{ $ifNull: ['$fundedAmount', 0] }, amount] }, 2],
            },
            remainingAmount: {
              $round: [{ $subtract: ['$remainingAmount', amount] }, 2],
            },
            status: {
              $cond: [
                { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                'FUNDED',
                'FUNDING',
              ],
            },
            repaymentStartDate: {
              $cond: [
                { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                { $ifNull: ['$repaymentStartDate', repaymentStartDate] },
                '$repaymentStartDate',
              ],
            },
            dueDate: {
              $cond: [
                { $lte: [{ $subtract: ['$remainingAmount', amount] }, 0] },
                { $ifNull: ['$dueDate', dueDate] },
                '$dueDate',
              ],
            },
            updatedAt: '$$NOW',
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true },
    )

    if (!updatedLoan) {
      await Transaction.findByIdAndUpdate(transaction._id, {
        status: 'FAILED',
        failureReason: 'The loan changed or no longer has enough remaining funds.',
      })

      const currentLoan = await Loan.findById(loan._id).select('remainingAmount status')
      if (!currentLoan) {
        return response.status(404).json({
          success: false,
          message: 'Loan request not found.',
        })
      }

      if (amount > currentLoan.remainingAmount) {
        return response.status(400).json({
          success: false,
          message: 'Funding amount cannot exceed the remaining loan amount.',
          errors: { amount: `The remaining amount is ${currentLoan.remainingAmount}.` },
        })
      }

      return response.status(409).json({
        success: false,
        message: 'This loan changed while you were funding it. Refresh and try again.',
      })
    }

    fundingApplied = true

    try {
      completedTransaction = await Transaction.findByIdAndUpdate(
        transaction._id,
        { status: 'COMPLETED' },
        { returnDocument: 'after' },
      ).lean()
    } catch (error) {
      console.error(`Funding ${transaction._id} was applied, but its transaction record could not be finalized: ${error.message}`)
    }

    let loanData = updatedLoan.toObject()
    try {
      const populatedLoan = await updatedLoan.populate('borrower', 'name profileImage')
      loanData = populatedLoan.toObject()
    } catch (error) {
      console.error(`Funding ${transaction._id} was applied, but borrower details could not be loaded: ${error.message}`)
    }

    try {
      emitLoanFunded(
        request.app.get('io'),
        loanData,
        completedTransaction ?? transaction,
        request.user._id.toString(),
      )
    } catch (error) {
      console.error(`Funding ${transaction._id} was applied, but its realtime event could not be emitted: ${error.message}`)
    }

    return response.status(200).json({
      success: true,
      message: 'Simulated funding successful.',
      data: {
        loan: withoutBorrowerAddress(loanData),
        transaction: completedTransaction ?? {
          _id: transaction._id,
          amount,
          type: 'FUNDING',
          reference: transaction.reference,
          status: 'PENDING',
          simulated: true,
        },
      },
    })
  } catch (error) {
    if (fundingApplied && updatedLoan) {
      return response.status(200).json({
        success: true,
        message: 'Simulated funding successful.',
        data: {
          loan: withoutBorrowerAddress(updatedLoan.toObject()),
          transaction: completedTransaction ?? {
            _id: transaction?._id,
            amount,
            type: 'FUNDING',
            reference: transaction?.reference,
            status: 'PENDING',
            simulated: true,
          },
        },
        warning: 'Funding was applied, but some supplementary details could not be completed.',
      })
    }

    if (transaction && !fundingApplied) {
      try {
        await Transaction.findByIdAndUpdate(transaction._id, {
          status: 'FAILED',
          failureReason: 'The simulated funding could not be applied.',
        })
      } catch (recordError) {
        console.error(`Could not mark failed funding transaction ${transaction._id}: ${recordError.message}`)
      }
    }

    return next(error)
  }
}

export async function getRepaymentDetails(request, response, next) {
  try {
    if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
      return response.status(400).json({
        success: false,
        message: 'Invalid loan request ID.',
      })
    }

    const loan = await Loan.findOne({
      _id: request.params.loanId,
      borrower: request.user._id,
    }).lean()

    if (!loan) {
      return response.status(404).json({
        success: false,
        message: 'Loan request not found.',
      })
    }

    const [transactions, schedule] = await Promise.all([
      Transaction.find({
        loan: loan._id,
        user: request.user._id,
        type: 'REPAYMENT',
      })
        .sort({ createdAt: -1 })
        .lean(),
      Repayment.find({ loan: loan._id })
        .sort({ installmentNumber: 1 })
        .lean(),
    ])

    return response.json({
      success: true,
      message: 'Repayment details retrieved successfully.',
      data: { loan, transactions, schedule },
    })
  } catch (error) {
    return next(error)
  }
}

export async function repayLoan(request, response, next) {
  const amount = typeof request.body?.amount === 'number'
    ? request.body.amount
    : Number(request.body?.amount)

  if (
    request.body?.amount === undefined
    || request.body.amount === ''
    || !Number.isFinite(amount)
    || amount < 0.01
    || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7
  ) {
    return response.status(400).json({
      success: false,
      message: 'Enter a valid repayment amount of at least 0.01 with no more than 2 decimal places.',
      errors: { amount: 'Repayment amount must be at least 0.01 with up to 2 decimal places.' },
    })
  }

  if (!/^[0-9a-fA-F]{24}$/.test(request.params.loanId)) {
    return response.status(400).json({
      success: false,
      message: 'Invalid loan request ID.',
    })
  }

  let transaction
  let repaymentApplied = false
  let updatedLoan
  let completedTransaction

  try {
    const loan = await Loan.findOne({
      _id: request.params.loanId,
      borrower: request.user._id,
    })

    if (!loan) {
      return response.status(404).json({
        success: false,
        message: 'Loan request not found.',
      })
    }

    if (!['FUNDED', 'ACTIVE', 'OVERDUE'].includes(loan.status)) {
      return response.status(409).json({
        success: false,
        message: 'Repayments are available once this loan is fully funded.',
      })
    }

    const paidAmount = Number(loan.paidAmount) || 0
    const remainingAmount = Math.round((loan.amount - paidAmount) * 100) / 100

    if (remainingAmount <= 0) {
      return response.status(409).json({
        success: false,
        message: 'This loan has already been fully repaid.',
      })
    }

    if (amount > remainingAmount) {
      return response.status(400).json({
        success: false,
        message: 'Repayment amount cannot exceed the remaining loan balance.',
        errors: { amount: `The remaining balance is ${remainingAmount}.` },
      })
    }

    transaction = await Transaction.create({
      user: request.user._id,
      loan: loan._id,
      borrower: loan.borrower,
      amount,
      type: 'REPAYMENT',
      reference: `PL-${randomUUID()}`,
      status: 'PENDING',
      simulated: true,
    })

    updatedLoan = await Loan.findOneAndUpdate(
      {
        _id: loan._id,
        borrower: request.user._id,
        status: { $in: ['FUNDED', 'ACTIVE', 'OVERDUE'] },
        $expr: {
          $gte: [
            { $subtract: ['$amount', { $ifNull: ['$paidAmount', 0] }] },
            amount,
          ],
        },
      },
      [
        {
          $set: {
            paidAmount: {
              $round: [{ $add: [{ $ifNull: ['$paidAmount', 0] }, amount] }, 2],
            },
            status: {
              $cond: [
                { $lte: [{ $subtract: ['$amount', { $add: [{ $ifNull: ['$paidAmount', 0] }, amount] }] }, 0] },
                'COMPLETED',
                { $cond: [{ $eq: ['$status', 'OVERDUE'] }, 'OVERDUE', 'ACTIVE'] },
              ],
            },
            repaymentStartDate: { $ifNull: ['$repaymentStartDate', '$$NOW'] },
            dueDate: { $ifNull: ['$dueDate', addCalendarMonths(new Date(), loan.duration)] },
            updatedAt: '$$NOW',
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true },
    )

    if (!updatedLoan) {
      await Transaction.findByIdAndUpdate(transaction._id, {
        status: 'FAILED',
        failureReason: 'The loan balance changed before this repayment could be applied.',
      })

      const currentLoan = await Loan.findOne({
        _id: loan._id,
        borrower: request.user._id,
      }).select('amount paidAmount status')

      if (!currentLoan) {
        return response.status(404).json({
          success: false,
          message: 'Loan request not found.',
        })
      }

      const latestBalance = Math.max(
        0,
        Math.round((currentLoan.amount - (Number(currentLoan.paidAmount) || 0)) * 100) / 100,
      )

      if (amount > latestBalance) {
        return response.status(400).json({
          success: false,
          message: 'Repayment amount cannot exceed the remaining loan balance.',
          errors: { amount: `The remaining balance is ${latestBalance}.` },
        })
      }

      return response.status(409).json({
        success: false,
        message: 'This loan changed while you were making a repayment. Refresh and try again.',
      })
    }

    repaymentApplied = true

    try {
      completedTransaction = await Transaction.findByIdAndUpdate(
        transaction._id,
        { status: 'COMPLETED' },
        { returnDocument: 'after' },
      ).lean()
    } catch (error) {
      console.error(`Repayment ${transaction._id} was applied, but its transaction record could not be finalized: ${error.message}`)
    }

    try {
      const fundingTransactions = await Transaction.find({
        loan: loan._id,
        type: { $in: ['FUNDING', 'SIMULATED_FUNDING'] },
        status: 'COMPLETED',
      }).select('user lender').lean()
      const lenderIds = [...new Set(fundingTransactions
        .map((funding) => funding.user ?? funding.lender)
        .filter(Boolean)
        .map((userId) => userId.toString()))]
      emitRepaymentMade(
        request.app.get('io'),
        updatedLoan.toObject(),
        completedTransaction ?? transaction,
        lenderIds,
      )
    } catch (error) {
      console.error(`Repayment ${transaction._id} was applied, but its realtime events could not be emitted: ${error.message}`)
    }

    return response.status(200).json({
      success: true,
      message: 'Simulated repayment successful.',
      data: {
        loan: updatedLoan.toObject(),
        transaction: completedTransaction ?? {
          _id: transaction._id,
          amount,
          type: 'REPAYMENT',
          reference: transaction.reference,
          status: 'PENDING',
          simulated: true,
        },
      },
    })
  } catch (error) {
    if (repaymentApplied && updatedLoan) {
      return response.status(200).json({
        success: true,
        message: 'Simulated repayment successful.',
        data: {
          loan: updatedLoan.toObject(),
          transaction: completedTransaction ?? {
            _id: transaction?._id,
            amount,
            type: 'REPAYMENT',
            reference: transaction?.reference,
            status: 'PENDING',
            simulated: true,
          },
        },
        warning: 'Repayment was applied, but some supplementary details could not be completed.',
      })
    }

    if (transaction && !repaymentApplied) {
      try {
        await Transaction.findByIdAndUpdate(transaction._id, {
          status: 'FAILED',
          failureReason: 'The simulated repayment could not be applied.',
        })
      } catch (recordError) {
        console.error(`Could not mark failed repayment transaction ${transaction._id}: ${recordError.message}`)
      }
    }

    return next(error)
  }
}
