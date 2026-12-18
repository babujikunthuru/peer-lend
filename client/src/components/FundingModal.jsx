import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import AuthMessage from './AuthMessage.jsx'
import translateApiMessage from '../utils/translateApiMessage.js'

const currencyFormatter = new Intl.NumberFormat('te-IN', {
  style: 'currency',
  currency: 'INR',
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
          setError(getApiErrorMessage(requestError, 'మీ వాలెట్‌లో అందుబాటులో ఉన్న బ్యాలెన్స్‌ను లోడ్ చేయలేకపోయాం.'))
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
      setError('పరీక్షా విధానంలో కనీస పెట్టుబడి ₹1.00.')
      return
    }
    if (Math.abs(fundingAmount * 100 - Math.round(fundingAmount * 100)) > 1e-7) {
      setError('రెండు దశాంశ స్థానాలకు మించని మొత్తాన్ని నమోదు చేయండి.')
      return
    }
    if (fundingAmount > remainingAmount) {
      setError(`మిగిలిన ${currencyFormatter.format(remainingAmount)} కంటే ఎక్కువ మొత్తాన్ని నమోదు చేయలేరు.`)
      return
    }
    if (walletBalance === null || fundingAmount > walletBalance) {
      setError('మీ పరీక్షా వాలెట్‌లో అందుబాటులో ఉన్న బ్యాలెన్స్ సరిపోదు. ఈ రుణానికి నిధులు ఇవ్వడానికి ముందు వాలెట్‌లో డబ్బు జోడించండి.')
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
      setError((fieldError && translateApiMessage(fieldError)) || getApiErrorMessage(
        requestError,
        'అనుకరణ నిధుల సమీకరణను పూర్తి చేయలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.',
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
          aria-label="నిధుల సమీకరణ డైలాగ్‌ను మూసివేయండి"
          onClick={onClose}
          disabled={submitting}
        >
          ×
        </button>
        {result ? (
          <div className="funding-complete">
            <div className="funding-transfer-animation" role="img" aria-label="అనుకరణ తోడ్పాటు రుణదాత నుంచి రుణగ్రహీతకు చేరుతుంది">
              <div className="funding-transfer-person">
                <span className="funding-transfer-avatar funding-transfer-lender" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="8" r="3" />
                    <path d="M5.5 20v-1.5a6.5 6.5 0 0113 0V20z" />
                  </svg>
                </span>
                <span>రుణదాత</span>
              </div>
              <div className="funding-transfer-track" aria-hidden="true">
                <span className="funding-transfer-line" />
                <span className="funding-transfer-coin">₹</span>
              </div>
              <div className="funding-transfer-person">
                <span className="funding-transfer-avatar funding-transfer-borrower" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M3.5 11 12 4l8.5 7" />
                    <path d="M5.5 9.5V20h13V9.5M9.5 20v-6h5v6" />
                  </svg>
                </span>
                <span>రుణగ్రహీత</span>
              </div>
            </div>
            <span className="funding-complete-icon" aria-hidden="true">✓</span>
            <p className="section-eyebrow">డెమో లావాదేవీ పూర్తయింది</p>
            <h2 id="funding-title">మీ తోడ్పాటు అందింది.</h2>
            <p id="funding-description">
              {currencyFormatter.format(result.data.transaction.amount)} అనుకరణ తోడ్పాటు
              {' '}<strong>{loan.purpose}</strong> కోసం నమోదైంది.
            </p>
            <p className="funding-demo-warning">నిజమైన డబ్బు బదిలీ కాలేదు. ఇది అనుకరణ నిధుల లావాదేవీ.</p>
            <button className="button button-primary funding-confirm-button" type="button" onClick={onClose}>
              పూర్తయింది
            </button>
          </div>
        ) : (
          <>
            <div className="funding-modal-icon" aria-hidden="true">↗</div>
            <p className="section-eyebrow">సముదాయ నిధుల సమీకరణ · డెమో</p>
            <h2 id="funding-title">మరొకరి తదుపరి అడుగుకు తోడ్పడండి.</h2>
            <p className="funding-modal-intro" id="funding-description">
              <strong>{loan.purpose}</strong> కోసం అనుకరణ తోడ్పాటు మొత్తాన్ని ఎంచుకోండి.
              {' '}ఇంకా కావాల్సిన మొత్తం {currencyFormatter.format(Number(loan.remainingAmount))}.
            </p>
            <AuthMessage>{error}</AuthMessage>
            <form onSubmit={reviewFunding}>
              <label className="funding-amount-label" htmlFor="funding-amount">మీ తోడ్పాటు</label>
              <div className="funding-amount-input">
                <span aria-hidden="true">₹</span>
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
                  ? 'అందుబాటులో ఉన్న పరీక్షా వాలెట్ బ్యాలెన్స్‌ను లోడ్ చేస్తున్నాం…'
                  : `అందుబాటులో ఉంది ${currencyFormatter.format(walletBalance || 0)} · ఇంకా ${currencyFormatter.format(Number(loan.remainingAmount))} కావాలి`}
              </span>
              <span className="funding-remaining">కనీస పెట్టుబడి: ₹1.00</span>
              <p className="funding-forecast">
                అంచనా వడ్డీ: <strong>{currencyFormatter.format(
                  Number(loan.expectedInterest || 0) * (Number(amount) / Math.max(Number(loan.amount), 1)),
                )}</strong>
                <span> · ఆమోదించిన రేటు, తిరిగి చెల్లింపు షెడ్యూల్ ఆధారంగా</span>
              </p>
              {walletBalance === 0 && !walletLoading && (
                <Link className="funding-wallet-link" to="/lender/wallet" onClick={onClose}>
                  వాలెట్‌లో పరీక్షా నిధులు జోడించండి →
                </Link>
              )}
              <div className="funding-demo-note">
                <span aria-hidden="true">ⓘ</span>
                <p>పరీక్షా విధానం: ఇది వాలెట్ డెబిట్‌, పెట్టుబడిని మాత్రమే నమోదు చేస్తుంది. నిజమైన చెల్లింపు పద్ధతి ఉపయోగించబడదు.</p>
              </div>
              {confirming && (
                <div className="funding-confirmation" role="status">
                  <strong>మీ పరీక్షా పెట్టుబడిని నిర్ధారించండి</strong>
                  <span>{currencyFormatter.format(Number(amount))} అసలు మొత్తం · అంచనా వడ్డీ {currencyFormatter.format(
                    Number(loan.expectedInterest || 0) * (Number(amount) / Math.max(Number(loan.amount), 1)),
                  )}</span>
                  <button type="button" className="button button-outline" onClick={() => setConfirming(false)} disabled={submitting}>
                    మొత్తాన్ని సవరించండి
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
                  రద్దు చేయండి
                </button>
                {!confirming ? (
                  <button className="button button-primary" type="submit" disabled={submitting || walletLoading || walletBalance === null}>
                    నిధుల వివరాలను పరిశీలించండి
                  </button>
                ) : (
                  <button className="button button-primary" type="button" onClick={confirmFunding} disabled={submitting || walletLoading || walletBalance === null}>
                    {submitting ? 'పరీక్షా నిధులను నమోదు చేస్తున్నాం…' : 'పెట్టుబడిని నిర్ధారించండి'}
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
