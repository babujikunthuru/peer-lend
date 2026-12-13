import Loan from '../models/Loan.js'

export function monthlyPayment(amount, annualRate, months) {
  const monthlyRate = annualRate / 1200
  if (monthlyRate === 0) return amount / months
  const factor = (1 + monthlyRate) ** months
  return amount * monthlyRate * factor / (factor - 1)
}

export async function assessLoanApplication(kyc, borrowerId) {
  const income = Number(kyc.employment.monthlyIncome || 0) + Number(kyc.employment.otherMonthlyIncome || 0)
  const obligations = Number(kyc.employment.monthlyObligations || 0)
  const dti = income > 0 ? Math.round((obligations / income) * 10000) / 100 : 100
  const previous = await Loan.find({
    borrower: borrowerId,
    status: { $in: ['ACTIVE', 'FUNDED', 'COMPLETED', 'REPAID', 'OVERDUE', 'DEFAULTED'] },
  }).select('status').lean()

  let score = 650
  if (income >= 100000) score += 100
  else if (income >= 50000) score += 70
  else if (income >= 25000) score += 40
  if (dti < 20) score += 90
  else if (dti < 30) score += 55
  else if (dti < 40) score += 20
  if (['SALARIED', 'BUSINESS', 'SELF_EMPLOYED'].includes(kyc.employment.type)) score += 20
  if (kyc.employment.experienceYears >= 3) score += 20
  if (previous.some((loan) => ['OVERDUE', 'DEFAULTED'].includes(loan.status))) score -= 160
  else if (previous.some((loan) => ['COMPLETED', 'REPAID'].includes(loan.status))) score += 50
  score = Math.max(300, Math.min(900, score))

  return {
    score,
    grade: score >= 780 ? 'A' : score >= 680 ? 'B' : score >= 580 ? 'C' : 'D',
    debtToIncomePercent: dti,
    monthlyIncome: income,
    monthlyObligations: obligations,
  }
}

export function calculateMaximumEligibleAmount(income, obligations, annualRate, months, maxDtiPercent = 40) {
  const availablePayment = Math.max(0, income * maxDtiPercent / 100 - obligations)
  if (availablePayment === 0 || !months) return 0
  const monthlyRate = annualRate / 1200
  if (monthlyRate === 0) return availablePayment * months
  return availablePayment * (1 - (1 + monthlyRate) ** -months) / monthlyRate
}
