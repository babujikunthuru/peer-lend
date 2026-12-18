import { Link } from 'react-router-dom'
import { Badge, Button, Card, ProgressBar } from './DashboardPrimitives.jsx'
import formatINR from '../utils/formatCurrency.js'

function LoanCard({ loan, onFund }) {
  const fundedAmount = Number(loan.fundedAmount) || 0
  const amount = Number(loan.amount) || 0
  const remainingAmount = Number(loan.remainingAmount) || 0
  const progress = amount > 0
    ? Math.min(100, Math.max(0, Math.round((fundedAmount / amount) * 100)))
    : 0
  const borrowerInitials = loan.borrower?.initials || 'P.B.'
  const statusValue = String(loan.status || 'Unknown').trim()
  const statusClass = statusValue.toUpperCase().toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const statusLabels = {
    UNKNOWN: 'తెలియదు',
    DRAFT: 'డ్రాఫ్ట్',
    SUBMITTED: 'సమర్పించబడింది',
    UNDER_REVIEW: 'పరిశీలనలో ఉంది',
    APPROVED: 'ఆమోదించబడింది',
    FUNDING: 'నిధుల సమీకరణలో ఉంది',
    FUNDED: 'పూర్తిగా నిధులు సమకూరాయి',
    PENDING: 'పెండింగ్‌లో ఉంది',
    MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
    ACTIVE: 'క్రియాశీలం',
    COMPLETED: 'పూర్తయింది',
    REPAID: 'తిరిగి చెల్లించబడింది',
    REJECTED: 'తిరస్కరించబడింది',
    DEFAULTED: 'డిఫాల్ట్ అయింది',
  }
  const statusLabel = statusLabels[statusValue.toUpperCase()] || 'ఇతర స్థితి'

  return (
    <Card as="article" className="market-loan-card ui-loan-card">
      <div className="ui-loan-card-top">
        <div className="market-borrower">
          <span className="borrower-avatar" aria-hidden="true">
            {borrowerInitials}
          </span>
          <span>
            <small>రుణగ్రహీత</small>
            <strong>{borrowerInitials}</strong>
            <small>{loan.borrower?.kycVerified ? 'KYC ధృవీకరించబడింది' : 'KYC ధృవీకరణ పెండింగ్‌లో ఉంది'}</small>
          </span>
        </div>
        <div className="ui-loan-badges">
          {loan.riskGrade === 'UNRATED' || !loan.riskGrade
            ? <span className="ui-badge ui-badge--grade ui-badge--unrated">గ్రేడ్ నిర్ణయించలేదు</span>
            : <Badge kind="grade" value={loan.riskGrade} />}
          <span className={`ui-badge ui-badge--status ui-badge--${statusClass}`}>{statusLabel}</span>
        </div>
      </div>

      <p className="market-purpose-label">రుణం తీసుకునే ఉద్దేశం</p>
      <h2 className="ui-loan-title">{loan.purpose}</h2>
      <p className="ui-loan-description">{loan.description}</p>
      {loan.borrower?.incomeRange && (
        <p className="ui-loan-income">ధృవీకరించిన ఆదాయ పరిధి: {loan.borrower.incomeRange}</p>
      )}

      <dl className="ui-loan-terms">
        <div><dt>మొత్తం</dt><dd>{formatINR(amount)}</dd></div>
        <div><dt>వార్షిక వడ్డీ %</dt><dd>{Number(loan.interestRate || 0).toFixed(2)}%</dd></div>
        <div><dt>కాలవ్యవధి</dt><dd>{loan.duration} {loan.duration === 1 ? 'నెల' : 'నెలలు'}</dd></div>
      </dl>

      <div className="ui-loan-funding">
        <div className="ui-loan-funding-heading">
          <strong>{progress}% నిధులు సమకూరాయి</strong>
          <span>మిగిలింది {formatINR(remainingAmount)}</span>
        </div>
        <ProgressBar value={progress} label={`${loan.purpose} నిధుల సమీకరణ పురోగతి`} />
      </div>

      <div className="ui-loan-meta">
        <span>సమకూరినవి {formatINR(fundedAmount)}</span>
        <span>EMI {formatINR(loan.emiAmount || 0)}</span>
        <span>{loan.daysLeft === null || loan.daysLeft === undefined ? 'నిధుల గడువు నిర్ణయించలేదు' : `ఇంకా ${loan.daysLeft} రోజులు`}</span>
      </div>

      <div className="ui-loan-actions">
        <Button as={Link} to={`/marketplace/${loan._id}`} variant="default">
          వివరాలు చూడండి
        </Button>
        <Button
          variant="primary"
          onClick={() => onFund(loan)}
          disabled={remainingAmount <= 0}
          aria-label={`${loan.purpose} రుణంలో పెట్టుబడి పెట్టండి`}
        >
          పెట్టుబడి
        </Button>
      </div>
    </Card>
  )
}

export default LoanCard
