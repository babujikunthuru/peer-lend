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

  return (
    <Card as="article" className="market-loan-card ui-loan-card">
      <div className="ui-loan-card-top">
        <div className="market-borrower">
          <span className="borrower-avatar" aria-hidden="true">
            {borrowerInitials}
          </span>
          <span>
            <small>Borrower</small>
            <strong>{borrowerInitials}</strong>
            <small>{loan.borrower?.kycVerified ? 'KYC verified' : 'KYC verification pending'}</small>
          </span>
        </div>
        <div className="ui-loan-badges">
          <Badge kind="grade" value={loan.riskGrade || 'UNRATED'} />
          <Badge value={loan.status || 'Unknown'} />
        </div>
      </div>

      <p className="market-purpose-label">Loan purpose</p>
      <h2 className="ui-loan-title">{loan.purpose}</h2>
      <p className="ui-loan-description">{loan.description}</p>
      {loan.borrower?.incomeRange && (
        <p className="ui-loan-income">Verified income range: {loan.borrower.incomeRange}</p>
      )}

      <dl className="ui-loan-terms">
        <div><dt>Amount</dt><dd>{formatINR(amount)}</dd></div>
        <div><dt>Interest % p.a.</dt><dd>{Number(loan.interestRate || 0).toFixed(2)}%</dd></div>
        <div><dt>Tenure</dt><dd>{loan.duration} {loan.duration === 1 ? 'month' : 'months'}</dd></div>
      </dl>

      <div className="ui-loan-funding">
        <div className="ui-loan-funding-heading">
          <strong>{progress}% funded</strong>
          <span>{formatINR(remainingAmount)} remaining</span>
        </div>
        <ProgressBar value={progress} label={`${loan.purpose} funding progress`} />
      </div>

      <div className="ui-loan-meta">
        <span>Funded {formatINR(fundedAmount)}</span>
        <span>EMI {formatINR(loan.emiAmount || 0)}</span>
        <span>{loan.daysLeft === null || loan.daysLeft === undefined ? 'Funding deadline not set' : `${loan.daysLeft} days left`}</span>
      </div>

      <div className="ui-loan-actions">
        <Button as={Link} to={`/marketplace/${loan._id}`} variant="default">
          View details
        </Button>
        <Button
          variant="primary"
          onClick={() => onFund(loan)}
          disabled={remainingAmount <= 0}
          aria-label={`Invest in loan for ${loan.purpose}`}
        >
          Invest
        </Button>
      </div>
    </Card>
  )
}

export default LoanCard
