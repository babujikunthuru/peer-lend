import { useState } from 'react'
import { Badge, Button, DataTable } from './DashboardPrimitives.jsx'
import { adminApi, getApiErrorMessage } from '../services/api.js'
import formatINR from '../utils/formatCurrency.js'

function AdminApprovalQueue({
  loans = [],
  kycApplications = [],
  withdrawals = [],
  minimumInterestRate = 5,
  maximumInterestRate = 30,
  onReviewed,
}) {
  const [interestRates, setInterestRates] = useState({})
  const [outcomes, setOutcomes] = useState({})
  const [retainedRows, setRetainedRows] = useState({})
  const [busyKey, setBusyKey] = useState('')
  const [error, setError] = useState('')

  const pendingRows = [
    ...loans
      .filter((loan) => ['PENDING', 'UNDER_REVIEW'].includes(loan.status))
      .map((loan) => ({
        key: `loan-${loan._id}`,
        kind: 'Loan request',
        subject: `${loan.purpose} · ${loan.borrower?.name || 'Borrower'}`,
        amount: loan.amount,
        date: loan.createdAt,
        loan,
      })),
    ...kycApplications.flatMap((application) => (application.documents || [])
      .filter((document) => !['APPROVED', 'REJECTED'].includes(document.status))
      .map((document) => ({
        key: `document-${document._id}`,
        kind: 'KYC document',
        subject: `${document.type.replaceAll('_', ' ')} · ${application.borrower?.name || 'Borrower'}`,
        date: document.createdAt || application.submittedAt,
        applicationId: application._id,
        document,
      }))),
    ...withdrawals
      .filter((withdrawal) => withdrawal.status === 'PENDING')
      .map((withdrawal) => ({
        key: `withdrawal-${withdrawal._id}`,
        kind: 'Withdrawal',
        subject: withdrawal.user?.name || withdrawal.user?.email || 'Lender withdrawal',
        amount: withdrawal.amount,
        date: withdrawal.createdAt,
        withdrawal,
      })),
  ]
  const retained = Object.values(retainedRows)
  const retainedKeys = new Set(retained.map((row) => row.key))
  const rows = [...retained, ...pendingRows.filter((row) => !retainedKeys.has(row.key))]
    .sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0))
    .slice(0, 12)

  function outcomeLabel(key) {
    return outcomes[key] === 'approve' ? 'Approved' : outcomes[key] === 'reject' ? 'Rejected' : ''
  }

  async function review(row, decision) {
    setError('')
    if (busyKey) return

    let reason = ''
    if (decision === 'reject') {
      reason = window.prompt(`Reason for rejecting ${row.kind.toLowerCase()}:`) || ''
      if (!reason.trim()) return
      if (row.loan && reason.trim().length < 10) {
        setError('Loan rejection reasons must be at least 10 characters.')
        return
      }
    }

    const interestRate = Number(interestRates[row.key] ?? row.loan?.interestRate)
    if (row.loan && decision === 'approve' && (
      !Number.isFinite(interestRate)
      || interestRate < minimumInterestRate
      || interestRate > maximumInterestRate
    )) {
      setError(`Enter an annual APR from ${minimumInterestRate}% to ${maximumInterestRate}% before approving this loan.`)
      return
    }

    setBusyKey(row.key)
    try {
      if (row.loan) {
        await adminApi.reviewLoan(row.loan._id, decision, decision === 'approve'
          ? { interestRate }
          : { reason: reason.trim() })
      } else if (row.document) {
        await adminApi.reviewKycDocument(
          row.applicationId,
          row.document._id,
          decision,
          { reason: reason.trim() },
        )
      } else {
        await adminApi.reviewWithdrawal(row.withdrawal._id, decision)
      }

      setRetainedRows((current) => ({ ...current, [row.key]: row }))
      setOutcomes((current) => ({ ...current, [row.key]: decision }))
      await onReviewed()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, `Could not ${decision} this ${row.kind.toLowerCase()}.`))
    } finally {
      setBusyKey('')
    }
  }

  return (
    <div className="admin-approval-queue">
      {error && <p className="role-dashboard-error" role="alert">{error}</p>}
      <DataTable
        ariaLabel="Admin loan, KYC document, and withdrawal approval queue"
        emptyMessage="There are no loan, KYC document, or withdrawal approvals waiting."
        columns={[
          { key: 'kind', header: 'Type' },
          { key: 'subject', header: 'Request' },
          {
            key: 'amount',
            header: 'Amount / date',
            render: (row) => row.amount != null
              ? formatINR(row.amount)
              : row.date ? new Date(row.date).toLocaleDateString() : '—',
          },
          {
            key: 'status',
            header: 'Status',
            render: (row) => <Badge value={outcomeLabel(row.key) || row.loan?.status || row.document?.status || row.withdrawal?.status || 'Pending'} />,
          },
          {
            key: 'actions',
            header: 'Decision',
            render: (row) => outcomes[row.key] ? (
              <Badge value={outcomeLabel(row.key)} />
            ) : (
              <div className="admin-approval-actions">
                {row.loan && (
                  <label className="admin-approval-rate">
                    APR %
                    <input
                      aria-label={`Approved annual interest rate for ${row.loan.purpose}`}
                      max={maximumInterestRate}
                      min={minimumInterestRate}
                      onChange={(event) => setInterestRates((current) => ({ ...current, [row.key]: event.target.value }))}
                      step="0.01"
                      type="number"
                      value={interestRates[row.key] ?? row.loan.interestRate ?? ''}
                    />
                  </label>
                )}
                <Button
                  disabled={Boolean(busyKey) || (row.loan && (
                    !Number.isFinite(interestRateFor(row, interestRates))
                    || interestRateFor(row, interestRates) < minimumInterestRate
                    || interestRateFor(row, interestRates) > maximumInterestRate
                  ))}
                  onClick={() => review(row, 'approve')}
                  variant="primary"
                >
                  {busyKey === row.key ? 'Saving…' : 'Approve'}
                </Button>
                <Button
                  disabled={Boolean(busyKey)}
                  onClick={() => review(row, 'reject')}
                  variant="default"
                >
                  Reject
                </Button>
              </div>
            ),
          },
        ]}
        rows={rows}
      />
    </div>
  )
}

function interestRateFor(row, rates) {
  const value = Number(rates[row.key] ?? row.loan?.interestRate)
  return Number.isFinite(value) ? value : Number.NaN
}

export default AdminApprovalQueue
