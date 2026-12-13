import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import AuthMessage from './AuthMessage.jsx'

const currencyFormatter = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})

function FundingModal({ loan, onClose, onFunded }) {
  const [amount, setAmount] = useState(String(loan.remainingAmount))
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)
  const [walletBalance, setWalletBalance] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [walletLoading, setWalletLoading] = useState(true)

  useEffect(() => {
    let active = true
    lenderApi.getWallet()
      .then(({ data }) => {
        if (!active) return
        const balance = Number(data.data.availableBalance) || 0
        setWalletBalance(balance)
        setAmount(String(Math.min(Number(loan.remainingAmount), balance)))
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(requestError, 'Your available wallet balance could not be loaded.'))
        }
      })
      .finally(() => {
        if (active) setWalletLoading(false)
      })
    return () => { active = false }
  }, [loan.remainingAmount])

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, submitting])

  function reviewFunding(event) {
    event.preventDefault()
    setError('')

    const fundingAmount = Number(amount)
    const remainingAmount = Number(loan.remainingAmount)

    if (!Number.isFinite(fundingAmount) || fundingAmount < 1) {
      setError('The minimum test-mode investment is $1.00.')
      return
    }
    if (Math.abs(fundingAmount * 100 - Math.round(fundingAmount * 100)) > 1e-7) {
      setError('Enter an amount with no more than two decimal places.')
      return
    }
    if (fundingAmount > remainingAmount) {
      setError(`The amount can’t be more than the remaining ${currencyFormatter.format(remainingAmount)}.`)
      return
    }
    if (walletBalance === null || fundingAmount > walletBalance) {
      setError('Your available test-wallet balance is too low. Add funds before funding this loan.')
      return
    }

    setConfirming(true)
  }

  async function confirmFunding() {
    const fundingAmount = Number(amount)
    setError('')
    setSubmitting(true)
    try {
      const { data } = await lenderApi.fundLoan(loan._id, fundingAmount)
      setResult(data)
      onFunded(data.data.loan)
    } catch (requestError) {
      const fieldError = requestError.response?.data?.errors?.amount
      setError(fieldError || getApiErrorMessage(
        requestError,
        'We couldn’t complete the simulated funding. Please try again.',
      ))
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div
      className="funding-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose()
      }}
    >
      <section
        className="funding-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="funding-title"
        aria-describedby="funding-description"
      >
        <button
          className="funding-modal-close"
          type="button"
          aria-label="Close funding dialog"
          onClick={onClose}
          disabled={submitting}
        >
          ×
        </button>
        {result ? (
          <div className="funding-complete">
            <div className="funding-transfer-animation" role="img" aria-label="A simulated contribution moves from lender to borrower">
              <div className="funding-transfer-person">
                <span className="funding-transfer-avatar funding-transfer-lender" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="8" r="3" />
                    <path d="M5.5 20v-1.5a6.5 6.5 0 0113 0V20z" />
                  </svg>
                </span>
                <span>Lender</span>
              </div>
              <div className="funding-transfer-track" aria-hidden="true">
                <span className="funding-transfer-line" />
                <span className="funding-transfer-coin">$</span>
              </div>
              <div className="funding-transfer-person">
                <span className="funding-transfer-avatar funding-transfer-borrower" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M3.5 11 12 4l8.5 7" />
                    <path d="M5.5 9.5V20h13V9.5M9.5 20v-6h5v6" />
                  </svg>
                </span>
                <span>Borrower</span>
              </div>
            </div>
            <span className="funding-complete-icon" aria-hidden="true">✓</span>
            <p className="section-eyebrow">Demo transaction complete</p>
            <h2 id="funding-title">You showed up.</h2>
            <p id="funding-description">
              Your simulated contribution of {currencyFormatter.format(result.data.transaction.amount)}
              {' '}has been recorded for <strong>{loan.purpose}</strong>.
            </p>
            <p className="funding-demo-warning">No real money moved. This is a simulated funding transaction.</p>
            <button className="button button-primary funding-confirm-button" type="button" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="funding-modal-icon" aria-hidden="true">↗</div>
            <p className="section-eyebrow">Community funding · Demo</p>
            <h2 id="funding-title">Back someone’s next step.</h2>
            <p className="funding-modal-intro" id="funding-description">
              Choose a simulated contribution for <strong>{loan.purpose}</strong>.
              The remaining request is {currencyFormatter.format(Number(loan.remainingAmount))}.
            </p>
            <AuthMessage>{error}</AuthMessage>
            <form onSubmit={reviewFunding}>
              <label className="funding-amount-label" htmlFor="funding-amount">Your contribution</label>
              <div className="funding-amount-input">
                <span aria-hidden="true">$</span>
                <input
                  id="funding-amount"
                  type="number"
                  min="1"
                  max={loan.remainingAmount}
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => { setAmount(event.target.value); setConfirming(false) }}
                  aria-describedby="funding-remaining"
                  required
                  autoFocus
                />
              </div>
              <span className="funding-remaining" id="funding-remaining">
                {walletLoading
                  ? 'Loading available test-wallet balance…'
                  : `Available ${currencyFormatter.format(walletBalance || 0)} · ${currencyFormatter.format(Number(loan.remainingAmount))} remaining`}
              </span>
              <span className="funding-remaining">Minimum investment: $1.00</span>
              <p className="funding-forecast">
                Estimated interest: <strong>{currencyFormatter.format(
                  Number(loan.expectedInterest || 0) * (Number(amount) / Math.max(Number(loan.amount), 1)),
                )}</strong>
                <span> · based on the approved rate and repayment schedule</span>
              </p>
              {walletBalance === 0 && !walletLoading && (
                <Link className="funding-wallet-link" to="/lender/wallet" onClick={onClose}>
                  Add test funds in Wallet →
                </Link>
              )}
              <div className="funding-demo-note">
                <span aria-hidden="true">ⓘ</span>
                <p>Test mode: this records a wallet debit and investment. No real payment method is used.</p>
              </div>
              {confirming && (
                <div className="funding-confirmation" role="status">
                  <strong>Confirm your test-mode investment</strong>
                  <span>{currencyFormatter.format(Number(amount))} principal · approximately {currencyFormatter.format(
                    Number(loan.expectedInterest || 0) * (Number(amount) / Math.max(Number(loan.amount), 1)),
                  )} expected interest</span>
                  <button type="button" className="button button-outline" onClick={() => setConfirming(false)} disabled={submitting}>
                    Edit amount
                  </button>
                </div>
              )}
              <div className="funding-modal-actions">
                <button
                  className="button button-outline"
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                >
                  Cancel
                </button>
                {!confirming ? (
                  <button className="button button-primary" type="submit" disabled={submitting || walletLoading || walletBalance === null}>
                    Review funding
                  </button>
                ) : (
                  <button className="button button-primary" type="button" onClick={confirmFunding} disabled={submitting || walletLoading || walletBalance === null}>
                    {submitting ? 'Recording test funding…' : 'Confirm investment'}
                  </button>
                )}
              </div>
            </form>
          </>
        )}
      </section>
    </div>,
    document.body,
  )
}

export default FundingModal
