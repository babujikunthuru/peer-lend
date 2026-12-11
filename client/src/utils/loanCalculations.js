export function calculateMonthlyPayment(principal, annualRate, months) {
  if (
    !Number.isFinite(principal)
    || principal <= 0
    || principal > 1_000_000_000
    || !Number.isFinite(annualRate)
    || annualRate < 0
    || annualRate > 60
    || !Number.isInteger(months)
    || months < 1
    || months > 600
  ) {
    return null
  }

  const monthlyRate = annualRate / 1200
  if (monthlyRate === 0) return principal / months

  const growth = (1 + monthlyRate) ** months
  return principal * ((monthlyRate * growth) / (growth - 1))
}

function simulatePayoff(principal, monthlyRate, scheduledPayment, extraPayment) {
  let balance = principal
  let interestPaid = 0
  let months = 0

  while (balance > 0.005 && months < 1200) {
    const interest = balance * monthlyRate
    const payment = Math.min(balance + interest, scheduledPayment + extraPayment)
    if (payment <= interest) return null

    balance = Math.max(0, balance + interest - payment)
    interestPaid += interest
    months += 1
  }

  return balance <= 0.005 ? { months, interestPaid } : null
}

export function simulateEarlyRepayment(principal, annualRate, months, extraPayment) {
  if (
    !Number.isFinite(extraPayment)
    || extraPayment < 0
  ) {
    return null
  }

  const scheduledPayment = calculateMonthlyPayment(principal, annualRate, months)
  if (scheduledPayment === null) return null

  const monthlyRate = annualRate / 1200
  const standard = simulatePayoff(principal, monthlyRate, scheduledPayment, 0)
  const accelerated = simulatePayoff(principal, monthlyRate, scheduledPayment, extraPayment)

  if (!standard || !accelerated) return null

  return {
    scheduledPayment,
    standard,
    accelerated,
    interestSaved: Math.max(0, standard.interestPaid - accelerated.interestPaid),
    monthsSaved: Math.max(0, standard.months - accelerated.months),
  }
}
