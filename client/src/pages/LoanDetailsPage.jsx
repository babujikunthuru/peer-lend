import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AuthMessage from '../components/AuthMessage.jsx'
import FundingModal from '../components/FundingModal.jsx'
import MarketplaceLayout from '../components/MarketplaceLayout.jsx'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import './Marketplace.css'

const currencyFormatter = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})

function formatDate(date) {
  if (!date) return 'Not scheduled'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(date))
}

function LoanDetailsPage() {
  const { loanId } = useParams()
  const [details, setDetails] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fundingOpen, setFundingOpen] = useState(false)
  const [calculatorAmount, setCalculatorAmount] = useState('')

  const applyLoanUpdate = useCallback((updatedLoan) => {
    if (updatedLoan?._id === loanId) {
      setDetails((current) => ({ ...current, loan: { ...current?.loan, ...updatedLoan } }))
    }
  }, [loanId])

  useEffect(() => {
    let active = true

    lenderApi.getLoanDetails(loanId)
      .then(({ data }) => {
        if (active) setDetails(data.data)
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(
            requestError,
            'We couldn’t load this loan request. Please try again.',
          ))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [loanId])

  usePeerLendSocket({
    loanUpdated: ({ loan: updatedLoan }) => {
      if (updatedLoan?._id) applyLoanUpdate(updatedLoan)
    },
    loanFunded: ({ loan: updatedLoan }) => {
      if (updatedLoan?._id) applyLoanUpdate(updatedLoan)
    },
  })

  const loan = details?.loan
  const fundedAmount = Number(loan?.fundedAmount) || 0
  const amount = Number(loan?.amount) || 0
  const remainingAmount = Number(loan?.remainingAmount) || 0
  const calculatorValue = Number(calculatorAmount) || 0
  const calculatorValid = !calculatorAmount || (calculatorValue >= 1 && calculatorValue <= remainingAmount)
  const estimatedInterest = calculatorValid
    ? Number(details?.expectedInterest || 0) * (calculatorValue / Math.max(amount, 1))
    : 0
  const progress = amount > 0 ? Math.min(100, Math.round((fundedAmount / amount) * 100)) : 0

  return (
    <MarketplaceLayout>
      <section className="marketplace-shell loan-details-shell">
        <Link className="loan-back-link" to="/marketplace">← Back to marketplace</Link>
        {loading ? (
          <div className="marketplace-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>Loading loan details…</p>
          </div>
        ) : error ? (
          <div className="marketplace-empty">
            <AuthMessage>{error}</AuthMessage>
            <h2>This request isn’t available.</h2>
            <p>It may have changed status or is no longer available in the marketplace.</p>
            <Link className="button button-outline" to="/marketplace">Return to Marketplace</Link>
          </div>
        ) : loan ? (
          <>
            <div className="details-title-row">
              <div>
                <p className="section-eyebrow">Marketplace request</p>
                <h1>{loan.purpose}</h1>
                <p>Borrower initials: {details.borrowerProfile?.initials || loan.borrower?.initials || 'P.B.'}</p>
              </div>
              <span className={`loan-status status-${loan.status.toLowerCase()}`}>{loan.status.toLowerCase()}</span>
            </div>
            <div className="loan-details-grid">
              <article className="loan-details-main">
                <p className="details-label">About this request</p>
                <p className="loan-details-description">{loan.description}</p>
                <div className="borrower-review-summary">
                  <strong>Borrower profile</strong>
                  <span>{details.borrowerProfile?.kycVerified ? 'KYC verified' : 'KYC verification pending'}</span>
                  <span>Risk grade: {details.borrowerProfile?.riskGrade || loan.riskGrade || 'UNRATED'}</span>
                  <span>Verified income range: {details.borrowerProfile?.incomeRange || 'Unavailable'}</span>
                  <span>Prior completed loans: {details.borrowerProfile?.repaymentHistory?.completed || 0}</span>
                  <span>Prior overdue loans: {details.borrowerProfile?.repaymentHistory?.overdue || 0}</span>
                  <span>Prior defaults: {details.borrowerProfile?.repaymentHistory?.defaulted || 0}</span>
                </div>
                <div className="details-funding">
                  <div className="details-funding-heading">
                    <span>Funding progress</span>
                    <strong>{progress}%</strong>
                  </div>
                  <div
                    className="market-progress-track details-progress-track"
                    role="progressbar"
                    aria-label="Loan funding progress"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={progress}
                  >
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <div className="details-amount-grid">
                    <div><span>Requested</span><strong>{currencyFormatter.format(amount)}</strong></div>
                    <div><span>Funded</span><strong>{currencyFormatter.format(fundedAmount)}</strong></div>
                    <div><span>Remaining</span><strong>{currencyFormatter.format(Number(loan.remainingAmount) || 0)}</strong></div>
                  </div>
                </div>
              </article>
              <aside className="loan-details-sidebar">
                <p className="details-label">Request details</p>
                <dl className="details-list">
                  <div><dt>Borrower initials</dt><dd>{loan.borrower?.initials || 'P.B.'}</dd></div>
                  <div><dt>Duration</dt><dd>{loan.duration} {loan.duration === 1 ? 'month' : 'months'}</dd></div>
                  <div><dt>Approved APR</dt><dd>{Number(loan.interestRate || 0).toFixed(2)}%</dd></div>
                  <div><dt>Risk grade</dt><dd>{loan.riskGrade || 'UNRATED'}</dd></div>
                  <div><dt>Repayment frequency</dt><dd>{loan.repaymentFrequency.toLowerCase().replace('biweekly', 'every two weeks')}</dd></div>
                  <div><dt>Status</dt><dd>{loan.status.toLowerCase()}</dd></div>
                  <div><dt>Submitted</dt><dd>{formatDate(loan.createdAt)}</dd></div>
                  <div><dt>Due date</dt><dd>{formatDate(loan.dueDate)}</dd></div>
                </dl>
                <button
                  className="button button-primary details-fund-button"
                  type="button"
                  onClick={() => setFundingOpen(true)}
                  disabled={Number(loan.remainingAmount) <= 0 || !['APPROVED', 'FUNDING'].includes(loan.status)}
                >
                  Fund Loan
                </button>
                <p className="details-funding-note">Test mode. The expected-interest estimate is based on the approved APR.</p>
              </aside>
            </div>
            <section className="loan-details-main lender-loan-detail-extra">
              <h2>Expected return estimate</h2>
              <div className="lender-return-calculator">
                <label htmlFor="expected-investment-amount">Your planned investment</label>
                <input
                  id="expected-investment-amount"
                  type="number"
                  min="1"
                  max={Number(loan.remainingAmount) || 0}
                  step="0.01"
                  value={calculatorAmount}
                  onChange={(event) => setCalculatorAmount(event.target.value)}
                  placeholder="Enter an amount"
                />
                {!calculatorAmount
                  ? <p>Enter an amount to estimate your principal and interest return.</p>
                  : !calculatorValid
                  ? <p role="alert">Enter at least $1.00 and no more than the remaining {currencyFormatter.format(remainingAmount)}.</p>
                  : <p>
                    Estimated interest: <strong>{currencyFormatter.format(estimatedInterest)}</strong>
                    {' '}· principal plus estimated interest:{' '}
                    <strong>{currencyFormatter.format(calculatorValue + estimatedInterest)}</strong>
                  </p>}
                <small>Estimate uses the approved EMI schedule; actual proceeds depend on scheduled repayments.</small>
              </div>
              <h2>Estimated EMI schedule</h2>
              {details.emiPreview?.length ? <div className="lender-workflow-table-wrap">
                <table className="lender-workflow-table">
                  <thead><tr><th>Installment</th><th>Due</th><th>Principal</th><th>Interest</th><th>EMI total</th></tr></thead>
                  <tbody>{details.emiPreview.map((item) => <tr key={item.installmentNumber}>
                    <td>{item.installmentNumber}</td><td>{formatDate(item.dueDate)}</td>
                    <td>{currencyFormatter.format(item.principalAmount)}</td><td>{currencyFormatter.format(item.interestAmount)}</td><td>{currencyFormatter.format(item.amount)}</td>
                  </tr>)}</tbody>
                </table>
              </div> : <p>EMI estimates are unavailable until an interest rate is set.</p>}
              <p className="lender-private-documents-note">Borrower KYC and supporting documents are private and are not available to lenders.</p>
            </section>
            {fundingOpen && (
              <FundingModal
                loan={loan}
                onClose={() => setFundingOpen(false)}
                onFunded={applyLoanUpdate}
              />
            )}
          </>
        ) : (
          <div className="marketplace-empty">
            <h2>This request isn’t available.</h2>
            <Link className="button button-outline" to="/marketplace">Return to Marketplace</Link>
          </div>
        )}
      </section>
    </MarketplaceLayout>
  )
}

export default LoanDetailsPage
