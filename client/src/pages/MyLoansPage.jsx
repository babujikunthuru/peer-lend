import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, loanApi } from '../services/api.js'
import './LoanPages.css'

const currencyFormatter = new Intl.NumberFormat('te-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

function formatDate(date) {
  return new Intl.DateTimeFormat('te-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(date))
}

function LoanStatus({ status }) {
  const labels = {
    DRAFT: 'ముసాయిదా',
    SUBMITTED: 'సమర్పించబడింది',
    PENDING: 'పెండింగ్‌లో ఉంది',
    UNDER_REVIEW: 'సమీక్షలో ఉంది',
    APPROVED: 'ఆమోదించబడింది',
    FUNDING: 'నిధులు సమకూరుతున్నాయి',
    FUNDED: 'నిధులు సమకూరాయి',
    ACTIVE: 'క్రియాశీలం',
    OVERDUE: 'గడువు దాటింది',
    COMPLETED: 'పూర్తయింది',
    REPAID: 'చెల్లించబడింది',
    DEFAULTED: 'ఎగవేత',
    MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
    REJECTED: 'తిరస్కరించబడింది',
  }
  return <span className={`loan-status status-${status.toLowerCase()}`}>{labels[status] || 'తెలియని స్థితి'}</span>
}

function MyLoansPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [loans, setLoans] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [liveNotice, setLiveNotice] = useState('')

  function applyLoanEvent({ loan }) {
    if (!loan?._id) return
    setLoans((currentLoans) => {
      const exists = currentLoans.some((currentLoan) => currentLoan._id === loan._id)
      if (!exists) return [loan, ...currentLoans]
      return currentLoans.map((currentLoan) => (
        currentLoan._id === loan._id ? { ...currentLoan, ...loan } : currentLoan
      ))
    })
  }

  usePeerLendSocket({
    loanCreated: applyLoanEvent,
    loanUpdated: applyLoanEvent,
    loanFunded: applyLoanEvent,
    repaymentMade: applyLoanEvent,
    notificationCreated: (event) => {
      if (event?.message) setLiveNotice(event.message)
    },
  })

  useEffect(() => {
    let active = true

    loanApi.getMine()
      .then(({ data }) => {
        if (active) setLoans(data.data.loans)
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(
            requestError,
            'మీ రుణ అభ్యర్థనలను లోడ్ చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
          ))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  function handleLogout() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'మీరు లాగ్ అవుట్ అయ్యారు.' } })
  }

  async function handleRetry() {
    setError('')
    setLoading(true)
    try {
      const { data } = await loanApi.getMine()
      setLoans(data.data.loans)
    } catch (requestError) {
      setError(getApiErrorMessage(
        requestError,
        'మీ రుణ అభ్యర్థనలను లోడ్ చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
      ))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="loan-app-page">
      <header className="dashboard-nav">
        <Logo home />
        <nav className="loan-nav-links" aria-label="ఖాతా నావిగేషన్">
          <Link to="/dashboard">డాష్‌బోర్డ్</Link>
          <Link className="loan-nav-active" to="/my-loans">నా రుణాలు</Link>
          <Link to="/transactions">లావాదేవీలు</Link>
          <NotificationBell />
          <button className="button dashboard-logout" type="button" onClick={handleLogout}>లాగ్ అవుట్</button>
        </nav>
      </header>
      <div className="loan-page-shell">
        <Link className="loan-back-link" to="/dashboard">← డాష్‌బోర్డ్‌కు తిరిగి వెళ్లండి</Link>
        <div className="my-loans-heading">
          <div className="loan-page-heading">
            <p className="section-eyebrow">మీ PeerLend ప్రదేశం</p>
            <h1>నా రుణాలు</h1>
            <p>నమస్కారం {user.name.split(' ')[0]}, మీరు సమర్పించిన అభ్యర్థనలు ఇవి.</p>
          </div>
        </div>

        <AuthMessage>{error}</AuthMessage>
        <AuthMessage type="notice">{liveNotice}</AuthMessage>
        {loading ? (
          <div className="loan-list-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>మీ రుణ అభ్యర్థనలు లోడ్ అవుతున్నాయి…</p>
          </div>
        ) : error ? (
          <div className="loan-empty-state">
            <span className="loan-empty-icon" aria-hidden="true">↻</span>
            <h2>మీ అభ్యర్థనలను లోడ్ చేయలేకపోయాం.</h2>
            <p>మీ అభ్యర్థనల్లో మార్పులు చేయలేదు. మళ్లీ ప్రయత్నించండి.</p>
            <button
              className="button button-outline"
              type="button"
              onClick={handleRetry}
            >
              మళ్లీ ప్రయత్నించండి
            </button>
          </div>
        ) : loans.length === 0 ? (
          <div className="loan-empty-state">
            <span className="loan-empty-icon" aria-hidden="true">＋</span>
            <h2>మీ తదుపరి అడుగు రుణ అభ్యర్థనతో మొదలవుతుంది.</h2>
            <p>మీరు ఇంకా రుణ అభ్యర్థన సమర్పించలేదు. సమర్పించిన తర్వాత అది ఇక్కడ కనిపిస్తుంది.</p>
          </div>
        ) : (
          <div className="loan-list" aria-label="మీ రుణ అభ్యర్థనలు">
            {loans.map((loan) => (
              <article className="loan-list-card" key={loan._id}>
                <div className="loan-list-card-main">
                  <div className="loan-list-title">
                    <div>
                      <p className="section-eyebrow">రుణ అభ్యర్థన</p>
                      <h2>{loan.purpose}</h2>
                    </div>
                    <LoanStatus status={loan.status} />
                  </div>
                  <p className="loan-list-description">{loan.description}</p>
                  <div className="loan-meta">
                    <span>{loan.duration} {loan.duration === 1 ? 'నెల' : 'నెలలు'}</span>
                    <span>{({
                      WEEKLY: 'ప్రతి వారం',
                      BIWEEKLY: 'ప్రతి రెండు వారాలకు',
                      MONTHLY: 'ప్రతి నెల',
                    })[loan.repaymentFrequency.toUpperCase()] || 'పేర్కొనలేదు'}</span>
                    <span>సమర్పించిన తేదీ {formatDate(loan.createdAt)}</span>
                  </div>
                  {loan.address && (
                    <address className="loan-list-address">
                      {[
                        loan.address.houseStreet,
                        loan.address.villageTown,
                        loan.address.mandal,
                        loan.address.postOffice,
                        loan.address.pinCode,
                        loan.address.district,
                        loan.address.state,
                        loan.address.country,
                      ].filter(Boolean).join(', ')}
                    </address>
                  )}
                </div>
                <div className="loan-list-amount">
                  <span>కోరిన మొత్తం</span>
                  <strong>{currencyFormatter.format(loan.amount)}</strong>
                  {['FUNDED', 'ACTIVE', 'COMPLETED'].includes(loan.status) && (
                    <Link className="loan-repayment-link" to={`/loans/${loan._id}/repayments`}>
                      {loan.status === 'COMPLETED' ? 'తిరిగి చెల్లింపు చరిత్ర' : 'చెల్లించండి'}
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <AppBottomNav />
    </main>
  )
}

export default MyLoansPage
