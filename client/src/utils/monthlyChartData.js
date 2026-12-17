function createMonthlySeries(monthlyValues, count, referenceDate = new Date()) {
  if (!Number.isInteger(count) || count <= 0) return []

  const valuesByMonth = new Map()
  for (const item of Array.isArray(monthlyValues) ? monthlyValues : []) {
    const year = Number(item?._id?.year)
    const month = Number(item?._id?.month)
    const value = Number(item?.amount)
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isFinite(value)) continue
    valuesByMonth.set(`${year}-${month}`, value)
  }

  const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - count + 1, 1)
  return Array.from({ length: count }, (_, index) => {
    const monthDate = new Date(start.getFullYear(), start.getMonth() + index, 1)
    const year = monthDate.getFullYear()
    const month = monthDate.getMonth() + 1
    return {
      label: monthDate.toLocaleString(undefined, { month: 'short' }),
      key: `${year}-${month}`,
      value: valuesByMonth.get(`${year}-${month}`) || 0,
    }
  })
}

export default createMonthlySeries
