import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import { Logo } from '../components/Brand.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, loanApi, notificationApi } from '../services/api.js'
import { calculateMonthlyPayment, simulateEarlyRepayment } from '../utils/loanCalculations.js'
import './BorrowerDashboard.css'

const currencyFormatter = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const sections = [
  { id: 'overview', icon: '⌂', en: 'Overview', te: 'సారాంశం' },
  { id: 'applications', icon: '▤', en: 'My applications', te: 'నా దరఖాస్తులు' },
  { id: 'offers', icon: '⇄', en: 'Offers & comparison', te: 'ఆఫర్లు & పోలిక' },
  { id: 'account', icon: '◉', en: 'Loan account', te: 'రుణ ఖాతా' },
  { id: 'repayments', icon: '↻', en: 'EMI & repayments', te: 'EMI & చెల్లింపులు' },
  { id: 'calculator', icon: '∑', en: 'EMI calculator', te: 'EMI కాలిక్యులేటర్' },
  { id: 'credit', icon: '♡', en: 'Credit health', te: 'క్రెడిట్ ఆరోగ్యం' },
  { id: 'documents', icon: '▧', en: 'Documents', te: 'పత్రాలు' },
  { id: 'notifications', icon: '♧', en: 'Notifications', te: 'నోటిఫికేషన్లు' },
  { id: 'profile', icon: '◎', en: 'Profile & KYC', te: 'ప్రొఫైల్ & KYC' },
  { id: 'guide', icon: '✳', en: 'Borrowing guide', te: 'రుణ మార్గదర్శి' },
  { id: 'help', icon: '?', en: 'Help & support', te: 'సహాయం & మద్దతు' },
]

const translations = {
  en: {
    dashboard: 'Borrower dashboard',
    welcome: 'A clearer view of your borrowing journey.',
    apply: 'Apply for a loan',
    applications: 'My loan applications',
    account: 'My loan account',
    repayments: 'EMI & repayment management',
    calculator: 'EMI calculator',
    credit: 'Credit health',
    documents: 'Documents & agreements',
    notifications: 'Notifications',
    profile: 'Profile & KYC',
    guide: 'Borrowing guide',
    help: 'Help & support',
    offers: 'Loan offers & comparison',
    language: 'Language',
  },
  te: {
    dashboard: 'రుణగ్రహీత డాష్‌బోర్డ్',
    welcome: 'మీ రుణ ప్రయాణాన్ని స్పష్టంగా తెలుసుకోండి.',
    apply: 'రుణం కోసం దరఖాస్తు చేయండి',
    applications: 'నా రుణ దరఖాస్తులు',
    account: 'నా రుణ ఖాతా',
    repayments: 'EMI & తిరిగి చెల్లింపులు',
    calculator: 'EMI కాలిక్యులేటర్',
    credit: 'క్రెడిట్ ఆరోగ్యం',
    documents: 'పత్రాలు & ఒప్పందాలు',
    notifications: 'నోటిఫికేషన్లు',
    profile: 'ప్రొఫైల్ & KYC',
    guide: 'రుణ మార్గదర్శి',
    help: 'సహాయం & మద్దతు',
    offers: 'రుణ ఆఫర్లు & పోలిక',
    language: 'భాష',
  },
}

function formatCurrency(value) {
  return currencyFormatter.format(Number.isFinite(Number(value)) ? Number(value) : 0)
}

function formatDate(value) {
  if (!value) return 'Not scheduled'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not scheduled' : dateFormatter.format(date)
}

function readableFrequency(value = '') {
  return value.toLowerCase().replace('biweekly', 'every two weeks')
}

function LoanStatus({ status = 'PENDING' }) {
  const normalized = status.toLowerCase()
  return <span className={`loan-status status-${normalized}`}>{normalized}</span>
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="borrower-page-heading">
      <div>
        <p className="section-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  )
}

function EmptyState({ title, children, action }) {
  return (
    <div className="borrower-empty-state">
      <span className="borrower-empty-mark" aria-hidden="true">✳</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  )
}

function BorrowerDashboardPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [language, setLanguage] = useState('en')
  const [activeSection, setActiveSection] = useState('overview')
  const [loans, setLoans] = useState([])
  const [loansLoading, setLoansLoading] = useState(true)
  const [loansError, setLoansError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [notifications, setNotifications] = useState([])
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')
  const [notificationRefresh, setNotificationRefresh] = useState(0)
  const [income, setIncome] = useState('')
  const [monthlyDebts, setMonthlyDebts] = useState('')
  const [calculator, setCalculator] = useState({ principal: '', rate: '', months: '' })
  const [extraPayment, setExtraPayment] = useState('')
  const [guideAnswer, setGuideAnswer] = useState('')
  const t = translations[language]

  function applyLoanUpdate(event) {
    const loan = event?.loan
    if (!loan?._id) return
    setLoans((current) => {
      const exists = current.some((item) => item._id === loan._id)
      return exists
        ? current.map((item) => (item._id === loan._id ? { ...item, ...loan } : item))
        : [loan, ...current]
    })
  }

  usePeerLendSocket({
    loanCreated: applyLoanUpdate,
    loanUpdated: applyLoanUpdate,
    loanFunded: applyLoanUpdate,
    repaymentMade: applyLoanUpdate,
    notificationCreated: (notification) => {
      if (activeSection !== 'notifications' || !notification?._id) return
      setNotifications((current) => (
        current.some((item) => item._id === notification._id)
          ? current
          : [notification, ...current].slice(0, 50)
      ))
    },
    notificationRead: ({ notificationId }) => {
      if (!notificationId) return
      setNotifications((current) => current.map((item) => (
        item._id === notificationId ? { ...item, isRead: true } : item
      )))
    },
  })

  async function loadLoans() {
    setLoansError('')
    setLoansLoading(true)
    try {
      const { data } = await loanApi.getMine()
      setLoans(data.data.loans)
    } catch (requestError) {
      setLoansError(getApiErrorMessage(
        requestError,
        'We couldn’t load your loan records. Please try again.',
      ))
    } finally {
      setLoansLoading(false)
    }
  }

  useEffect(() => {
    let active = true

    loanApi.getMine()
      .then(({ data }) => {
        if (active) setLoans(data.data.loans)
      })
      .catch((requestError) => {
        if (active) {
          setLoansError(getApiErrorMessage(
            requestError,
            'We couldn’t load your loan records. Please try again.',
          ))
        }
      })
      .finally(() => {
        if (active) setLoansLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (activeSection !== 'notifications') return undefined

    let active = true
    notificationApi.getAll()
      .then(({ data }) => {
        if (active) setNotifications(data.data.notifications)
      })
      .catch((requestError) => {
        if (active) {
          setNotificationsError(getApiErrorMessage(
            requestError,
            'Notifications are temporarily unavailable.',
          ))
        }
      })
      .finally(() => {
        if (active) setNotificationsLoading(false)
      })

    return () => {
      active = false
    }
  }, [activeSection, notificationRefresh])

  const filteredLoans = useMemo(() => {
    const query = search.trim().toLowerCase()
    return loans.filter((loan) => {
      const matchesStatus = statusFilter === 'ALL' || loan.status === statusFilter
      const matchesSearch = !query
        || loan.purpose?.toLowerCase().includes(query)
        || loan.description?.toLowerCase().includes(query)
      return matchesStatus && matchesSearch
    })
  }, [loans, search, statusFilter])

  const activeLoans = loans.filter((loan) => ['FUNDED', 'ACTIVE'].includes(loan.status))
  const outstandingPrincipal = activeLoans.reduce(
    (total, loan) => total + Math.max(0, Number(loan.amount) - (Number(loan.paidAmount) || 0)),
    0,
  )
  const completedLoans = loans.filter((loan) => loan.status === 'COMPLETED').length
  const payment = calculateMonthlyPayment(
    Number(calculator.principal),
    Number(calculator.rate),
    Number(calculator.months),
  )
  const earlyRepayment = simulateEarlyRepayment(
    Number(calculator.principal),
    Number(calculator.rate),
    Number(calculator.months),
    Number(extraPayment),
  )
  const monthlyPayment = earlyRepayment?.scheduledPayment ?? payment
  const monthlyIncome = Number(income)
  const obligations = Number(monthlyDebts)
  const affordabilityRatio = monthlyIncome > 0
    && monthlyDebts !== ''
    && Number.isFinite(obligations)
    && obligations >= 0
    && monthlyPayment !== null
    ? ((obligations + monthlyPayment) / monthlyIncome) * 100
    : null

  function handleLogout() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'You have been signed out.' } })
  }

  async function markNotificationRead(notification) {
    if (notification.isRead) return
    setNotificationsError('')
    try {
      const { data } = await notificationApi.markRead(notification._id)
      setNotifications((current) => current.map((item) => (
        item._id === notification._id ? data.data.notification : item
      )))
    } catch (requestError) {
      setNotificationsError(getApiErrorMessage(
        requestError,
        'We couldn’t update this notification. Please try again.',
      ))
    }
  }

  function updateCalculator(event) {
    const { name, value } = event.target
    setCalculator((current) => ({ ...current, [name]: value }))
  }

  const createRequestLink = (
    <Link className="button button-primary" to="/loans/new">
      {t.apply} <span aria-hidden="true">→</span>
    </Link>
  )

  function renderOverview() {
    const statusCounts = loans.reduce((counts, loan) => {
      counts[loan.status] = (counts[loan.status] || 0) + 1
      return counts
    }, {})
    const recentLoans = [...loans]
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
      .slice(0, 3)

    return (
      <>
        <section className="borrower-welcome-card">
          <div className="borrower-welcome-copy">
            <p className="section-eyebrow">{t.dashboard}</p>
            <h1>{user.name.split(' ')[0]}, {language === 'te' ? 'నమస్కారం.' : 'welcome back.'}</h1>
            <p>{t.welcome}</p>
            <div className="borrower-welcome-actions">
              {createRequestLink}
              <button className="button button-outline borrower-button-light" type="button" onClick={() => setActiveSection('applications')}>
                View my applications
              </button>
            </div>
          </div>
          <div className="borrower-welcome-decoration" aria-hidden="true">
            <span className="borrower-orbit borrower-orbit-one" />
            <span className="borrower-orbit borrower-orbit-two" />
            <span className="borrower-orbit-center">P</span>
          </div>
        </section>

        <section className="borrower-stat-grid" aria-label="Your loan account summary">
          <article className="borrower-stat-card">
            <span className="borrower-stat-icon">▤</span>
            <span>Loan applications</span>
            <strong>{loansLoading ? '—' : loans.length}</strong>
            <small>Saved loan requests</small>
          </article>
          <article className="borrower-stat-card">
            <span className="borrower-stat-icon">◉</span>
            <span>Active loan accounts</span>
            <strong>{loansLoading ? '—' : activeLoans.length}</strong>
            <small>Fully funded demo loans</small>
          </article>
          <article className="borrower-stat-card">
            <span className="borrower-stat-icon">↻</span>
            <span>Outstanding principal</span>
            <strong>{loansLoading ? '—' : formatCurrency(outstandingPrincipal)}</strong>
            <small>From your active loan records</small>
          </article>
          <article className="borrower-stat-card">
            <span className="borrower-stat-icon">✓</span>
            <span>Completed loans</span>
            <strong>{loansLoading ? '—' : completedLoans}</strong>
            <small>Recorded as fully repaid</small>
          </article>
        </section>

        {loansError && (
          <div className="borrower-panel borrower-load-error">
            <AuthMessage>{loansError}</AuthMessage>
            <button className="button button-outline" type="button" onClick={loadLoans}>Retry loading loan records</button>
          </div>
        )}

        <div className="borrower-overview-grid">
          <section className="borrower-panel borrower-overview-activity">
            <div className="borrower-panel-heading">
              <div><p className="section-eyebrow">From your account</p><h2>Recent applications</h2></div>
              <button className="borrower-text-button" type="button" onClick={() => setActiveSection('applications')}>View all →</button>
            </div>
            {loansLoading ? (
              <div className="borrower-skeleton-list" role="status" aria-label="Loading loan applications">
                <span /><span /><span />
              </div>
            ) : recentLoans.length === 0 ? (
              <EmptyState
                title="Your applications will appear here"
                action={createRequestLink}
              >
                Start with a loan request. Its status will update here as the application changes.
              </EmptyState>
            ) : (
              <div className="borrower-recent-list">
                {recentLoans.map((loan) => (
                  <article className="borrower-recent-row" key={loan._id}>
                    <span className="borrower-row-mark" aria-hidden="true">↗</span>
                    <div><strong>{loan.purpose}</strong><span>Submitted {formatDate(loan.createdAt)}</span></div>
                    <LoanStatus status={loan.status} />
                    <strong>{formatCurrency(loan.amount)}</strong>
                  </article>
                ))}
              </div>
            )}
          </section>
          <section className="borrower-panel borrower-status-panel">
            <div className="borrower-panel-heading">
              <div><p className="section-eyebrow">Application pipeline</p><h2>Current status</h2></div>
            </div>
            {loansLoading ? <div className="borrower-loading-inline" role="status">Loading your statuses…</div> : loans.length === 0 ? (
              <p className="borrower-muted-copy">No application status to show yet.</p>
            ) : (
              <ul className="borrower-status-list">
                {['PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'COMPLETED', 'REJECTED']
                  .filter((status) => statusCounts[status])
                  .map((status) => (
                    <li key={status}><span className={`borrower-status-dot borrower-dot-${status.toLowerCase()}`} /><span>{status.toLowerCase()}</span><strong>{statusCounts[status]}</strong></li>
                  ))}
              </ul>
            )}
          </section>
        </div>

        <section className="borrower-insight-banner">
          <span aria-hidden="true">ⓘ</span>
          <p>
            <strong>Know what is—and isn’t—connected.</strong> Loan amounts and statuses above come from your saved PeerLend records.
            No credit bureau, loan-offer, or AI approval service is connected.
          </p>
        </section>
      </>
    )
  }

  function renderApplications() {
    return (
      <>
        <PageHeading eyebrow="Your PeerLend records" title={t.applications} description="Review the loan requests submitted from your account and their latest saved status." action={createRequestLink} />
        <section className="borrower-panel">
          <div className="borrower-filter-row">
            <label className="borrower-search">
              <span className="sr-only">Search applications</span>
              <span aria-hidden="true">⌕</span>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by purpose or description" />
            </label>
            <label className="borrower-filter-select">
              <span className="sr-only">Filter applications by status</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="ALL">All statuses</option>
                {['PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'COMPLETED', 'REJECTED'].map((status) => (
                  <option value={status} key={status}>{status.toLowerCase()}</option>
                ))}
              </select>
            </label>
            <button className="button button-outline" type="button" onClick={loadLoans} disabled={loansLoading}>
              {loansLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {loansError && <AuthMessage>{loansError}</AuthMessage>}
          {loansLoading ? (
            <div className="borrower-skeleton-list" role="status" aria-label="Loading applications"><span /><span /><span /></div>
          ) : loansError ? (
            <EmptyState title="Applications are unavailable" action={<button className="button button-outline" type="button" onClick={loadLoans}>Try again</button>}>
              Your saved applications have not been changed. Retry to load them.
            </EmptyState>
          ) : filteredLoans.length === 0 ? (
            <EmptyState title={loans.length ? 'No matching applications' : 'No applications yet'} action={loans.length ? (
              <button className="borrower-text-button" type="button" onClick={() => { setSearch(''); setStatusFilter('ALL') }}>Clear filters</button>
            ) : createRequestLink}>
              {loans.length ? 'Try another search or status filter.' : 'Create a request to begin. Your real application records will appear here.'}
            </EmptyState>
          ) : (
            <div className="borrower-application-list">
              {filteredLoans.map((loan) => (
                <article className="borrower-application-card" key={loan._id}>
                  <div className="borrower-application-title">
                    <div><span className="section-eyebrow">Loan request</span><h2>{loan.purpose}</h2></div>
                    <LoanStatus status={loan.status} />
                  </div>
                  <p>{loan.description}</p>
                  <div className="borrower-application-meta">
                    <span>Requested <strong>{formatCurrency(loan.amount)}</strong></span>
                    <span>{loan.duration} months</span>
                    <span>{readableFrequency(loan.repaymentFrequency)}</span>
                    <span>Submitted {formatDate(loan.createdAt)}</span>
                  </div>
                  {['FUNDED', 'ACTIVE', 'COMPLETED'].includes(loan.status) && (
                    <Link className="borrower-inline-link" to={`/loans/${loan._id}/repayments`}>
                      {loan.status === 'COMPLETED' ? 'View repayment history →' : 'Manage repayments →'}
                    </Link>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </>
    )
  }

  function renderOffers() {
    return (
      <>
        <PageHeading eyebrow="Offer comparison" title={t.offers} description="Compare real offers only when they are returned by a connected lending workflow." />
        <section className="borrower-panel">
          <EmptyState title="There are no loan offers to compare">
            The current API stores your loan requests and their statuses, but it does not create lender offers or expose offer terms.
            No offers or rates are being generated for this screen. You can still compare illustrative monthly payments in the EMI calculator.
          </EmptyState>
          <div className="borrower-panel-footer"><button className="button button-outline" type="button" onClick={() => setActiveSection('calculator')}>Open EMI calculator →</button></div>
        </section>
      </>
    )
  }

  function renderAccount() {
    const accounts = loans.filter((loan) => ['FUNDED', 'ACTIVE', 'COMPLETED'].includes(loan.status))
    return (
      <>
        <PageHeading eyebrow="Saved loan records" title={t.account} description="A private view of your funded demo loan accounts and principal repayment records." />
        <section className="borrower-panel">
          {loansLoading ? <div className="borrower-skeleton-list" role="status" aria-label="Loading loan accounts"><span /><span /><span /></div> : accounts.length === 0 ? (
            <EmptyState title="No funded loan accounts yet">
              When a loan is fully funded, its account and repayment progress will be shown here. Requests that are not funded remain in My applications.
            </EmptyState>
          ) : (
            <div className="borrower-account-list">
              {accounts.map((loan) => {
                const paid = Number(loan.paidAmount) || 0
                const amount = Number(loan.amount) || 0
                const remaining = Math.max(0, amount - paid)
                const progress = amount > 0 ? Math.min(100, Math.round((paid / amount) * 100)) : 0
                return (
                  <article className="borrower-account-card" key={loan._id}>
                    <div className="borrower-account-top">
                      <div><span className="section-eyebrow">Account {loan._id.slice(-8)}</span><h2>{loan.purpose}</h2></div>
                      <LoanStatus status={loan.status} />
                    </div>
                    <div className="borrower-account-values">
                      <div><span>Original principal</span><strong>{formatCurrency(amount)}</strong></div>
                      <div><span>Recorded paid</span><strong>{formatCurrency(paid)}</strong></div>
                      <div><span>Remaining principal</span><strong>{formatCurrency(remaining)}</strong></div>
                    </div>
                    <div className="borrower-progress-track" role="progressbar" aria-label={`${loan.purpose} repayment progress`} aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
                      <span style={{ width: `${progress}%` }} />
                    </div>
                    <div className="borrower-account-bottom">
                      <span>{progress}% of principal recorded as repaid · {loan.duration} months · {readableFrequency(loan.repaymentFrequency)}</span>
                      <Link className="borrower-inline-link" to={`/loans/${loan._id}/repayments`}>View account →</Link>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
        <p className="borrower-disclaimer">Demo ledger only: the current backend tracks principal and simulated payments. It does not store contractual interest, fees, or lender-issued repayment terms.</p>
      </>
    )
  }

  function renderRepayments() {
    const repayableLoans = loans.filter((loan) => ['FUNDED', 'ACTIVE'].includes(loan.status))
    return (
      <>
        <PageHeading eyebrow="Borrower repayment center" title={t.repayments} description="Review the repayment records available for fully funded demo loans." />
        <section className="borrower-panel">
          {loansLoading ? <div className="borrower-skeleton-list" role="status" aria-label="Loading repayment accounts"><span /><span /></div> : repayableLoans.length === 0 ? (
            <EmptyState title="No repayment accounts are ready">
              Repayment management becomes available for a loan after it is fully funded. No repayment schedule is stored for pending requests.
            </EmptyState>
          ) : (
            <div className="borrower-repayment-list">
              {repayableLoans.map((loan) => (
                <article className="borrower-repayment-card" key={loan._id}>
                  <div><LoanStatus status={loan.status} /><h2>{loan.purpose}</h2><p>{loan.duration} months · {readableFrequency(loan.repaymentFrequency)}</p></div>
                  <div><span>Remaining principal</span><strong>{formatCurrency(Math.max(0, Number(loan.amount) - (Number(loan.paidAmount) || 0)))}</strong></div>
                  <div><span>Recorded due date</span><strong>{formatDate(loan.dueDate)}</strong></div>
                  <Link className="button button-primary" to={`/loans/${loan._id}/repayments`}>Open repayment details →</Link>
                </article>
              ))}
            </div>
          )}
        </section>
        <section className="borrower-notice-card">
          <span aria-hidden="true">ⓘ</span>
          <p><strong>No real EMI schedule or payment is created here.</strong> Your existing repayment page records simulated principal-only activity; use the calculator for a separate, editable estimate.</p>
        </section>
        <div className="borrower-panel-footer"><button className="button button-outline" type="button" onClick={() => setActiveSection('calculator')}>Plan an illustrative EMI →</button></div>
      </>
    )
  }

  function renderCalculator() {
    return (
      <>
        <PageHeading eyebrow="Planning tool · estimate only" title={t.calculator} description="Explore a standard monthly-payment estimate using values you enter. This is not a loan offer or a quote." />
        <div className="borrower-tool-grid">
          <section className="borrower-panel borrower-calculator-panel">
            <h2>Estimate a monthly payment</h2>
            <p className="borrower-muted-copy">Enter a principal, annual interest rate, and term. A zero rate shows principal divided evenly over the term.</p>
            <div className="borrower-form-grid">
              <label className="auth-field" htmlFor="emi-principal"><span>Loan amount</span><input id="emi-principal" name="principal" type="number" min="1" max="1000000000" step="0.01" value={calculator.principal} onChange={updateCalculator} placeholder="e.g. 5,000" /></label>
              <label className="auth-field" htmlFor="emi-rate"><span>Annual interest rate (%)</span><input id="emi-rate" name="rate" type="number" min="0" max="60" step="0.01" value={calculator.rate} onChange={updateCalculator} placeholder="e.g. 8.5" /></label>
              <label className="auth-field" htmlFor="emi-months"><span>Term (months)</span><input id="emi-months" name="months" type="number" min="1" max="600" step="1" value={calculator.months} onChange={updateCalculator} placeholder="e.g. 24" /></label>
            </div>
            {payment !== null ? (
              <div className="borrower-calculation-result" aria-live="polite">
                <span>Estimated monthly payment</span>
                <strong>{formatCurrency(payment)}</strong>
                <small>Illustrative amortizing estimate · not a lender-provided term</small>
              </div>
            ) : (
              <div className="borrower-calculation-placeholder">Enter a valid amount, rate, and whole number of months to see an estimate.</div>
            )}
            <div className="borrower-early-simulator">
              <div><p className="section-eyebrow">Optional what-if tool</p><h3>Early repayment simulator</h3></div>
              <p>Explore how an extra monthly principal payment could change this hypothetical schedule. Nothing is submitted or saved.</p>
              <label className="auth-field" htmlFor="emi-extra-payment"><span>Extra amount per month</span><input id="emi-extra-payment" type="number" min="0" step="0.01" value={extraPayment} onChange={(event) => setExtraPayment(event.target.value)} placeholder="e.g. 25" /></label>
              {earlyRepayment && extraPayment !== '' ? (
                <div className="borrower-early-results" aria-live="polite">
                  <div><span>Estimated time saved</span><strong>{earlyRepayment.monthsSaved} months</strong></div>
                  <div><span>Illustrative interest saved</span><strong>{formatCurrency(earlyRepayment.interestSaved)}</strong></div>
                  <small>Estimate only, based on the principal, rate, term, and extra amount you entered.</small>
                </div>
              ) : <div className="borrower-calculation-placeholder">Enter all three loan values and an extra monthly amount to compare payoff estimates.</div>}
            </div>
          </section>
          <aside className="borrower-tool-aside">
            <span className="borrower-aside-icon">∑</span>
            <h2>What this estimate includes</h2>
            <ul><li>Monthly compounding using the annual rate you enter</li><li>A level payment across the selected term</li><li>No fees, penalties, insurance, or lender-specific terms</li></ul>
            <p>Actual payment terms may be different. PeerLend does not currently return lender offers or contractual rates.</p>
          </aside>
        </div>
      </>
    )
  }

  function renderCredit() {
    return (
      <>
        <PageHeading eyebrow="Educational tools" title={t.credit} description="Review your PeerLend activity and use a payment-to-income planning estimate. This is not a credit score or credit decision." />
        <section className="borrower-panel borrower-credit-panel">
          <div className="borrower-credit-unavailable"><span className="borrower-shield-mark">♡</span><div><h2>No credit bureau data is connected</h2><p>PeerLend does not retrieve a credit score, bureau report, or verified income. Your page does not affect a credit file.</p></div></div>
          <div className="borrower-credit-facts">
            <article><span>Your saved applications</span><strong>{loansLoading ? '—' : loans.length}</strong></article>
            <article><span>Fully repaid loan accounts</span><strong>{loansLoading ? '—' : completedLoans}</strong></article>
            <article><span>Outstanding demo principal</span><strong>{loansLoading ? '—' : formatCurrency(outstandingPrincipal)}</strong></article>
          </div>
        </section>
        <section className="borrower-panel borrower-estimator-panel">
          <div className="borrower-panel-heading"><div><p className="section-eyebrow">Private, on this page</p><h2>Payment-to-income check</h2></div></div>
          <p className="borrower-muted-copy">Use your own monthly income and existing debt payments alongside the EMI estimate. Values are not saved or sent to PeerLend.</p>
          <div className="borrower-form-grid">
            <label className="auth-field" htmlFor="monthly-income"><span>Monthly take-home income</span><input id="monthly-income" type="number" min="0" step="0.01" value={income} onChange={(event) => setIncome(event.target.value)} placeholder="Enter an amount" /></label>
            <label className="auth-field" htmlFor="monthly-debts"><span>Other monthly debt payments</span><input id="monthly-debts" type="number" min="0" step="0.01" value={monthlyDebts} onChange={(event) => setMonthlyDebts(event.target.value)} placeholder="Enter an amount" /></label>
          </div>
          {affordabilityRatio !== null && Number.isFinite(affordabilityRatio) && (
            <div className="borrower-ratio-result" aria-live="polite">
              <span>Illustrative monthly debt-payment share</span><strong>{affordabilityRatio.toFixed(1)}%</strong>
              <small>This ratio is a budgeting prompt only. It does not determine eligibility or predict approval.</small>
            </div>
          )}
          {monthlyPayment === null && <button className="borrower-text-button" type="button" onClick={() => setActiveSection('calculator')}>Add an EMI estimate first →</button>}
        </section>
        <section className="borrower-notice-card"><span aria-hidden="true">!</span><p><strong>Financial health insights are not personalized credit advice.</strong> On-time payment information is not sent to a credit bureau, and no score or eligibility decision is calculated.</p></section>
      </>
    )
  }

  function renderDocuments() {
    return (
      <>
        <PageHeading eyebrow="Private account documents" title={t.documents} description="Agreements and verified documents will appear here when secure document storage is available." />
        <section className="borrower-panel">
          <EmptyState title="No documents are stored in PeerLend">
            The current server has no document model, secure upload endpoint, or agreement-signing workflow. For your privacy, this page does not accept or store identity or financial documents.
          </EmptyState>
          <div className="borrower-document-note"><span>OCR unavailable</span><p>Document OCR is not configured. Do not upload sensitive documents to this preview.</p></div>
        </section>
      </>
    )
  }

  function renderNotifications() {
    return (
      <>
        <PageHeading eyebrow="Account activity" title={t.notifications} description="Persisted notifications for this signed-in account." action={<button className="button button-outline" type="button" onClick={() => setActiveSection('overview')}>Back to overview</button>} />
        <section className="borrower-panel borrower-notifications-panel">
          {notificationsLoading ? <div className="borrower-skeleton-list" role="status" aria-label="Loading notifications"><span /><span /><span /></div> : notificationsError ? (
            <EmptyState title="Notifications are unavailable" action={<button className="button button-outline" type="button" onClick={() => setActiveSection('overview')}>Return to overview</button>}>{notificationsError}</EmptyState>
          ) : notifications.length === 0 ? (
            <EmptyState title="You’re all caught up">New saved loan and account notifications will appear here when available.</EmptyState>
          ) : (
            <ul className="borrower-notification-list">
              {notifications.map((notification) => (
                <li key={notification._id} className={notification.isRead ? 'is-read' : ''}>
                  <span className="borrower-notification-dot" aria-hidden="true" />
                  <div><strong>{notification.title}</strong><p>{notification.message}</p><time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time></div>
                  <button className="borrower-text-button" type="button" onClick={() => markNotificationRead(notification)} disabled={notification.isRead}>{notification.isRead ? 'Read' : 'Mark read'}</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </>
    )
  }

  function renderProfile() {
    return (
      <>
        <PageHeading eyebrow="Your account" title={t.profile} description="Your current profile details are read from your signed-in account." />
        <section className="borrower-panel borrower-profile-card">
          <div className="borrower-profile-avatar" aria-hidden="true">{user.name.trim().charAt(0).toUpperCase()}</div>
          <div className="borrower-profile-details">
            <div><span>Full name</span><strong>{user.name}</strong></div>
            <div><span>Email address</span><strong>{user.email}</strong></div>
            <div><span>Account role</span><strong>{user.role}</strong></div>
            <div><span>Phone number</span><strong>{user.phone || 'Not provided'}</strong></div>
          </div>
        </section>
        <section className="borrower-notice-card"><span aria-hidden="true">ⓘ</span><p><strong>KYC status is not available in this app.</strong> The current account model has no identity-verification fields or KYC provider integration. This is not a verification result. Profile editing is not enabled because there is no profile-update API.</p></section>
      </>
    )
  }

  function renderGuide() {
    const topics = [
      ['understand', 'What happens after I apply?', 'Your request is saved with a pending status. An approval workflow is not connected in this preview, so a saved request is not an approval or funding commitment.'],
      ['payments', 'How do repayments work here?', 'For fully funded demo loans, the repayment page records simulated principal-only activity. No payment gateway or real transfer is connected.'],
      ['offers', 'Can I compare rates?', 'There is no lender-offer or rate API in the current app. Use the EMI calculator only to explore a hypothetical rate you provide.'],
      ['privacy', 'Is my credit checked?', 'No credit bureau or credit-scoring service is connected. Do not enter sensitive identity information into this preview.'],
    ]
    return (
      <>
        <PageHeading eyebrow="Local educational helper" title={t.guide} description="Choose a topic for a short explanation. This guide runs locally; no AI service or personal-data analysis is connected." />
        <section className="borrower-panel borrower-guide-panel">
          <div className="borrower-guide-disclaimer"><span aria-hidden="true">✳</span><p><strong>Not an AI underwriting assistant.</strong> These general explanations are not personalized financial advice and cannot approve a loan.</p></div>
          <div className="borrower-guide-topics" role="group" aria-label="Borrowing guide topics">
            {topics.map(([id, label]) => (
              <button className={guideAnswer === id ? 'is-selected' : ''} type="button" key={id} onClick={() => setGuideAnswer(id)}>{label}</button>
            ))}
          </div>
          {guideAnswer ? (
            <p className="borrower-guide-answer" aria-live="polite">{topics.find(([id]) => id === guideAnswer)?.[2]}</p>
          ) : <p className="borrower-muted-copy">Pick a question to see an explanation.</p>}
        </section>
      </>
    )
  }

  function renderHelp() {
    return (
      <>
        <PageHeading eyebrow="Help center" title={t.help} description="Answers about the current PeerLend preview and its limitations." />
        <section className="borrower-panel borrower-help-list">
          <details><summary>My loan request is pending. What should I do?</summary><p>Check the application status in this dashboard. An admin approval feature is not currently connected, so the app cannot provide an approval timeline.</p></details>
          <details><summary>Are repayments real?</summary><p>No. The current repayment endpoint writes simulated records for product testing only. No payment processor or bank connection is configured.</p></details>
          <details><summary>Where can I upload KYC or loan documents?</summary><p>Document upload and KYC verification are not implemented. Do not send sensitive documents through this preview.</p></details>
          <details><summary>How do I contact support?</summary><p>A support-ticket service and support contact address have not been configured for this project yet.</p></details>
        </section>
        <section className="borrower-notice-card"><span aria-hidden="true">ⓘ</span><p>If you see account activity you do not recognize, sign out and protect your login credentials. Automated fraud monitoring is not connected; this preview cannot detect or investigate suspicious activity.</p></section>
      </>
    )
  }

  const contentBySection = {
    overview: renderOverview,
    applications: renderApplications,
    offers: renderOffers,
    account: renderAccount,
    repayments: renderRepayments,
    calculator: renderCalculator,
    credit: renderCredit,
    documents: renderDocuments,
    notifications: renderNotifications,
    profile: renderProfile,
    guide: renderGuide,
    help: renderHelp,
  }

  return (
    <main className="borrower-app" lang={language}>
      <header className="borrower-topbar">
        <Logo home />
        <div className="borrower-topbar-actions">
          {user.role === 'both' && <Link className="borrower-lender-link" to="/marketplace">Lender workspace ↗</Link>}
          <label className="borrower-language-select"><span>{t.language}</span><select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label={t.language}><option value="en">English</option><option value="te">తెలుగు</option></select></label>
          <NotificationBell />
          <span className="borrower-user-name">{user.name}</span>
          <button className="button dashboard-logout" type="button" onClick={handleLogout}>Log out</button>
        </div>
      </header>

      <div className="borrower-workspace">
        <aside className="borrower-sidebar" aria-label="Borrower workspace">
          <div className="borrower-sidebar-intro"><span className="section-eyebrow">Your workspace</span><strong>Borrower</strong></div>
          <nav className="borrower-sidebar-nav" aria-label="Borrower sections">
            {sections.map((section) => (
              <button
                className={`borrower-sidebar-link${activeSection === section.id ? ' is-active' : ''}`}
                type="button"
                key={section.id}
                aria-current={activeSection === section.id ? 'page' : undefined}
                onClick={() => {
                  if (section.id === 'notifications') {
                    setNotificationsLoading(true)
                    setNotificationsError('')
                    setNotificationRefresh((current) => current + 1)
                  }
                  setActiveSection(section.id)
                }}
              >
                <span className="borrower-sidebar-icon" aria-hidden="true">{section.icon}</span>
                <span>{language === 'te' ? section.te : section.en}</span>
              </button>
            ))}
            <Link className="borrower-sidebar-link borrower-apply-link" to="/loans/new"><span className="borrower-sidebar-icon" aria-hidden="true">＋</span><span>{language === 'te' ? 'రుణం కోసం దరఖాస్తు' : 'Apply for a loan'}</span></Link>
          </nav>
          <div className="borrower-sidebar-safety"><span aria-hidden="true">⌑</span><p>Never share your password or one-time codes. PeerLend won’t ask for them in a message.</p></div>
        </aside>

        <section className="borrower-content" aria-live="polite">
          {contentBySection[activeSection]()}
        </section>
      </div>
      <AppBottomNav />
    </main>
  )
}

export default BorrowerDashboardPage
