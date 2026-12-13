import AuditLog from '../models/AuditLog.js'

export async function recordAdminAction(request, action, targetType, targetId = '', details = {}) {
  const entry = await AuditLog.create({
    actor: request.user._id,
    action,
    targetType,
    targetId: String(targetId),
    ip: request.ip,
    details,
  })
  request.app.get('io')?.to('role:admin').emit('adminActivity', {
    type: action,
    targetType,
    targetId: String(targetId),
    loanId: targetType === 'Loan' ? String(targetId) : undefined,
    createdAt: entry.createdAt,
  })
  return entry
}
