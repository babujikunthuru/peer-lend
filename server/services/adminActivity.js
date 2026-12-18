const transactionTitles = {
  FUNDING: 'Loan funded',
  DISBURSEMENT: 'Loan disbursed',
  REPAYMENT: 'Repayment made',
  REPAYMENT_RECEIVED: 'Repayment received',
  INTEREST: 'Interest credited',
  DEPOSIT: 'Wallet deposit',
  WITHDRAWAL: 'Withdrawal',
  REFUND: 'Refund',
  PLATFORM_FEE: 'Platform fee recorded',
}

function readable(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

function nameOf(user, fallback = 'System') {
  return user?.name || user?.email || fallback
}

function makeEvent(type, targetType, targetId, createdAt, fields = {}) {
  return {
    id: `${type}-${targetId}-${new Date(createdAt || 0).getTime()}`,
    type,
    targetType,
    targetId: String(targetId || ''),
    createdAt,
    ...fields,
  }
}

export default function buildAdminActivity({
  loans = [],
  kycApplications = [],
  transactions = [],
  disputes = [],
  auditLogs = [],
}, limit = 15) {
  const events = [
    ...loans.map((loan) => {
      const history = loan.statusHistory?.[loan.statusHistory.length - 1]
      const historyMatchesStatus = history?.toStatus === loan.status
      const createdAt = historyMatchesStatus ? history.createdAt : loan.updatedAt || loan.createdAt
      const actorName = historyMatchesStatus
        ? nameOf(
          history.actor,
          history.actorRole === 'SYSTEM'
            ? 'System'
            : history.actorRole
              ? readable(history.actorRole)
              : nameOf(loan.borrower, 'Borrower'),
        )
        : 'System'

      return makeEvent(
        'loan-status',
        'Loan',
        loan._id,
        createdAt,
        {
          title: `Loan ${readable(loan.status)}`,
          actorName,
          subjectName: nameOf(loan.borrower, 'Borrower'),
          description: historyMatchesStatus && history.remark
            ? history.remark
            : loan.purpose || 'Loan request status updated.',
          amount: loan.amount,
          loanId: String(loan._id),
          loanStatus: loan.status,
        },
      )
    }),
    ...kycApplications.map((application) => {
      const reviewed = ['VERIFIED', 'REJECTED', 'RESUBMISSION_REQUIRED'].includes(application.status)
      const borrowerName = nameOf(application.borrower, 'Borrower')
      const occurredAt = reviewed
        ? application.reviewedAt || application.updatedAt
        : application.status === 'SUBMITTED'
          ? application.submittedAt || application.updatedAt
          : application.updatedAt || application.submittedAt
      return makeEvent(
        'kyc-status',
        'KycApplication',
        application._id,
        occurredAt || application.createdAt,
        {
          title: `KYC ${readable(application.status)}`,
          actorName: reviewed ? nameOf(application.reviewedBy) : borrowerName,
          subjectName: borrowerName,
          description: application.reviewReason || `KYC application ${readable(application.status).toLowerCase()}.`,
          applicationId: String(application._id),
        },
      )
    }),
    ...transactions.map((transaction) => makeEvent(
      'transaction',
      'Transaction',
      transaction._id,
      transaction.createdAt,
      {
        title: transactionTitles[transaction.type] || readable(transaction.type),
        actorName: nameOf(transaction.user),
        subjectName: transaction.loan?.purpose || '',
        description: transaction.status === 'COMPLETED'
          ? `${readable(transaction.type)} completed.`
          : `${readable(transaction.type)} ${readable(transaction.status)}.`,
        amount: transaction.amount,
        transactionStatus: transaction.status,
        reference: transaction.reference,
        loanId: transaction.loan?._id ? String(transaction.loan._id) : '',
      },
    )),
    ...disputes.map((dispute) => {
      const reviewed = ['RESOLVED', 'DISMISSED', 'IN_REVIEW'].includes(dispute.status)
      const borrowerName = nameOf(dispute.borrower, 'Borrower')
      return makeEvent(
        'dispute-status',
        'Dispute',
        dispute._id,
        dispute.reviewedAt || dispute.updatedAt || dispute.createdAt,
        {
          title: `Dispute ${readable(dispute.status)}`,
          actorName: reviewed ? nameOf(dispute.reviewedBy) : borrowerName,
          subjectName: borrowerName,
          description: dispute.adminResolution || dispute.subject,
          disputeId: String(dispute._id),
          loanId: dispute.loan?._id ? String(dispute.loan._id) : '',
        },
      )
    }),
    ...auditLogs
      .filter((entry) => !['Loan', 'KycApplication', 'Dispute'].includes(entry.targetType))
      .map((entry) => makeEvent(
        'audit',
        entry.targetType,
        entry.targetId,
        entry.createdAt,
        {
          title: readable(entry.action),
          actorName: nameOf(entry.actor),
          description: `${entry.targetType} record updated.`,
          ...(entry.targetType === 'KycDocument' && entry.details?.applicationId
            ? { applicationId: String(entry.details.applicationId) }
            : {}),
        },
      )),
  ]

  return events
    .sort((left, right) => new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime())
    .slice(0, Math.max(0, limit))
}
