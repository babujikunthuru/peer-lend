import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import LenderNavigation from '../components/LenderNavigation.jsx'
import BorrowerDashboardPage from './BorrowerDashboardPage.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import './LenderDashboard.css'

const currency = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' })
const formatMoney = (value) => currency.format(Number(value) || 0)

function DashboardPage() {
  const { user } = useAuth()
  const location = useLocation()
  if (user.role?.toUpperCase() === 'ADMIN') return <Navigate to="/admin" replace />
  if (user.role?.toUpperCase() === 'BOTH' && location.pathname === '/lender/dashboard') {
    return <LenderDashboardPage />
  }
  if (['BORROWER', 'BOTH'].includes(user.role?.toUpperCase())) {
    return <BorrowerDashboardPage />
  }
  return <LenderDashboardPage />
}

function LenderDashboardPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [overview, setOverview] = useState(null)
  const [requests, setRequests] = useState([])
  const [requestCount, setRequestCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [requestError, setRequestError] = useState('')

  const loadOverview = useCallback(async () => {
    const [overviewResult, requestsResult] = await Promise.allSettled([
      lenderApi.getOverview(),
      lenderApi.getRequests({ page: 1, limit: 3 }),
    ])
    if (overviewResult.status === 'fulfilled') {
      setOverview(overviewResult.value.data.data)
      setError('')
    } else {
      setError(getApiErrorMessage(overviewResult.reason, 'Could not load your investment records.'))
    }
    if (requestsResult.status === 'fulfilled') {
      setRequests(requestsResult.value.data.data.requests)
      setRequestCount(requestsResult.value.data.data.pagination.total)
      setRequestError('')
    } else {
      setRequestError(getApiErrorMessage(requestsResult.reason, 'Could not load borrower requests.'))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    Promise.allSettled([
      lenderApi.getOverview(),
      lenderApi.getRequests({ page: 1, limit: 3 }),
    ])
      .then(([overviewResult, requestsResult]) => {
        if (!active) return
        if (overviewResult.status === 'fulfilled') {
          setOverview(overviewResult.value.data.data)
          setError('')
        } else {
          setError(getApiErrorMessage(overviewResult.reason, 'Could not load your investment records.'))
        }
        if (requestsResult.status === 'fulfilled') {
          setRequests(requestsResult.value.data.data.requests)
          setRequestCount(requestsResult.value.data.data.pagination.total)
          setRequestError('')
        } else {
          setRequestError(getApiErrorMessage(requestsResult.reason, 'Could not load borrower requests.'))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])
  usePeerLendSocket({
    loanUpdated: loadOverview,
    loanApproved: loadOverview,
    loanFunded: loadOverview,
    repaymentMade: loadOverview,
    paymentReceived: loadOverview,
    notificationCreated: loadOverview,
    walletUpdated: loadOverview,
  })

  function signOut() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'You have been signed out.' } })
  }

  const stats = overview?.stats
  const investments = overview?.investments || []
  const portfolio = overview?.portfolio || {}
  const monthlyEarnings = overview?.monthlyEarnings || []
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  return (
    <main className="dashboard-page lender-live-page">
      <header className="dashboard-nav lender-dashboard-nav">
        <Logo home />
        <LenderNavigation />
        <div className="dashboard-user">
          <span className="dashboard-profile-avatar">{initials}</span>
          <div className="dashboard-user-copy"><strong>{user.name}</strong><span>Lender {user.lenderId || ''}</span></div>
          <button className="button dashboard-logout" type="button" onClick={signOut}>Log out</button>
        </div>
      </header>
      <section className="lender-live-main">
        <div className="lender-live-heading">
          <div><p className="section-eyebrow">Lender workspace</p><h1>Good to see you, {user.name.split(' ')[0]}.</h1><p>Your portfolio and repayments, updated from your account records.</p></div>
          <Link className="button button-primary" to="/marketplace">Explore marketplace →</Link>
        </div>
        {error && <AuthMessage>{error}</AuthMessage>}
        {loading ? <div className="lender-live-skeleton" role="status">Loading your portfolio…</div> : stats && (
          <>
            <div className="lender-live-stat-grid">
              <article><span>Total invested</span><strong>{formatMoney(stats.totalInvested)}</strong></article>
              <article><span>Active investments</span><strong>{stats.activeInvestments}</strong></article>
              <article><span>Principal repaid</span><strong>{formatMoney(stats.principalRepaid)}</strong></article>
              <article><span>Pending principal</span><strong>{formatMoney(stats.pendingPrincipal)}</strong></article>
              <article><span>Interest earned</span><strong>{formatMoney(stats.totalInterestEarned)}</strong></article>
              <article><span>Expected returns</span><strong>{formatMoney(stats.expectedReturns)}</strong></article>
              <article><span>Overdue amount</span><strong>{formatMoney(stats.overdueAmount)}</strong></article>
              <article><span>Available balance</span><strong>{formatMoney(stats.availableBalance)}</strong></article>
            </div>
            <section className="lender-live-card lender-request-inbox">
              <div className="lender-card-heading">
                <div>
                  <p className="lender-request-eyebrow">Action needed</p>
                  <h2>Borrower requests to review <span>{requestCount}</span></h2>
                  <p>Check the request details and contact the borrower if anything needs clarification.</p>
                </div>
                <Link className="button button-primary" to="/lender/requests">Open request inbox →</Link>
              </div>
              {requestError ? (
                <div className="lender-live-empty">
                  <p>{requestError}</p>
                  <button className="button button-outline" type="button" onClick={loadOverview}>Retry loading requests</button>
                </div>
              ) : requests.length ? (
                <div className="lender-request-preview-list">
                  {requests.map((request) => (
                    <Link className="lender-request-preview" key={request._id} to={`/lender/requests/${request._id}`}>
                      <span>
                        <strong>{request.purpose}</strong>
                        <small>{request.applicationNumber} · {request.borrower?.name || 'Borrower'} · KYC {request.borrower?.kycStatus || 'unknown'}</small>
                      </span>
                      <b>{formatMoney(request.amount)} <span aria-hidden="true">→</span></b>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="lender-live-empty">
                  <p>No borrower requests are waiting for review. New requests will appear here and in your notifications.</p>
                </div>
              )}
              <p className="lender-request-boundary">Lender review can request corrections; final loan approval remains with the PeerLend administrator.</p>
            </section>
            <div className="lender-live-grid">
              <section className="lender-live-card">
                <div className="lender-card-heading"><h2>My investments</h2><Link to="/lender/investments">View all →</Link></div>
                {investments.length ? (
                  <div className="lender-investment-list">
                    {investments.map((investment) => (
                      <Link className="lender-investment-row" key={investment._id} to={`/lender/investments/${investment._id}`}>
                        <div><strong>{investment.loan?.purpose || 'Loan investment'}</strong><span>{investment.status} · {investment.loan?.duration || 0} months</span></div>
                        <div className="lender-investment-amounts"><span>Invested {formatMoney(investment.amountInvested)}</span><span>Principal repaid {formatMoney(investment.principalRepaid)}</span><strong>Interest earned {formatMoney(investment.interestEarned)}</strong></div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="lender-live-empty"><h3>Your portfolio starts here.</h3><p>You haven’t funded a loan yet. Review approved requests in the marketplace.</p><Link to="/marketplace">Browse approved requests →</Link></div>
                )}
              </section>
              <section className="lender-live-card">
                <h2>Portfolio by loan status</h2>
                {Object.keys(portfolio).length ? (
                  <div className="lender-status-chart">
                    {Object.entries(portfolio).map(([status, count]) => (
                      <div key={status}><span>{status}</span><div><i style={{ width: `${Math.min(100, (count / Math.max(...Object.values(portfolio))) * 100)}%` }} /></div><strong>{count}</strong></div>
                    ))}
                  </div>
                ) : <div className="lender-live-empty"><p>No investments to chart yet.</p><Link to="/marketplace">Review approved loans →</Link></div>}
              </section>
            </div>
            <section className="lender-live-card lender-earnings-card">
              <div className="lender-card-heading"><div><h2>Monthly interest earned</h2><p>Recorded repayment transactions in your account.</p></div><Link to="/lender/repayments">Repayment history →</Link></div>
              {monthlyEarnings.length ? (
                <div className="lender-earnings-chart" role="img" aria-label="Monthly interest earned">
                  {monthlyEarnings.slice(-12).map((month) => {
                    const peak = Math.max(...monthlyEarnings.map((item) => Number(item.amount) || 0), 0.01)
                    return <div key={`${month._id.year}-${month._id.month}`}>
                      <strong>{formatMoney(month.amount)}</strong>
                      <span style={{ height: `${Math.max(8, (Number(month.amount) / peak) * 112)}px` }} />
                      <small>{month._id.month}/{String(month._id.year).slice(-2)}</small>
                    </div>
                  })}
                </div>
              ) : <div className="lender-live-empty"><p>No interest transactions have been recorded yet.</p><Link to="/marketplace">Fund an approved request →</Link></div>}
            </section>
          </>
        )}
        {!loading && !stats && !error && (
          <div className="lender-live-empty">
            <h2>Portfolio summary unavailable</h2>
            <p>Your lender summary could not be calculated from the account records.</p>
            <button type="button" className="button button-outline" onClick={loadOverview}>Try again</button>
          </div>
        )}
      </section>
      <AppBottomNav />
    </main>
  )
}

export default DashboardPage
