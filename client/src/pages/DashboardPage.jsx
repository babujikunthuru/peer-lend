import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import { Badge, Button, Card, DataTable, StatCard } from '../components/DashboardPrimitives.jsx'
import { DonutChart, LineChart } from '../components/DashboardCharts.jsx'
import LenderHero from '../components/LenderHero.jsx'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import FundingModal from '../components/FundingModal.jsx'
import LoanCard from '../components/LoanCard.jsx'
import LenderNavigation from '../components/LenderNavigation.jsx'
import BorrowerDashboardPage from './BorrowerDashboardPage.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import formatINR from '../utils/formatCurrency.js'
import createMonthlySeries from '../utils/monthlyChartData.js'
import './LenderDashboard.css'

const formatMoney = formatINR

const transactionColumns = [
  { key: 'date', header: 'Date', render: (transaction) => new Date(transaction.createdAt).toLocaleDateString() },
  {
    key: 'description',
    header: 'Description',
    render: (transaction) => `${transaction.type.replaceAll('_', ' ').toLowerCase()} · ${transaction.loan?.purpose || 'Account activity'}`,
  },
  { key: 'amount', header: 'Amount', render: (transaction) => formatMoney(transaction.amount) },
  { key: 'status', header: 'Status', render: (transaction) => <Badge value={transaction.status} /> },
]

const investmentColumns = [
  {
    key: 'loan',
    header: 'Loan',
    render: (investment) => (
      <Link to={`/lender/investments/${investment._id}`}>
        {investment.loan?.purpose || 'Loan investment'}
      </Link>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    render: (investment) => <Badge value={investment.status} />,
  },
  {
    key: 'term',
    header: 'Term',
    render: (investment) => `${investment.loan?.duration || 0} months`,
  },
  {
    key: 'amountInvested',
    header: 'Invested',
    render: (investment) => formatMoney(investment.amountInvested),
  },
  {
    key: 'principalRepaid',
    header: 'Principal repaid',
    render: (investment) => formatMoney(investment.principalRepaid),
  },
  {
    key: 'interestEarned',
    header: 'Interest earned',
    render: (investment) => formatMoney(investment.interestEarned),
  },
]

function DashboardPage() {
  const { user } = useAuth()
  const location = useLocation()
  if (user.role?.toUpperCase() === 'ADMIN') return <Navigate to="/admin" replace />
  if (user.role?.toUpperCase() === 'BOTH' && location.pathname.startsWith('/lender')) {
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
  const [approvedLoans, setApprovedLoans] = useState([])
  const [approvedLoanCount, setApprovedLoanCount] = useState(0)
  const [transactions, setTransactions] = useState([])
  const [repaymentsDue, setRepaymentsDue] = useState([])
  const [transactionError, setTransactionError] = useState('')
  const [repaymentError, setRepaymentError] = useState('')
  const [fundingLoan, setFundingLoan] = useState(null)
  const [marketplaceGrade, setMarketplaceGrade] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [requestError, setRequestError] = useState('')
  const [approvedLoanError, setApprovedLoanError] = useState('')

  const loadOverview = useCallback(async () => {
    const [overviewResult, requestsResult, approvedLoansResult, transactionResult, repaymentResult] = await Promise.allSettled([
      lenderApi.getOverview(),
      lenderApi.getRequests({ page: 1, limit: 3 }),
      lenderApi.getMarketplace({ page: 1, limit: 6 }),
      lenderApi.getTransactions({ page: 1, limit: 5 }),
      lenderApi.getRepayments(),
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
    if (approvedLoansResult.status === 'fulfilled') {
      setApprovedLoans(approvedLoansResult.value.data.data.loans)
      setApprovedLoanCount(approvedLoansResult.value.data.data.pagination.total)
      setApprovedLoanError('')
    } else {
      setApprovedLoanError(getApiErrorMessage(approvedLoansResult.reason, 'Could not load administrator-approved loans.'))
    }
    if (transactionResult.status === 'fulfilled') {
      setTransactions(transactionResult.value.data.data.transactions || [])
      setTransactionError('')
    } else {
      setTransactionError(getApiErrorMessage(transactionResult.reason, 'Could not load recent transactions.'))
    }
    if (repaymentResult.status === 'fulfilled') {
      setRepaymentsDue(repaymentResult.value.data.data.upcoming || [])
      setRepaymentError('')
    } else {
      setRepaymentError(getApiErrorMessage(repaymentResult.reason, 'Could not load repayment dates.'))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(loadOverview).catch((requestError) => {
      if (active) setError(getApiErrorMessage(requestError, 'Could not load your lender dashboard.'))
    })
    return () => { active = false }
  }, [loadOverview])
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
  const monthlyEarnings = overview?.monthlyEarnings || []
  const monthlySeries = createMonthlySeries(monthlyEarnings, 12)
  const riskGradeDistribution = overview?.riskGradeDistribution || {}
  const riskGradeData = ['A', 'B', 'C', 'D'].map((grade) => ({
    label: grade,
    value: Number(riskGradeDistribution[grade]) || 0,
  }))
  const gradedLoanCount = riskGradeData.reduce((total, item) => total + item.value, 0)
  const portfolioValue = (Number(stats?.totalInvested) || 0) + (Number(stats?.totalInterestEarned) || 0)
  const marketplaceLoans = marketplaceGrade
    ? approvedLoans.filter((loan) => loan.riskGrade?.toUpperCase() === marketplaceGrade)
    : approvedLoans
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  function applyFundedLoan(updatedLoan) {
    setApprovedLoans((currentLoans) => {
      if (!['APPROVED', 'FUNDING'].includes(updatedLoan.status) || Number(updatedLoan.remainingAmount) <= 0) {
        return currentLoans.filter((loan) => loan._id !== updatedLoan._id)
      }
      return currentLoans.map((loan) => (
        loan._id === updatedLoan._id ? { ...loan, ...updatedLoan } : loan
      ))
    })
    loadOverview()
  }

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
            <LenderHero user={user} portfolioValue={portfolioValue} />
            <div className="role-dashboard-stat-grid">
              <StatCard label="Total invested" value={formatMoney(stats.totalInvested)} />
              <StatCard label="Returns earned" value={formatMoney(stats.totalInterestEarned)} />
              <StatCard
                label="Active loans"
                value={stats.activeInvestments}
                footer={repaymentError ? 'Repayment dates unavailable' : `${repaymentsDue.length} repayments due`}
              />
              <StatCard
                label="Wallet balance"
                value={formatMoney(stats.availableBalance)}
                footer={<Link to="/lender/wallet">+ Add money</Link>}
              />
            </div>
            {repaymentError && <AuthMessage>{repaymentError}</AuthMessage>}
            <div className="role-dashboard-two-col role-dashboard-earnings">
              <Card as="section" className="role-dashboard-panel">
                <div className="ui-chart-heading">
                  <h2>Earnings over time</h2>
                  <p>Interest transactions recorded in your lender account.</p>
                </div>
                <LineChart data={monthlySeries} valueFormatter={formatMoney} ariaLabel="Monthly interest earnings for the last 12 months" />
                {!monthlyEarnings.length && <p className="ui-chart-caption">No interest transactions have been recorded yet.</p>}
              </Card>
              <Card as="section" className="role-dashboard-panel">
                <div className="ui-chart-heading">
                  <h2>Portfolio by risk grade</h2>
                  <p>A–D graded investments from your saved loan records.</p>
                </div>
                <DonutChart
                  ariaLabel="Lender investment portfolio by risk grade"
                  data={riskGradeData}
                  totalLabel="graded"
                  valueFormatter={(value, total) => total ? `${Math.round(value / total * 100)}%` : '0%'}
                />
                {!gradedLoanCount && <p className="ui-chart-caption">Risk grades appear after investments are recorded.</p>}
              </Card>
            </div>
            <Card as="section" className="role-dashboard-panel role-dashboard-marketplace">
              <div className="role-dashboard-section-heading">
                <div>
                  <h2>Loan marketplace</h2>
                  <p>{approvedLoanCount} administrator-approved loans available to fund.</p>
                </div>
                <Link to="/marketplace">View marketplace →</Link>
              </div>
              <div className="ui-chip-group" role="group" aria-label="Filter available loans by grade">
                {[
                  { label: 'All', value: '' },
                  { label: 'Grade A', value: 'A' },
                  { label: 'Grade B', value: 'B' },
                  { label: 'Grade C', value: 'C' },
                ].map(({ label, value }) => (
                  <Button
                    active={marketplaceGrade === value}
                    aria-pressed={marketplaceGrade === value}
                    key={label}
                    onClick={() => setMarketplaceGrade(value)}
                    variant="chip"
                  >
                    {label}
                  </Button>
                ))}
              </div>
              {approvedLoanError ? (
                <div className="role-dashboard-empty">
                  <p>{approvedLoanError}</p>
                  <Button onClick={loadOverview}>Retry loading loans</Button>
                </div>
              ) : marketplaceLoans.length ? (
                <div className="role-dashboard-loan-grid">
                  {marketplaceLoans.map((loan) => (
                    <LoanCard key={`${marketplaceGrade || 'all'}-${loan._id}`} loan={loan} onFund={setFundingLoan} />
                  ))}
                </div>
              ) : (
                <div className="role-dashboard-empty">
                  <p>{approvedLoans.length ? 'No loans match this risk grade.' : 'No administrator-approved loans are ready to fund.'}</p>
                </div>
              )}
            </Card>
            <Card as="section" className="role-dashboard-panel">
              <div className="role-dashboard-section-heading">
                <h2>Recent transactions</h2>
                <Link to="/transactions">View all →</Link>
              </div>
              {transactionError ? <AuthMessage>{transactionError}</AuthMessage> : (
                <DataTable
                  ariaLabel="Recent lender transactions"
                  columns={transactionColumns}
                  rows={transactions}
                  emptyMessage="No lender transactions have been recorded yet."
                />
              )}
            </Card>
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
            <section className="lender-live-card">
              <div className="lender-card-heading"><h2>My investments</h2><Link to="/lender/investments">View all →</Link></div>
              {investments.length ? (
                <DataTable
                  ariaLabel="Recent lender investments"
                  columns={investmentColumns}
                  rows={investments}
                />
              ) : (
                <div className="lender-live-empty"><h3>Your portfolio starts here.</h3><p>You haven’t funded a loan yet. Review approved requests in the marketplace.</p><Link to="/marketplace">Browse approved requests →</Link></div>
              )}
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
      {fundingLoan && (
        <FundingModal
          loan={fundingLoan}
          onClose={() => setFundingLoan(null)}
          onFunded={applyFundedLoan}
        />
      )}
    </main>
  )
}

export default DashboardPage
