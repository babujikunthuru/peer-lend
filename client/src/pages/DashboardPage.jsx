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
const statusLabels = {
  ACTIVE: 'క్రియాశీలం',
  APPROVED: 'ఆమోదించబడింది',
  COMPLETED: 'పూర్తయింది',
  FAILED: 'విఫలమైంది',
  FUNDED: 'నిధులు అందించబడ్డాయి',
  OVERDUE: 'గడువు దాటింది',
  PENDING: 'పెండింగ్‌లో ఉంది',
  REJECTED: 'తిరస్కరించబడింది',
  unknown: 'తెలియదు',
}
const transactionTypeLabels = {
  FUNDING: 'నిధుల పంపిణీ',
  DISBURSEMENT: 'రుణ పంపిణీ',
  REPAYMENT: 'తిరిగి చెల్లింపు',
  REPAYMENT_RECEIVED: 'అందిన తిరిగి చెల్లింపు',
  INTEREST: 'వడ్డీ',
  DEPOSIT: 'డిపాజిట్',
  WITHDRAWAL: 'విత్‌డ్రాయల్',
  REFUND: 'రీఫండ్',
  PLATFORM_FEE: 'ప్లాట్‌ఫారమ్ ఫీజు',
}
const statusLabel = (value) => statusLabels[value] || value

const transactionColumns = [
  { key: 'date', header: 'తేదీ', render: (transaction) => new Date(transaction.createdAt).toLocaleDateString('te-IN') },
  {
    key: 'description',
    header: 'వివరణ',
    render: (transaction) => `${transactionTypeLabels[transaction.type] || 'ఇతర లావాదేవీ'} · ${transaction.loan?.purpose || 'ఖాతా కార్యకలాపం'}`,
  },
  { key: 'amount', header: 'మొత్తం', render: (transaction) => formatMoney(transaction.amount) },
  { key: 'status', header: 'స్థితి', render: (transaction) => <Badge value={transaction.status} /> },
]

const investmentColumns = [
  {
    key: 'loan',
    header: 'రుణం',
    render: (investment) => (
      <Link to={`/lender/investments/${investment._id}`}>
        {investment.loan?.purpose || 'రుణ పెట్టుబడి'}
      </Link>
    ),
  },
  {
    key: 'status',
    header: 'స్థితి',
    render: (investment) => <Badge value={investment.status} />,
  },
  {
    key: 'term',
    header: 'కాలవ్యవధి',
    render: (investment) => `${investment.loan?.duration || 0} నెలలు`,
  },
  {
    key: 'amountInvested',
    header: 'పెట్టుబడి',
    render: (investment) => formatMoney(investment.amountInvested),
  },
  {
    key: 'principalRepaid',
    header: 'తిరిగి చెల్లించిన అసలు',
    render: (investment) => formatMoney(investment.principalRepaid),
  },
  {
    key: 'interestEarned',
    header: 'ఆర్జించిన వడ్డీ',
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
      setError(getApiErrorMessage(overviewResult.reason, 'మీ పెట్టుబడి రికార్డులను లోడ్ చేయలేకపోయాం.'))
    }
    if (requestsResult.status === 'fulfilled') {
      setRequests(requestsResult.value.data.data.requests)
      setRequestCount(requestsResult.value.data.data.pagination.total)
      setRequestError('')
    } else {
      setRequestError(getApiErrorMessage(requestsResult.reason, 'రుణగ్రహీత అభ్యర్థనలను లోడ్ చేయలేకపోయాం.'))
    }
    if (approvedLoansResult.status === 'fulfilled') {
      setApprovedLoans(approvedLoansResult.value.data.data.loans)
      setApprovedLoanCount(approvedLoansResult.value.data.data.pagination.total)
      setApprovedLoanError('')
    } else {
      setApprovedLoanError(getApiErrorMessage(approvedLoansResult.reason, 'నిర్వాహకుడు ఆమోదించిన రుణాలను లోడ్ చేయలేకపోయాం.'))
    }
    if (transactionResult.status === 'fulfilled') {
      setTransactions(transactionResult.value.data.data.transactions || [])
      setTransactionError('')
    } else {
      setTransactionError(getApiErrorMessage(transactionResult.reason, 'ఇటీవలి లావాదేవీలను లోడ్ చేయలేకపోయాం.'))
    }
    if (repaymentResult.status === 'fulfilled') {
      setRepaymentsDue(repaymentResult.value.data.data.upcoming || [])
      setRepaymentError('')
    } else {
      setRepaymentError(getApiErrorMessage(repaymentResult.reason, 'తిరిగి చెల్లింపు తేదీలను లోడ్ చేయలేకపోయాం.'))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(loadOverview).catch((requestError) => {
      if (active) setError(getApiErrorMessage(requestError, 'మీ రుణదాత డ్యాష్‌బోర్డ్‌ను లోడ్ చేయలేకపోయాం.'))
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
    navigate('/login', { replace: true, state: { notice: 'మీరు లాగ్ అవుట్ అయ్యారు.' } })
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
          <div className="dashboard-user-copy"><strong>{user.name}</strong><span>రుణదాత {user.lenderId || ''}</span></div>
          <button className="button dashboard-logout" type="button" onClick={signOut}>లాగ్ అవుట్</button>
        </div>
      </header>
      <section className="lender-live-main">
        <div className="lender-live-heading">
          <div><p className="section-eyebrow">రుణదాత కార్యస్థలం</p><h1>మిమ్మల్ని చూడటం సంతోషంగా ఉంది, {user.name.split(' ')[0]}.</h1><p>మీ ఖాతా రికార్డుల ఆధారంగా నవీకరించిన పెట్టుబడులు, తిరిగి చెల్లింపుల వివరాలు.</p></div>
          <Link className="button button-primary" to="/marketplace">మార్కెట్‌ప్లేస్‌ను అన్వేషించండి →</Link>
        </div>
        {error && <AuthMessage>{error}</AuthMessage>}
        {loading ? <div className="lender-live-skeleton" role="status">మీ పెట్టుబడుల వివరాలు లోడ్ అవుతున్నాయి…</div> : stats && (
          <>
            <LenderHero user={user} portfolioValue={portfolioValue} />
            <div className="role-dashboard-stat-grid">
              <StatCard label="మొత్తం పెట్టుబడి" value={formatMoney(stats.totalInvested)} />
              <StatCard label="ఆర్జించిన రాబడి" value={formatMoney(stats.totalInterestEarned)} />
              <StatCard
                label="క్రియాశీల రుణాలు"
                value={stats.activeInvestments}
                footer={repaymentError ? 'తిరిగి చెల్లింపు తేదీలు అందుబాటులో లేవు' : `${repaymentsDue.length} చెల్లింపులు గడువు సమీపంలో ఉన్నాయి`}
              />
              <StatCard
                label="వాలెట్ నిల్వ"
                value={formatMoney(stats.availableBalance)}
                footer={<Link to="/lender/wallet">+ డబ్బు జమ చేయండి</Link>}
              />
            </div>
            {repaymentError && <AuthMessage>{repaymentError}</AuthMessage>}
            <div className="role-dashboard-two-col role-dashboard-earnings">
              <Card as="section" className="role-dashboard-panel">
                <div className="ui-chart-heading">
                  <h2>కాలక్రమంలో ఆదాయం</h2>
                  <p>మీ రుణదాత ఖాతాలో నమోదైన వడ్డీ లావాదేవీలు.</p>
                </div>
                <LineChart data={monthlySeries} valueFormatter={formatMoney} ariaLabel="గత 12 నెలల నెలవారీ వడ్డీ ఆదాయం" />
                {!monthlyEarnings.length && <p className="ui-chart-caption">ఇంకా వడ్డీ లావాదేవీలు నమోదు కాలేదు.</p>}
              </Card>
              <Card as="section" className="role-dashboard-panel">
                <div className="ui-chart-heading">
                  <h2>రిస్క్ గ్రేడ్‌ ఆధారంగా పెట్టుబడులు</h2>
                  <p>మీరు భద్రపరచిన రుణ రికార్డులలోని A–D గ్రేడ్ పెట్టుబడులు.</p>
                </div>
                <DonutChart
                  ariaLabel="రిస్క్ గ్రేడ్‌ ఆధారంగా రుణదాత పెట్టుబడులు"
                  data={riskGradeData}
                  totalLabel="గ్రేడ్ చేసినవి"
                  valueFormatter={(value, total) => total ? `${Math.round(value / total * 100)}%` : '0%'}
                />
                {!gradedLoanCount && <p className="ui-chart-caption">పెట్టుబడులు నమోదు చేసిన తర్వాత రిస్క్ గ్రేడ్‌లు కనిపిస్తాయి.</p>}
              </Card>
            </div>
            <Card as="section" className="role-dashboard-panel role-dashboard-marketplace">
              <div className="role-dashboard-section-heading">
                <div>
                  <h2>రుణ మార్కెట్‌ప్లేస్</h2>
                  <p>నిధులు అందించడానికి {approvedLoanCount} నిర్వాహకుడు ఆమోదించిన రుణాలు అందుబాటులో ఉన్నాయి.</p>
                </div>
                <Link to="/marketplace">మార్కెట్‌ప్లేస్ చూడండి →</Link>
              </div>
              <div className="ui-chip-group" role="group" aria-label="గ్రేడ్ ఆధారంగా అందుబాటులో ఉన్న రుణాలను వడపోసండి">
                {[
                  { label: 'అన్నీ', value: '' },
                  { label: 'గ్రేడ్ A', value: 'A' },
                  { label: 'గ్రేడ్ B', value: 'B' },
                  { label: 'గ్రేడ్ C', value: 'C' },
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
                  <Button onClick={loadOverview}>రుణాలను మళ్లీ లోడ్ చేయండి</Button>
                </div>
              ) : marketplaceLoans.length ? (
                <div className="role-dashboard-loan-grid">
                  {marketplaceLoans.map((loan) => (
                    <LoanCard key={`${marketplaceGrade || 'all'}-${loan._id}`} loan={loan} onFund={setFundingLoan} />
                  ))}
                </div>
              ) : (
                <div className="role-dashboard-empty">
                  <p>{approvedLoans.length ? 'ఈ రిస్క్ గ్రేడ్‌కు సరిపడే రుణాలు లేవు.' : 'నిధులు అందించడానికి నిర్వాహకుడు ఆమోదించిన రుణాలు సిద్ధంగా లేవు.'}</p>
                </div>
              )}
            </Card>
            <Card as="section" className="role-dashboard-panel">
              <div className="role-dashboard-section-heading">
                <h2>ఇటీవలి లావాదేవీలు</h2>
                <Link to="/transactions">అన్నీ చూడండి →</Link>
              </div>
              {transactionError ? <AuthMessage>{transactionError}</AuthMessage> : (
                <DataTable
                  ariaLabel="ఇటీవలి రుణదాత లావాదేవీలు"
                  columns={transactionColumns}
                  rows={transactions}
                  emptyMessage="ఇంకా రుణదాత లావాదేవీలు నమోదు కాలేదు."
                />
              )}
            </Card>
            <section className="lender-live-card lender-request-inbox">
              <div className="lender-card-heading">
                <div>
                  <p className="lender-request-eyebrow">చర్య అవసరం</p>
                  <h2>సమీక్షించాల్సిన రుణగ్రహీత అభ్యర్థనలు <span>{requestCount}</span></h2>
                  <p>అభ్యర్థన వివరాలను తనిఖీ చేయండి. ఏదైనా స్పష్టత అవసరమైతే రుణగ్రహీతను సంప్రదించండి.</p>
                </div>
                <Link className="button button-primary" to="/lender/requests">అభ్యర్థనల పెట్టె తెరవండి →</Link>
              </div>
              {requestError ? (
                <div className="lender-live-empty">
                  <p>{requestError}</p>
                  <button className="button button-outline" type="button" onClick={loadOverview}>అభ్యర్థనలను మళ్లీ లోడ్ చేయండి</button>
                </div>
              ) : requests.length ? (
                <div className="lender-request-preview-list">
                  {requests.map((request) => (
                    <Link className="lender-request-preview" key={request._id} to={`/lender/requests/${request._id}`}>
                      <span>
                        <strong>{request.purpose}</strong>
                        <small>{request.applicationNumber} · {request.borrower?.name || 'రుణగ్రహీత'} · KYC {statusLabel(request.borrower?.kycStatus || 'unknown')}</small>
                      </span>
                      <b>{formatMoney(request.amount)} <span aria-hidden="true">→</span></b>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="lender-live-empty">
                  <p>సమీక్ష కోసం రుణగ్రహీత అభ్యర్థనలు ఏవీ లేవు. కొత్త అభ్యర్థనలు ఇక్కడ, మీ నోటిఫికేషన్‌లలో కనిపిస్తాయి.</p>
                </div>
              )}
              <p className="lender-request-boundary">రుణదాత సమీక్షలో సవరణలు కోరవచ్చు; తుది రుణ ఆమోదం PeerLend నిర్వాహకుడి బాధ్యత.</p>
            </section>
            <section className="lender-live-card">
              <div className="lender-card-heading"><h2>నా పెట్టుబడులు</h2><Link to="/lender/investments">అన్నీ చూడండి →</Link></div>
              {investments.length ? (
                <DataTable
                  ariaLabel="ఇటీవలి రుణదాత పెట్టుబడులు"
                  columns={investmentColumns}
                  rows={investments}
                />
              ) : (
                <div className="lender-live-empty"><h3>మీ పెట్టుబడుల ప్రయాణం ఇక్కడ మొదలవుతుంది.</h3><p>మీరు ఇంకా ఏ రుణానికీ నిధులు అందించలేదు. మార్కెట్‌ప్లేస్‌లో ఆమోదించిన అభ్యర్థనలను చూడండి.</p><Link to="/marketplace">ఆమోదించిన అభ్యర్థనలను చూడండి →</Link></div>
              )}
            </section>
          </>
        )}
        {!loading && !stats && !error && (
          <div className="lender-live-empty">
            <h2>పెట్టుబడుల సారాంశం అందుబాటులో లేదు</h2>
            <p>ఖాతా రికార్డుల ఆధారంగా మీ రుణదాత సారాంశాన్ని లెక్కించలేకపోయాం.</p>
            <button type="button" className="button button-outline" onClick={loadOverview}>మళ్లీ ప్రయత్నించండి</button>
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
