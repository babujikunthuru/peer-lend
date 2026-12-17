export function appendLoanStatus(loan, { toStatus, actor = null, actorRole = 'SYSTEM', remark = '' }) {
  const fromStatus = loan.status || ''
  if (fromStatus === toStatus) return false
  loan.statusHistory ||= []
  loan.statusHistory.push({
    fromStatus,
    toStatus,
    actor,
    actorRole: String(actorRole || 'SYSTEM').toUpperCase(),
    remark: String(remark || '').trim().slice(0, 1000),
    createdAt: new Date(),
  })
  loan.status = toStatus
  return true
}
