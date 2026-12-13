function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function installmentDate(startDate, installmentNumber, frequency) {
  const date = new Date(startDate)
  if (frequency === 'WEEKLY') {
    date.setDate(date.getDate() + 7 * installmentNumber)
    return date
  }
  if (frequency === 'BIWEEKLY') {
    date.setDate(date.getDate() + 14 * installmentNumber)
    return date
  }

  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + installmentNumber)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, lastDay))
  return date
}

export function buildRepaymentSchedule(principal, annualRate, durationMonths, frequency, startDate) {
  if (
    !Number.isFinite(principal)
    || principal <= 0
    || !Number.isFinite(annualRate)
    || annualRate < 0
    || annualRate > 60
    || !Number.isInteger(durationMonths)
    || durationMonths < 1
    || !['WEEKLY', 'BIWEEKLY', 'MONTHLY'].includes(frequency)
  ) {
    throw new Error('Cannot create a repayment schedule from invalid loan terms.')
  }

  const paymentsPerYear = frequency === 'WEEKLY' ? 52 : frequency === 'BIWEEKLY' ? 26 : 12
  const installments = Math.max(1, Math.ceil((durationMonths * paymentsPerYear) / 12))
  const periodicRate = annualRate / 100 / paymentsPerYear
  const payment = periodicRate === 0
    ? principal / installments
    : principal * (
      periodicRate * ((1 + periodicRate) ** installments)
      / (((1 + periodicRate) ** installments) - 1)
    )
  let balance = principal

  return Array.from({ length: installments }, (_value, index) => {
    const interestAmount = roundMoney(balance * periodicRate)
    const principalAmount = index === installments - 1
      ? roundMoney(balance)
      : Math.min(roundMoney(balance), roundMoney(payment - interestAmount))
    const amount = roundMoney(principalAmount + interestAmount)
    balance = Math.max(0, roundMoney(balance - principalAmount))

    return {
      installmentNumber: index + 1,
      dueDate: installmentDate(startDate, index + 1, frequency),
      principalAmount,
      interestAmount,
      amount,
    }
  })
}

export function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}
