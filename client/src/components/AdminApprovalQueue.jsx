import { useState } from 'react'
import { Badge, Button, DataTable } from './DashboardPrimitives.jsx'
import { adminApi, getApiErrorMessage } from '../services/api.js'
import formatINR from '../utils/formatCurrency.js'

const documentTypeLabels = {
  AADHAAR: 'ఆధార్',
  AADHAAR_BACK: 'ఆధార్ వెనుక వైపు',
  AADHAAR_CARD: 'ఆధార్ కార్డు',
  AADHAAR_FRONT: 'ఆధార్ ముందు వైపు',
  ADDRESS_PROOF: 'చిరునామా రుజువు',
  BANK_STATEMENT: 'బ్యాంక్ స్టేట్‌మెంట్',
  CANCELLED_CHEQUE: 'రద్దు చేసిన చెక్కు',
  INCOME_PROOF: 'ఆదాయ రుజువు',
  LOAN_SUPPORT: 'రుణ సహాయక పత్రం',
  PAN: 'PAN',
  PAN_CARD: 'PAN కార్డు',
  SELFIE: 'సెల్ఫీ',
  SIGNATURE: 'సంతకం',
}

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
        kind: 'రుణ అభ్యర్థన',
        subject: `${loan.purpose} · ${loan.borrower?.name || 'రుణగ్రహీత'}`,
        amount: loan.amount,
        date: loan.createdAt,
        loan,
      })),
    ...kycApplications.flatMap((application) => (application.documents || [])
      .filter((document) => !['APPROVED', 'REJECTED'].includes(document.status))
      .map((document) => ({
        key: `document-${document._id}`,
        kind: 'KYC పత్రం',
        subject: `${documentTypeLabels[document.type] || 'KYC పత్రం'} · ${application.borrower?.name || 'రుణగ్రహీత'}`,
        date: document.createdAt || application.submittedAt,
        applicationId: application._id,
        document,
      }))),
    ...withdrawals
      .filter((withdrawal) => withdrawal.status === 'PENDING')
      .map((withdrawal) => ({
        key: `withdrawal-${withdrawal._id}`,
        kind: 'విత్‌డ్రాయల్',
        subject: withdrawal.user?.name || withdrawal.user?.email || 'రుణదాత విత్‌డ్రాయల్',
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
    return outcomes[key] === 'approve' ? 'APPROVED' : outcomes[key] === 'reject' ? 'REJECTED' : ''
  }

  async function review(row, decision) {
    setError('')
    if (busyKey) return

    let reason = ''
    if (decision === 'reject') {
      reason = window.prompt(`${row.kind}ను తిరస్కరించడానికి కారణం:`) || ''
      if (!reason.trim()) return
      if (row.loan && reason.trim().length < 10) {
        setError('రుణ తిరస్కరణ కారణం కనీసం 10 అక్షరాలు ఉండాలి.')
        return
      }
    }

    const interestRate = Number(interestRates[row.key] ?? row.loan?.interestRate)
    if (row.loan && decision === 'approve' && (
      !Number.isFinite(interestRate)
      || interestRate < minimumInterestRate
      || interestRate > maximumInterestRate
    )) {
      setError('ఈ రుణాన్ని ఆమోదించే ముందు వార్షిక APRను ' + `${minimumInterestRate}% నుంచి ${maximumInterestRate}%` + ' మధ్య నమోదు చేయండి.')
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
      setError(getApiErrorMessage(requestError, decision === 'approve'
        ? `ఈ ${row.kind}ను ఆమోదించలేకపోయాం.`
        : `ఈ ${row.kind}ను తిరస్కరించలేకపోయాం.`))
    } finally {
      setBusyKey('')
    }
  }

  return (
    <div className="admin-approval-queue">
      {error && <p className="role-dashboard-error" role="alert">{error}</p>}
      <DataTable
        ariaLabel="నిర్వాహక రుణం, KYC పత్రం, విత్‌డ్రాయల్ ఆమోదాల వరుస"
        emptyMessage="ఆమోదం కోసం రుణాలు, KYC పత్రాలు లేదా విత్‌డ్రాయల్ అభ్యర్థనలు ఏవీ లేవు."
        columns={[
          { key: 'kind', header: 'రకం' },
          { key: 'subject', header: 'అభ్యర్థన' },
          {
            key: 'amount',
            header: 'మొత్తం / తేదీ',
            render: (row) => row.amount != null
              ? formatINR(row.amount)
              : row.date ? new Date(row.date).toLocaleDateString('te-IN') : '—',
          },
          {
            key: 'status',
            header: 'స్థితి',
            render: (row) => <Badge value={outcomeLabel(row.key) || row.loan?.status || row.document?.status || row.withdrawal?.status || 'PENDING'} />,
          },
          {
            key: 'actions',
            header: 'నిర్ణయం',
            render: (row) => outcomes[row.key] ? (
              <Badge value={outcomeLabel(row.key)} />
            ) : (
              <div className="admin-approval-actions">
                {row.loan && (
                  <label className="admin-approval-rate">
                    వార్షిక APR %
                    <input
                      aria-label={`${row.loan.purpose} కోసం ఆమోదించాల్సిన వార్షిక వడ్డీ రేటు`}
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
                  {busyKey === row.key ? 'సేవ్ చేస్తోంది…' : 'ఆమోదించండి'}
                </Button>
                <Button
                  disabled={Boolean(busyKey)}
                  onClick={() => review(row, 'reject')}
                  variant="default"
                >
                  తిరస్కరించండి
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
