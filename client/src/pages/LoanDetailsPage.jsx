import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AuthMessage from '../components/AuthMessage.jsx'
import FundingModal from '../components/FundingModal.jsx'
import MarketplaceLayout from '../components/MarketplaceLayout.jsx'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import './Marketplace.css'

const currencyFormatter = new Intl.NumberFormat('te-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

function formatDate(date) {
  if (!date) return 'తేదీ నిర్ణయించలేదు'
  return new Intl.DateTimeFormat('te-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(date))
}

function displayStatus(status) {
  const labels = {
    APPROVED: 'ఆమోదించబడింది',
    FUNDING: 'నిధుల సమీకరణలో ఉంది',
    FUNDED: 'పూర్తిగా నిధులు సమకూరాయి',
    PENDING: 'పెండింగ్‌లో ఉంది',
    DRAFT: 'డ్రాఫ్ట్',
    SUBMITTED: 'సమర్పించబడింది',
    UNDER_REVIEW: 'పరిశీలనలో ఉంది',
    MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
    ACTIVE: 'క్రియాశీలం',
    COMPLETED: 'పూర్తయింది',
    REPAID: 'తిరిగి చెల్లించబడింది',
    REJECTED: 'తిరస్కరించబడింది',
    DEFAULTED: 'డిఫాల్ట్ అయింది',
  }
  return labels[status] || (status ? 'ఇతర స్థితి' : '')
}

function displayFrequency(frequency) {
  const labels = { monthly: 'నెలవారీ', weekly: 'వారానికొకసారి', biweekly: 'ప్రతి రెండు వారాలకు' }
  return labels[frequency] || (frequency ? 'తెలియదు' : '')
}

function displayRiskGrade(grade) {
  return !grade || grade === 'UNRATED' ? 'గ్రేడ్ నిర్ణయించలేదు' : grade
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
            'ఈ రుణ అభ్యర్థనను లోడ్ చేయలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.',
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
        <Link className="loan-back-link" to="/marketplace">← మార్కెట్‌ప్లేస్‌కు తిరిగి వెళ్ళండి</Link>
        {loading ? (
          <div className="marketplace-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>రుణ వివరాలను లోడ్ చేస్తున్నాం…</p>
          </div>
        ) : error ? (
          <div className="marketplace-empty">
            <AuthMessage>{error}</AuthMessage>
            <h2>ఈ అభ్యర్థన అందుబాటులో లేదు.</h2>
            <p>దీని స్థితి మారి ఉండవచ్చు లేదా ఇది ఇకపై మార్కెట్‌ప్లేస్‌లో అందుబాటులో లేకపోవచ్చు.</p>
            <Link className="button button-outline" to="/marketplace">మార్కెట్‌ప్లేస్‌కు తిరిగి వెళ్ళండి</Link>
          </div>
        ) : loan ? (
          <>
            <div className="details-title-row">
              <div>
                <p className="section-eyebrow">మార్కెట్‌ప్లేస్ అభ్యర్థన</p>
                <h1>{loan.purpose}</h1>
                <p>రుణగ్రహీత పేరు మొదటి అక్షరాలు: {details.borrowerProfile?.initials || loan.borrower?.initials || 'P.B.'}</p>
              </div>
              <span className={`loan-status status-${loan.status.toLowerCase()}`}>{displayStatus(loan.status)}</span>
            </div>
            <div className="loan-details-grid">
              <article className="loan-details-main">
                <p className="details-label">ఈ అభ్యర్థన గురించి</p>
                <p className="loan-details-description">{loan.description}</p>
                <div className="borrower-review-summary">
                  <strong>రుణగ్రహీత ప్రొఫైల్</strong>
                  <span>{details.borrowerProfile?.kycVerified ? 'KYC ధృవీకరించబడింది' : 'KYC ధృవీకరణ పెండింగ్‌లో ఉంది'}</span>
                  <span>రిస్క్ గ్రేడ్: {displayRiskGrade(details.borrowerProfile?.riskGrade || loan.riskGrade)}</span>
                  <span>ధృవీకరించిన ఆదాయ పరిధి: {details.borrowerProfile?.incomeRange || 'అందుబాటులో లేదు'}</span>
                  <span>గతంలో పూర్తయిన రుణాలు: {details.borrowerProfile?.repaymentHistory?.completed || 0}</span>
                  <span>గతంలో గడువు దాటిన రుణాలు: {details.borrowerProfile?.repaymentHistory?.overdue || 0}</span>
                  <span>గత డిఫాల్ట్‌లు: {details.borrowerProfile?.repaymentHistory?.defaulted || 0}</span>
                </div>
                <div className="details-funding">
                  <div className="details-funding-heading">
                    <span>నిధుల సమీకరణ పురోగతి</span>
                    <strong>{progress}%</strong>
                  </div>
                  <div
                    className="market-progress-track details-progress-track"
                    role="progressbar"
                    aria-label="రుణ నిధుల సమీకరణ పురోగతి"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={progress}
                  >
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <div className="details-amount-grid">
                    <div><span>అభ్యర్థించిన మొత్తం</span><strong>{currencyFormatter.format(amount)}</strong></div>
                    <div><span>సమకూరిన మొత్తం</span><strong>{currencyFormatter.format(fundedAmount)}</strong></div>
                    <div><span>మిగిలిన మొత్తం</span><strong>{currencyFormatter.format(Number(loan.remainingAmount) || 0)}</strong></div>
                  </div>
                </div>
              </article>
              <aside className="loan-details-sidebar">
                <p className="details-label">అభ్యర్థన వివరాలు</p>
                <dl className="details-list">
                  <div><dt>రుణగ్రహీత పేరు మొదటి అక్షరాలు</dt><dd>{loan.borrower?.initials || 'P.B.'}</dd></div>
                  <div><dt>కాలవ్యవధి</dt><dd>{loan.duration} {loan.duration === 1 ? 'నెల' : 'నెలలు'}</dd></div>
                  <div><dt>ఆమోదించిన APR</dt><dd>{Number(loan.interestRate || 0).toFixed(2)}%</dd></div>
                  <div><dt>రిస్క్ గ్రేడ్</dt><dd>{displayRiskGrade(loan.riskGrade)}</dd></div>
                  <div><dt>తిరిగి చెల్లింపు తరచుదనం</dt><dd>{displayFrequency(loan.repaymentFrequency.toLowerCase())}</dd></div>
                  <div><dt>స్థితి</dt><dd>{displayStatus(loan.status)}</dd></div>
                  <div><dt>సమర్పించిన తేదీ</dt><dd>{formatDate(loan.createdAt)}</dd></div>
                  <div><dt>చెల్లించాల్సిన తేదీ</dt><dd>{formatDate(loan.dueDate)}</dd></div>
                </dl>
                <button
                  className="button button-primary details-fund-button"
                  type="button"
                  onClick={() => setFundingOpen(true)}
                  disabled={Number(loan.remainingAmount) <= 0 || !['APPROVED', 'FUNDING'].includes(loan.status)}
                >
                  రుణానికి నిధులు ఇవ్వండి
                </button>
                <p className="details-funding-note">పరీక్షా విధానం. అంచనా వడ్డీ ఆమోదించిన APR ఆధారంగా లెక్కించబడింది.</p>
              </aside>
            </div>
            <section className="loan-details-main lender-loan-detail-extra">
              <h2>అంచనా రాబడి</h2>
              <div className="lender-return-calculator">
                <label htmlFor="expected-investment-amount">మీరు పెట్టాలనుకుంటున్న పెట్టుబడి</label>
                <input
                  id="expected-investment-amount"
                  type="number"
                  min="1"
                  max={Number(loan.remainingAmount) || 0}
                  step="0.01"
                  value={calculatorAmount}
                  onChange={(event) => setCalculatorAmount(event.target.value)}
                  placeholder="మొత్తాన్ని నమోదు చేయండి"
                />
                {!calculatorAmount
                  ? <p>అసలు మొత్తం, వడ్డీ రాబడిని అంచనా వేయడానికి మొత్తాన్ని నమోదు చేయండి.</p>
                  : !calculatorValid
                  ? <p role="alert">కనీసం ₹1.00, మిగిలిన {currencyFormatter.format(remainingAmount)} కంటే ఎక్కువ కాని మొత్తాన్ని నమోదు చేయండి.</p>
                  : <p>
                    అంచనా వడ్డీ: <strong>{currencyFormatter.format(estimatedInterest)}</strong>
                    {' '}· అసలు మొత్తం మరియు అంచనా వడ్డీ కలిపి:{' '}
                    <strong>{currencyFormatter.format(calculatorValue + estimatedInterest)}</strong>
                  </p>}
                <small>ఈ అంచనా ఆమోదించిన EMI షెడ్యూల్ ఆధారంగా ఉంటుంది; వాస్తవంగా వచ్చే మొత్తం షెడ్యూల్ ప్రకారం జరిగే తిరిగి చెల్లింపులపై ఆధారపడి ఉంటుంది.</small>
              </div>
              <h2>అంచనా EMI షెడ్యూల్</h2>
              {details.emiPreview?.length ? <div className="lender-workflow-table-wrap">
                <table className="lender-workflow-table">
                  <thead><tr><th>వాయిదా</th><th>చెల్లింపు తేదీ</th><th>అసలు మొత్తం</th><th>వడ్డీ</th><th>మొత్తం EMI</th></tr></thead>
                  <tbody>{details.emiPreview.map((item) => <tr key={item.installmentNumber}>
                    <td>{item.installmentNumber}</td><td>{formatDate(item.dueDate)}</td>
                    <td>{currencyFormatter.format(item.principalAmount)}</td><td>{currencyFormatter.format(item.interestAmount)}</td><td>{currencyFormatter.format(item.amount)}</td>
                  </tr>)}</tbody>
                </table>
              </div> : <p>వడ్డీ రేటు నిర్ణయించే వరకు EMI అంచనాలు అందుబాటులో ఉండవు.</p>}
              <p className="lender-private-documents-note">రుణగ్రహీత KYC, సహాయక పత్రాలు గోప్యమైనవి; రుణదాతలకు అందుబాటులో ఉండవు.</p>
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
            <h2>ఈ అభ్యర్థన అందుబాటులో లేదు.</h2>
            <Link className="button button-outline" to="/marketplace">మార్కెట్‌ప్లేస్‌కు తిరిగి వెళ్ళండి</Link>
          </div>
        )}
      </section>
    </MarketplaceLayout>
  )
}

export default LoanDetailsPage
