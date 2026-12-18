const inrFormatter = new Intl.NumberFormat('te-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

function formatINR(value) {
  const amount = Number(value)
  return inrFormatter.format(Number.isFinite(amount) ? amount : 0)
}

export default formatINR
