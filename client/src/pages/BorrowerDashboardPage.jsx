import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import { Badge, Card, DataTable, ProgressBar } from '../components/DashboardPrimitives.jsx'
import { Logo } from '../components/Brand.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import {
  formatRepaymentFrequency,
  getRepaymentScheduleError,
  normalizeLoanStatus,
  parseBorrowerLoans,
} from '../utils/borrowerDashboardData.js'
import { calculateMonthlyPayment } from '../utils/loanCalculations.js'
import formatINR from '../utils/formatCurrency.js'
import { getApiErrorMessage, kycApi, loanApi, notificationApi, transactionApi } from '../services/api.js'
import './BorrowerDashboard.css'
import './BorrowerKyc.css'

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const sections = [
  { id: 'overview', icon: '⌂', en: 'Overview', te: 'సారాంశం' },
  { id: 'applications', icon: '▤', en: 'My applications', te: 'నా దరఖాస్తులు' },
  { id: 'account', icon: '◉', en: 'Loan account', te: 'రుణ ఖాతా' },
  { id: 'repayments', icon: '↻', en: 'EMI & repayments', te: 'EMI & చెల్లింపులు' },
  { id: 'documents', icon: '▧', en: 'Documents', te: 'పత్రాలు' },
  { id: 'notifications', icon: '♧', en: 'Notifications', te: 'నోటిఫికేషన్లు' },
  { id: 'transactions', icon: '↗', en: 'Transactions', te: 'లావాదేవీలు' },
  { id: 'profile', icon: '◎', en: 'Profile & KYC', te: 'ప్రొఫైల్ & KYC' },
]

const translations = {
  en: {
    dashboard: 'Borrower dashboard',
    welcome: 'A clearer view of your borrowing journey.',
    apply: 'Apply for a loan',
    applications: 'My loan applications',
    account: 'My loan account',
    repayments: 'EMI & repayment management',
    documents: 'Documents & agreements',
    notifications: 'Notifications',
    profile: 'Profile & KYC',
    language: 'Language',
  },
  te: {
    dashboard: 'రుణగ్రహీత డాష్‌బోర్డ్',
    welcome: 'మీ రుణ ప్రయాణాన్ని స్పష్టంగా తెలుసుకోండి.',
    apply: 'రుణం కోసం దరఖాస్తు చేయండి',
    applications: 'నా రుణ దరఖాస్తులు',
    account: 'నా రుణ ఖాతా',
    repayments: 'EMI & తిరిగి చెల్లింపులు',
    documents: 'పత్రాలు & ఒప్పందాలు',
    notifications: 'నోటిఫికేషన్లు',
    profile: 'ప్రొఫైల్ & KYC',
    language: 'భాష',
  },
}

function formatCurrency(value) {
  return formatINR(value)
}

function formatDate(value) {
  if (!value) return 'Not scheduled'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not scheduled' : dateFormatter.format(date)
}

function LoanStatus({ status }) {
  const normalized = normalizeLoanStatus(status)?.toLowerCase() || 'unknown'
  const label = normalized === 'unknown' ? 'Status unavailable' : normalized
  return <span className={`loan-status status-${normalized}`}>{label}</span>
}

function ApplicationTimeline({ status, history = [] }) {
  const stages = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'REPAID']
  const loanStatus = normalizeLoanStatus(status)
  const statusHistory = Array.isArray(history)
    ? history.filter((entry) => entry && typeof entry === 'object')
    : []
  if (!loanStatus) return <p className="borrower-application-notice" role="status">Loan status is not available yet.</p>
  const normalized = loanStatus === 'PENDING' ? 'SUBMITTED'
    : ['COMPLETED', 'REPAID'].includes(loanStatus) ? 'REPAID'
      : loanStatus
  if (normalized === 'DRAFT') return <p className="borrower-application-notice">Draft saved · continue your application to submit it.</p>
  if (['REJECTED', 'MORE_INFO_REQUIRED', 'DEFAULTED'].includes(normalized)) {
    const label = normalized === 'REJECTED'
      ? 'Application rejected'
      : normalized === 'MORE_INFO_REQUIRED' ? 'Action required · returned for correction' : 'Loan defaulted'
    return (
      <>
        <p className="borrower-application-notice">{label}</p>
        {statusHistory.length > 0 && <StatusHistory history={statusHistory} />}
      </>
    )
  }
  const activeIndex = stages.indexOf(normalized)
  return (
    <>
      <ol className="borrower-application-timeline" aria-label={`Application status: ${normalized.toLowerCase().replaceAll('_', ' ')}`}>
        {stages.slice(0, Math.max(activeIndex + 1, 1)).map((stage, index) => (
          <li className={index === activeIndex ? 'is-current' : 'is-complete'} key={stage}>{stage === 'UNDER_REVIEW' ? 'lender review' : stage.replaceAll('_', ' ').toLowerCase()}</li>
        ))}
      </ol>
      {statusHistory.length > 0 && <StatusHistory history={statusHistory} />}
    </>
  )
}

function StatusHistory({ history }) {
  return (
    <details className="borrower-application-history">
      <summary>Application history ({history.length} updates)</summary>
      <ol>
        {[...history].reverse().map((entry, index) => (
          <li key={`${entry.createdAt || entry.toStatus}-${index}`}>
            <strong>{String(entry.toStatus || 'Updated').replaceAll('_', ' ')}</strong>
            <time dateTime={entry.createdAt}>{entry.createdAt ? new Date(entry.createdAt).toLocaleString() : 'Time unavailable'}</time>
            {entry.remark && <p>{entry.remark}</p>}
          </li>
        ))}
      </ol>
    </details>
  )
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
  const [searchParams, setSearchParams] = useSearchParams()
  const [language, setLanguage] = useState('en')
  const requestedSection = searchParams.get('section')
  const activeSection = sections.some(({ id }) => id === requestedSection) ? requestedSection : 'overview'
  const [loans, setLoans] = useState([])
  const [loansLoading, setLoansLoading] = useState(true)
  const [loansError, setLoansError] = useState('')
  const [repaymentScheduleData, setRepaymentScheduleData] = useState({ loanId: '', items: [] })
  const [repaymentScheduleIssue, setRepaymentScheduleIssue] = useState(null)
  const [calculatorAmount, setCalculatorAmount] = useState(100000)
  const [calculatorRate, setCalculatorRate] = useState(12)
  const [calculatorTenure, setCalculatorTenure] = useState(12)
  const [kycSummary, setKycSummary] = useState(null)
  const [kycLoading, setKycLoading] = useState(true)
  const [kycError, setKycError] = useState('')
  const [contactVerification, setContactVerification] = useState({ emailVerified: false, phoneVerified: false })
  const [documentPreview, setDocumentPreview] = useState(null)
  const [documentError, setDocumentError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [notifications, setNotifications] = useState([])
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')
  const [notificationRefresh, setNotificationRefresh] = useState(0)
  const [transactions, setTransactions] = useState([])
  const [transactionsLoading, setTransactionsLoading] = useState(requestedSection === 'transactions')
  const [transactionsError, setTransactionsError] = useState('')
  const [transactionRefresh, setTransactionRefresh] = useState(0)
  const t = translations[language]

  function navigateSection(section) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set('section', section)
      return next
    })
  }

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
    walletUpdated: ({ transaction }) => {
      if (activeSection !== 'transactions' || !transaction?._id) return
      setTransactions((current) => (
        current.some((item) => item._id === transaction._id)
          ? current
          : [transaction, ...current].slice(0, 50)
      ))
    },
    kycStatusChanged: (event) => {
      setKycSummary((current) => current ? {
        ...current,
        status: event.status,
        reviewReason: event.reason || '',
        requiredFixes: event.requiredFixes || [],
      } : current)
    },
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

  useEffect(() => {
    let active = true
    kycApi.getMine()
      .then(({ data }) => {
        if (!active) return
        const verification = data.data?.contactVerification
        if (!verification || typeof verification !== 'object' || Array.isArray(verification)) {
          throw new TypeError('The server returned incomplete KYC verification data.')
        }
        setKycSummary(data.data.application || null)
        setContactVerification({
          emailVerified: Boolean(verification.emailVerified),
          phoneVerified: Boolean(verification.phoneVerified || verification.mobileVerified),
        })
        setKycError('')
      })
      .catch((requestError) => {
        if (!active) return
        setKycSummary({ status: user.kycStatus || 'NOT_STARTED', loadFailed: true })
        setContactVerification({ emailVerified: false, phoneVerified: false })
        setKycError(getApiErrorMessage(
          requestError,
          requestError instanceof TypeError ? requestError.message : 'KYC status is unavailable.',
        ))
      })
      .finally(() => { if (active) setKycLoading(false) })
    return () => { active = false }
  }, [user.kycStatus])

  useEffect(() => {
    const previewUrl = documentPreview?.url
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [documentPreview])

  async function loadLoans() {
    setLoansError('')
    setLoansLoading(true)
    try {
      const { data } = await loanApi.getMine()
      setLoans(parseBorrowerLoans(data))
    } catch (requestError) {
      setLoansError(getApiErrorMessage(
        requestError,
        requestError instanceof TypeError ? requestError.message : 'We couldn’t load your loan records. Please try again.',
      ))
    } finally {
      setLoansLoading(false)
    }
  }

  useEffect(() => {
    let active = true

    loanApi.getMine()
      .then(({ data }) => {
        if (active) setLoans(parseBorrowerLoans(data))
      })
      .catch((requestError) => {
        if (active) {
          setLoansError(getApiErrorMessage(
            requestError,
            requestError instanceof TypeError ? requestError.message : 'We couldn’t load your loan records. Please try again.',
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

  useEffect(() => {
    if (activeSection !== 'transactions') return undefined
    let active = true
    transactionApi.getAll({ page: 1, limit: 50 })
      .then(({ data }) => { if (active) setTransactions(data.data.transactions || []) })
      .catch((requestError) => {
        if (active) setTransactionsError(getApiErrorMessage(requestError, 'Transactions are temporarily unavailable.'))
      })
      .finally(() => { if (active) setTransactionsLoading(false) })
    return () => { active = false }
  }, [activeSection, transactionRefresh])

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

  const activeLoans = loans.filter((loan) => ['FUNDED', 'ACTIVE', 'OVERDUE', 'DEFAULTED'].includes(loan.status))
  const activeLoan = loans.find((loan) => ['FUNDED', 'ACTIVE', 'OVERDUE'].includes(loan.status))
    || loans.find((loan) => ['APPROVED', 'FUNDING'].includes(loan.status))
    || null
  const outstandingPrincipal = activeLoans.reduce(
    (total, loan) => total + Math.max(0, Number(loan.amount) - (Number(loan.paidAmount) || 0)),
    0,
  )
  const completedLoans = loans.filter((loan) => loan.status === 'COMPLETED').length
  const calculatorEmi = calculateMonthlyPayment(calculatorAmount, calculatorRate, calculatorTenure)
  const firstName = typeof user.name === 'string' ? user.name.trim().split(/\s+/)[0] : ''
  const repayableStatus = ['FUNDED', 'ACTIVE', 'OVERDUE'].includes(activeLoan?.status)
  const hasCurrentSchedule = repayableStatus && repaymentScheduleData.loanId === activeLoan?._id
  const repaymentSchedule = hasCurrentSchedule ? repaymentScheduleData.items : []
  const repaymentScheduleError = getRepaymentScheduleError(repaymentScheduleIssue, activeLoan?._id)
  const repaymentScheduleLoading = Boolean(
    repayableStatus
    && activeLoan?._id
    && !hasCurrentSchedule
    && !repaymentScheduleError,
  )

  useEffect(() => {
    if (!activeLoan?._id || !repayableStatus) return undefined

    let active = true
    const loanId = activeLoan._id
    loanApi.getRepayments(loanId)
      .then(({ data }) => {
        if (active) {
          setRepaymentScheduleData({ loanId, items: data.data.schedule || [] })
          setRepaymentScheduleIssue(null)
        }
      })
      .catch((requestError) => {
        if (active) {
          setRepaymentScheduleIssue({
            loanId,
            message: getApiErrorMessage(requestError, 'Could not load the repayment schedule.'),
          })
        }
      })

    return () => { active = false }
  }, [activeLoan?._id, repayableStatus])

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
    const documentTypes = new Set((kycSummary?.documents || []).map((document) => document.type))
    const kycChecklist = [
      ['Email and mobile verified', contactVerification.emailVerified && contactVerification.phoneVerified],
      ['Personal details and addresses', Boolean(kycSummary?.personal?.dateOfBirth && kycSummary.personal.currentAddress?.line1)],
      ['Identity documents', Boolean(
        kycSummary?.identity?.panMasked
        && kycSummary.identity.aadhaarLast4
        && ['PAN_CARD', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'ADDRESS_PROOF', 'SELFIE', 'SIGNATURE']
          .every((type) => documentTypes.has(type)),
      )],
      ['Employment and income proof', Boolean(kycSummary?.employment?.monthlyIncome && documentTypes.has('INCOME_PROOF'))],
      ['Bank details and cancelled cheque', Boolean(kycSummary?.bank?.accountNumberMasked && kycSummary.bank.ifsc && documentTypes.has('CANCELLED_CHEQUE'))],
      ['References and declarations', Boolean(kycSummary?.references?.length === 2 && kycSummary.declarations?.declaredAt)],
    ]
    const recentLoans = [...loans]
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
      .slice(0, 3)
    const trackerLoan = activeLoan || recentLoans[0]
    const trustLoan = activeLoan || loans.find((loan) => loan.riskScore != null) || null
    const loanStages = ['Applied', 'Verified', 'Funded', 'Repaying']
    const isKycVerified = kycSummary?.status === 'VERIFIED'
    const isLoanFunded = ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID'].includes(trackerLoan?.status)
    const hasStartedRepayment = repaymentSchedule.some((item) => Number(item.paidAmount) > 0)
      || ['ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID'].includes(trackerLoan?.status)
    const stageIndex = !trackerLoan ? -1
      : hasStartedRepayment ? 3
        : isLoanFunded ? 2
          : isKycVerified ? 1
            : 0
    const scheduleTotal = repaymentSchedule.reduce((total, item) => total + Number(item.amount || 0), 0)
    const repaidTotal = repaymentSchedule.length
      ? repaymentSchedule.reduce((total, item) => total + Number(item.paidAmount || 0), 0)
      : Number(activeLoan?.paidAmount || 0)
    const repaymentTotal = scheduleTotal || Number(activeLoan?.amount || 0)
    const repaymentProgress = repaymentTotal > 0
      ? Math.min(100, Math.max(0, repaidTotal / repaymentTotal * 100))
      : 0
    const unpaidInstallments = repaymentSchedule.filter((item) => item.status !== 'PAID').length
    const trustScore = Number.isFinite(Number(trustLoan?.riskScore)) && trustLoan?.riskScore != null
      ? Number(trustLoan.riskScore)
      : null
    const scoreProgress = trustScore == null ? 0 : Math.min(100, Math.max(0, (trustScore - 300) / 6))

    return (
      <>
        <section className="borrower-welcome-card">
          <div className="borrower-welcome-copy">
            <p className="section-eyebrow">{t.dashboard}</p>
            <h1>{firstName ? `${firstName}, ` : ''}{language === 'te' ? 'నమస్కారం.' : 'welcome back.'}</h1>
            <p>{t.welcome}</p>
            <div className="borrower-welcome-actions">
              {createRequestLink}
              <button className="button button-outline borrower-button-light" type="button" onClick={() => navigateSection('applications')}>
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

        <section className={`borrower-kyc-banner${kycSummary?.status === 'VERIFIED' ? ' is-verified' : ''}`} aria-label="KYC verification status">
          <div>
            <span className="section-eyebrow">Identity verification</span>
            <strong>{kycLoading ? 'Checking KYC status…' : `KYC status: ${(kycSummary?.status || 'NOT_STARTED').replaceAll('_', ' ')}`}</strong>
            <p>{kycSummary?.status === 'VERIFIED'
              ? 'Your verified profile is ready for a loan application.'
              : kycSummary?.status === 'SUBMITTED' || kycSummary?.status === 'UNDER_REVIEW'
                ? 'Your KYC is under review. You can submit a loan request while review continues; administrator approval requires verified KYC.'
                : kycSummary?.reviewReason || 'Complete identity verification before applying for your first loan.'}</p>
            {kycError && <p role="alert">{kycError}</p>}
            {kycSummary?.requiredFixes?.length > 0 && <ul>{kycSummary.requiredFixes.map((item) => <li key={item}>{item}</li>)}</ul>}
            <ul className="borrower-kyc-checklist" aria-label="KYC completion checklist">
              {kycChecklist.map(([label, complete]) => (
                <li className={complete ? 'is-complete' : ''} key={label}>
                  <span aria-hidden="true">{complete ? '✓' : '○'}</span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
          {kycSummary?.status === 'VERIFIED' ? (
            <Link className="button button-primary" to="/loans/new">Apply for a loan</Link>
          ) : ['SUBMITTED', 'UNDER_REVIEW'].includes(kycSummary?.status) ? (
            <div className="borrower-welcome-actions">
              <Link className="button button-outline" to="/borrower/onboarding">KYC under review · View KYC</Link>
              <Link className="button button-primary" to="/loans/new">Apply for a loan</Link>
            </div>
          ) : (
            <Link className="button button-primary" to="/borrower/onboarding">Complete KYC</Link>
          )}
        </section>

        <div className="role-dashboard-two-col borrower-dashboard-loan-row">
          <Card as="section" className="role-dashboard-panel borrower-active-loan-card">
            <div className="role-dashboard-section-heading">
              <div><p className="section-eyebrow">Loan account</p><h2>Active loan</h2></div>
              {activeLoan && <Badge value={activeLoan.status} />}
            </div>
            {loansLoading ? <p role="status">Loading your loan account…</p> : activeLoan ? (
              <>
                <p className="borrower-loan-id">
                  Loan ID · {activeLoan._id.slice(-8)}
                  {activeLoan.applicationNumber && ` · ${activeLoan.applicationNumber}`}
                </p>
                <strong className="borrower-loan-amount">{formatCurrency(activeLoan.amount)}</strong>
                <div className="borrower-loan-repaid-line">
                  <span>Repaid {formatCurrency(repaidTotal)}</span>
                  <span>of {formatCurrency(repaymentTotal)}</span>
                </div>
                <ProgressBar value={repaymentProgress} label="Loan repayment progress" />
                <div className="borrower-dashboard-loan-facts">
                  <div><span>Next EMI</span><strong>{activeLoan.nextEmiAmount ? formatCurrency(activeLoan.nextEmiAmount) : 'Not scheduled'}</strong></div>
                  <div><span>Due date</span><strong>{formatDate(activeLoan.nextEmiDueDate)}</strong></div>
                  <div><span>Interest rate</span><strong>{Number(activeLoan.interestRate ?? activeLoan.preferredInterestRate ?? 0).toFixed(2)}% p.a.</strong></div>
                  <div>
                    <span>Tenure left</span>
                    <strong>{repaymentSchedule.length ? `${unpaidInstallments} installments` : repayableStatus ? 'Schedule unavailable' : 'Starts after funding'}</strong>
                  </div>
                </div>
                {repaymentScheduleError && <AuthMessage>{repaymentScheduleError}</AuthMessage>}
                <Link
                  className="ui-button ui-button--primary borrower-pay-emi"
                  to={repayableStatus ? `/loans/${activeLoan._id}/repayments` : '/borrower?section=repayments'}
                >
                  Pay EMI now
                </Link>
              </>
            ) : (
              <div className="role-dashboard-empty">
                <p>No active loan account is available yet.</p>
                <Link to="/loans/new">Apply for a loan →</Link>
              </div>
            )}
          </Card>
          <Card as="section" className="role-dashboard-panel borrower-trust-card">
            <p className="section-eyebrow">Account health</p>
            <h2>Trust score</h2>
            <strong className="borrower-trust-score">{trustScore ?? '—'}</strong>
            <p>{trustScore == null ? 'No loan risk score is available yet.' : 'Based on the saved loan risk assessment.'}</p>
            <Badge kind="grade" value={trustLoan?.riskGrade || 'UNRATED'} />
            <ProgressBar value={scoreProgress} label="Risk score progress from 300 to 900" />
            <span className={`borrower-kyc-trust${isKycVerified ? ' is-verified' : ''}`}>
              {isKycVerified ? 'KYC Verified ✓' : `KYC ${String(kycSummary?.status || user.kycStatus || 'NOT_STARTED').replaceAll('_', ' ')}`}
            </span>
          </Card>
        </div>

        <Card as="section" className="role-dashboard-panel borrower-status-tracker">
          <div className="role-dashboard-section-heading">
          <div><p className="section-eyebrow">Your latest request</p><h2>Loan request status</h2></div>
          {trackerLoan && <Badge value={trackerLoan.status} />}
          </div>
          <div className="borrower-stage-track">
            {loanStages.map((stage, index) => (
              <div className={index <= stageIndex ? 'is-complete' : ''} key={stage}>
                <span aria-hidden="true">{index < stageIndex ? '✓' : index + 1}</span>
                <strong>{stage}</strong>
              </div>
            ))}
          </div>
          <ProgressBar value={stageIndex < 0 ? 0 : ((stageIndex + 1) / loanStages.length) * 100} label="Loan request progress" />
          {trackerLoan?.status === 'REJECTED' && <p className="role-dashboard-note">This request was rejected. See My applications for the administrator’s recorded reason.</p>}
        </Card>

        <div className="role-dashboard-two-col borrower-dashboard-tools">
          <Card as="section" className="role-dashboard-panel">
            <div className="role-dashboard-section-heading">
              <div><p className="section-eyebrow">Due dates & payment status</p><h2>Repayment schedule</h2></div>
              {activeLoan && <Link to={`/loans/${activeLoan._id}/repayments`}>Full schedule →</Link>}
            </div>
            {repaymentScheduleError && <AuthMessage>{repaymentScheduleError}</AuthMessage>}
            {repaymentScheduleLoading ? <p role="status">Loading repayment schedule…</p> : (
              <DataTable
                ariaLabel="Borrower repayment schedule"
                columns={[
                  { key: 'dueDate', header: 'Due date', render: (item) => formatDate(item.dueDate) },
                  { key: 'amount', header: 'EMI', render: (item) => formatCurrency(item.amount) },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (item) => <Badge value={item.status === 'PAID' ? 'Paid' : item.status === 'OVERDUE' ? 'Overdue' : 'Upcoming'} />,
                  },
                ]}
                rows={repaymentSchedule}
                emptyMessage="No repayment schedule is available for this account yet."
              />
            )}
          </Card>
          <Card as="section" className="role-dashboard-panel borrower-emi-calculator">
            <div className="role-dashboard-section-heading">
              <div><p className="section-eyebrow">Plan your monthly payment</p><h2>EMI calculator</h2></div>
            </div>
            <label>
              <span>Loan amount <strong>{formatCurrency(calculatorAmount)}</strong></span>
              <input type="range" min="10000" max="500000" step="10000" value={calculatorAmount} onChange={(event) => setCalculatorAmount(Number(event.target.value))} />
            </label>
            <label>
              <span>Annual interest rate <strong>{calculatorRate}%</strong></span>
              <input type="range" min="8" max="24" step="0.25" value={calculatorRate} onChange={(event) => setCalculatorRate(Number(event.target.value))} />
            </label>
            <label>
              <span>Tenure <strong>{calculatorTenure} months</strong></span>
              <input type="range" min="3" max="36" step="1" value={calculatorTenure} onChange={(event) => setCalculatorTenure(Number(event.target.value))} />
            </label>
            <div className="borrower-emi-result">
              <span>Estimated monthly EMI</span>
              <strong>{calculatorEmi == null ? '—' : formatCurrency(calculatorEmi)}</strong>
              <small>Estimate uses the standard reducing-balance EMI formula.</small>
            </div>
          </Card>
        </div>
        <div className="borrower-summary-metrics" aria-label="Loan account summary">
          <span>{loansLoading ? 'Loading applications…' : `${loans.length} loan applications`}</span>
          <span>{loansLoading ? '—' : `${activeLoans.length} active accounts`}</span>
          <span>{loansLoading ? '—' : `Outstanding principal ${formatCurrency(outstandingPrincipal)}`}</span>
          <span>{loansLoading ? '—' : `${completedLoans} completed loans`}</span>
        </div>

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
              <button className="borrower-text-button" type="button" onClick={() => navigateSection('applications')}>View all →</button>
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
                {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'DEFAULTED', 'MORE_INFO_REQUIRED', 'REJECTED']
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
                {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'DEFAULTED', 'MORE_INFO_REQUIRED', 'REJECTED'].map((status) => (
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
                    <div><span className="section-eyebrow">{loan.applicationNumber || 'Loan request'}</span><h2>{loan.purpose}</h2></div>
                    <LoanStatus status={loan.status} />
                  </div>
                  <p>{loan.description}</p>
                  <ApplicationTimeline status={loan.status} history={loan.statusHistory || []} />
                  {loan.rejectionReason && <p className="borrower-application-notice">{loan.rejectionReason}</p>}
                  {['APPROVED', 'FUNDING', 'FUNDED'].includes(loan.status) && (
                    <div className="borrower-funding-progress">
                      <div>
                        <span>Funding progress</span>
                        <strong>{formatCurrency(loan.fundedAmount || 0)} of {formatCurrency(loan.amount)}</strong>
                      </div>
                      <div
                        className="borrower-progress-track"
                        role="progressbar"
                        aria-label={`${loan.purpose} funding progress`}
                        aria-valuenow={Number(loan.amount) > 0 ? Math.min(100, Math.round((Number(loan.fundedAmount || 0) / Number(loan.amount)) * 100)) : 0}
                        aria-valuemin="0"
                        aria-valuemax="100"
                      >
                        <span style={{
                          width: `${Number(loan.amount) > 0 ? Math.min(100, (Number(loan.fundedAmount || 0) / Number(loan.amount)) * 100) : 0}%`,
                        }} />
                      </div>
                    </div>
                  )}
                  <div className="borrower-application-meta">
                    <span>Requested <strong>{formatCurrency(loan.amount)}</strong></span>
                    <span>{loan.duration} months</span>
                    <span>{formatRepaymentFrequency(loan.repaymentFrequency)}</span>
                    <span>APR {Number(loan.interestRate ?? loan.preferredInterestRate ?? 0).toFixed(2)}%</span>
                    <span>{loan.status === 'DRAFT' ? 'Created' : 'Submitted'} {formatDate(
                      (Array.isArray(loan.statusHistory)
                        ? loan.statusHistory.find((item) => item.toStatus === 'SUBMITTED')?.createdAt
                        : null) || loan.createdAt,
                    )}</span>
                  </div>
                  {loan.status === 'MORE_INFO_REQUIRED' && (
                    <div className="borrower-correction-banner" role="status">
                      <strong>Action required before review can continue</strong>
                      <p>{loan.rejectionReason || 'Review the lender or administrator notes above and update your request.'}</p>
                      {kycSummary?.status === 'RESUBMISSION_REQUIRED' ? (
                        <Link className="button button-primary" to="/borrower/onboarding">Edit returned KYC sections / re-upload documents</Link>
                      ) : (
                        <Link className="button button-primary" to="/loans/new">Edit & resubmit</Link>
                      )}
                    </div>
                  )}
                  <details className="borrower-application-details">
                    <summary>Application & KYC details</summary>
                    <div className="borrower-application-details-grid">
                      <section>
                        <h3>Request</h3>
                        <p>{loan.purposeCategory?.replaceAll('_', ' ') || 'Purpose not specified'} · {loan.duration} months · {formatRepaymentFrequency(loan.repaymentFrequency)}</p>
                        <p>Requested APR {Number(loan.preferredInterestRate || 0).toFixed(2)}%{loan.interestRate != null ? ` · Approved APR ${Number(loan.interestRate).toFixed(2)}%` : ''}</p>
                      </section>
                      <section>
                        <h3>KYC profile</h3>
                        <p>Status: {kycSummary?.status?.replaceAll('_', ' ') || user.kycStatus || 'Not started'}</p>
                        <p>{kycSummary?.personal?.currentAddress?.city || 'Address not saved'} · {kycSummary?.employment?.type?.replaceAll('_', ' ') || 'Employment not saved'}</p>
                        <p>Monthly income {formatCurrency(Number(kycSummary?.employment?.monthlyIncome || 0) + Number(kycSummary?.employment?.otherMonthlyIncome || 0))}</p>
                      </section>
                      <section>
                        <h3>Uploaded KYC documents</h3>
                        {kycSummary?.documents?.length
                          ? <ul>{kycSummary.documents.map((document) => <li key={document._id}>{document.type.replaceAll('_', ' ')} · {document.status}</li>)}</ul>
                          : <p>No KYC document metadata is available.</p>}
                      </section>
                    </div>
                  </details>
                  {['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'DEFAULTED'].includes(loan.status) && (
                    <Link className="borrower-inline-link" to={`/loans/${loan._id}/repayments`}>
                      {['COMPLETED', 'DEFAULTED'].includes(loan.status) ? 'View repayment history →' : 'Manage repayments →'}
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

  function renderTransactions() {
    return (
      <>
        <PageHeading
          eyebrow="Your account activity"
          title="Transactions"
          description="Review the funding, repayments, and refunds linked to your PeerLend account."
        />
        <section className="borrower-panel">
          {transactionsError && <AuthMessage>{transactionsError}</AuthMessage>}
          {transactionsLoading ? (
            <div className="borrower-loading-inline" role="status">Loading your transactions…</div>
          ) : transactionsError ? (
            <EmptyState title="Transactions are unavailable" action={(
              <button
                className="button button-outline"
                type="button"
                onClick={() => {
                  setTransactionsLoading(true)
                  setTransactionsError('')
                  setTransactionRefresh((current) => current + 1)
                }}
              >
                Try again
              </button>
            )}>
              Your transaction history has not been changed.
            </EmptyState>
          ) : transactions.length === 0 ? (
            <EmptyState title="No transactions yet">
              Your funding and repayment activity will appear here when available.
            </EmptyState>
          ) : (
            <div className="borrower-recent-list">
              {transactions.map((transaction) => (
                <article className="borrower-recent-row" key={transaction._id}>
                  <span className="borrower-row-mark" aria-hidden="true">↗</span>
                  <div>
                    <strong>{transaction.type.replaceAll('_', ' ').toLowerCase()}</strong>
                    <span>{formatDate(transaction.createdAt)} · {transaction.loan?.purpose || 'Loan request'}</span>
                    <span>{transaction.reference || `Transaction ${transaction._id.slice(-8)}`}</span>
                  </div>
                  <span className={`loan-status status-${transaction.status.toLowerCase()}`}>{transaction.status.toLowerCase()}</span>
                  <strong>{formatCurrency(transaction.amount)}</strong>
                </article>
              ))}
            </div>
          )}
          <p className="borrower-muted-copy">Transaction history is provided for PeerLend demo activity. No real payments are processed.</p>
        </section>
      </>
    )
  }

  function renderAccount() {
    const accounts = loans.filter((loan) => ['APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID', 'DEFAULTED'].includes(loan.status))
    return (
      <>
        <PageHeading eyebrow="Saved loan records" title={t.account} description="Track approved loan funding, your EMI schedule, and repayment progress." />
        <section className="borrower-panel">
          {loansLoading ? <div className="borrower-skeleton-list" role="status" aria-label="Loading loan accounts"><span /><span /><span /></div> : accounts.length === 0 ? (
            <EmptyState title="No approved loan accounts yet">
              Approved loans will appear here while they are being funded. EMI and repayment controls become available after a loan is fully funded.
            </EmptyState>
          ) : (
            <div className="borrower-account-list">
              {accounts.map((loan) => {
                const awaitingFunding = ['APPROVED', 'FUNDING'].includes(loan.status)
                const paid = Number(loan.paidAmount) || 0
                const amount = Number(loan.amount) || 0
                const remaining = Math.max(0, amount - paid)
                const progress = amount > 0 ? Math.min(100, Math.round((paid / amount) * 100)) : 0
                const fundingProgress = amount > 0
                  ? Math.min(100, Math.round((Number(loan.fundedAmount || 0) / amount) * 100))
                  : 0
                return (
                  <article className="borrower-account-card" key={loan._id}>
                    <div className="borrower-account-top">
                      <div><span className="section-eyebrow">Account {loan._id.slice(-8)}</span><h2>{loan.purpose}</h2></div>
                      <LoanStatus status={loan.status} />
                    </div>
                    <div className="borrower-account-values">
                      <div><span>Original principal</span><strong>{formatCurrency(amount)}</strong></div>
                      {awaitingFunding ? (
                        <>
                          <div><span>Funded so far</span><strong>{formatCurrency(loan.fundedAmount || 0)}</strong></div>
                          <div><span>Funding remaining</span><strong>{formatCurrency(loan.remainingAmount ?? amount)}</strong></div>
                        </>
                      ) : (
                        <>
                          <div><span>Principal repaid</span><strong>{formatCurrency(paid)}</strong></div>
                          <div><span>Remaining principal</span><strong>{formatCurrency(remaining)}</strong></div>
                          <div><span>Scheduled EMI</span><strong>{loan.emiAmount ? formatCurrency(loan.emiAmount) : 'Schedule pending'}</strong></div>
                          <div><span>Next EMI due</span><strong>{formatDate(loan.nextEmiDueDate)}</strong></div>
                        </>
                      )}
                    </div>
                    <div className="borrower-progress-track" role="progressbar" aria-label={`${loan.purpose} ${awaitingFunding ? 'funding' : 'repayment'} progress`} aria-valuenow={awaitingFunding ? fundingProgress : progress} aria-valuemin="0" aria-valuemax="100">
                      <span style={{ width: `${awaitingFunding ? fundingProgress : progress}%` }} />
                    </div>
                    <div className="borrower-account-bottom">
                      {awaitingFunding ? (
                        <>
                          <span>{fundingProgress}% funded · EMI schedule starts when funding is complete.</span>
                          <Link className="borrower-inline-link" to="/dashboard?section=applications">View application →</Link>
                        </>
                      ) : (
                        <>
                          <span>{progress}% of principal repaid · {loan.duration} months · {formatRepaymentFrequency(loan.repaymentFrequency)}</span>
                          <Link className="borrower-inline-link" to={`/loans/${loan._id}/repayments`}>View account →</Link>
                        </>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </>
    )
  }

  function renderRepayments() {
    const repayableLoans = loans.filter((loan) => ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID', 'DEFAULTED'].includes(loan.status))
    const fundingLoans = loans.filter((loan) => ['APPROVED', 'FUNDING'].includes(loan.status))
    return (
      <>
        <PageHeading eyebrow="Borrower repayment center" title={t.repayments} description="See your monthly EMI, upcoming due date, and payment history." />
        <section className="borrower-panel">
          {loansLoading ? <div className="borrower-skeleton-list" role="status" aria-label="Loading repayment accounts"><span /><span /></div> : repayableLoans.length === 0 && fundingLoans.length === 0 ? (
            <EmptyState title="No repayment accounts are ready">
              Approved loans will appear here while they are being funded. Monthly EMI payments are available after funding is complete.
            </EmptyState>
          ) : (
            <>
              {repayableLoans.length > 0 && <div className="borrower-repayment-list">
                {repayableLoans.map((loan) => (
                  <article className="borrower-repayment-card" key={loan._id}>
                    <div><LoanStatus status={loan.status} /><h2>{loan.purpose}</h2><p>{loan.duration} months · {formatRepaymentFrequency(loan.repaymentFrequency)}</p></div>
                    <div><span>Scheduled EMI</span><strong>{loan.emiAmount ? formatCurrency(loan.emiAmount) : 'Schedule pending'}</strong></div>
                    <div><span>Next EMI due</span><strong>{formatDate(loan.nextEmiDueDate)}</strong></div>
                    <Link className="button button-primary" to={`/loans/${loan._id}/repayments`}>{['COMPLETED', 'REPAID', 'DEFAULTED'].includes(loan.status) ? 'View repayment history →' : 'Open repayment details →'}</Link>
                  </article>
                ))}
              </div>}
              {fundingLoans.length > 0 && <div className="borrower-notice-card">
                <span aria-hidden="true">ⓘ</span>
                <p>{fundingLoans.length === 1 ? 'An approved loan is waiting for full funding.' : `${fundingLoans.length} approved loans are waiting for full funding.`} The exact EMI schedule and payment button will appear here once funding is complete.</p>
              </div>}
            </>
          )}
        </section>
        <section className="borrower-notice-card">
          <span aria-hidden="true">ⓘ</span>
          <p><strong>Test mode:</strong> EMI schedules, principal and interest allocation, wallet debits, lender credits, and transaction records are persisted in the database. No real money moves.</p>
        </section>
      </>
    )
  }

  async function previewDocument(document) {
    setDocumentError('')
    try {
      const { data } = await kycApi.getDocument(document._id)
      setDocumentPreview({
        url: URL.createObjectURL(data),
        mimeType: document.mimeType,
        name: document.type.replaceAll('_', ' ').toLowerCase(),
      })
    } catch (requestError) {
      setDocumentError(getApiErrorMessage(requestError, 'This private document could not be opened.'))
    }
  }

  function renderDocuments() {
    const documents = kycSummary?.documents || []
    return (
      <>
        <PageHeading eyebrow="Private account documents" title={t.documents} description="Your KYC uploads are served through authenticated, owner-only document routes." />
        <section className="borrower-panel">
          {kycLoading ? (
            <div className="borrower-skeleton-list" role="status" aria-label="Loading private documents"><span /><span /></div>
          ) : documents.length === 0 ? (
            <EmptyState title="No KYC documents uploaded yet" action={<Link className="button button-primary" to="/borrower/onboarding">Complete KYC</Link>}>
              Documents you upload during KYC will be listed here and remain private to you and authorized administrators.
            </EmptyState>
          ) : (
            <div className="borrower-document-list">
              {documents.map((document) => (
                <article className="borrower-document-row" key={document._id}>
                  <div>
                    <strong>{document.type.replaceAll('_', ' ').toLowerCase()}</strong>
                    <span>{document.status.toLowerCase()} · {document.mimeType === 'application/pdf' ? 'PDF' : 'Image'} · uploaded {formatDate(document.createdAt)}</span>
                  </div>
                  <button className="button button-outline" type="button" onClick={() => previewDocument(document)}>View securely</button>
                </article>
              ))}
            </div>
          )}
          {documentError && <AuthMessage>{documentError}</AuthMessage>}
        </section>
        {documentPreview && (
          <div className="borrower-document-preview-backdrop">
            <section className="borrower-document-preview" role="dialog" aria-modal="true" aria-labelledby="borrower-document-preview-title">
              <div className="borrower-panel-heading">
                <h2 id="borrower-document-preview-title">{documentPreview.name}</h2>
                <button className="button button-outline" type="button" onClick={() => setDocumentPreview(null)}>Close</button>
              </div>
              {documentPreview.mimeType === 'application/pdf' ? (
                <iframe title={`Private ${documentPreview.name}`} src={documentPreview.url} />
              ) : (
                <img alt={`Private ${documentPreview.name}`} src={documentPreview.url} />
              )}
            </section>
          </div>
        )}
      </>
    )
  }

  function renderNotifications() {
    return (
      <>
        <PageHeading eyebrow="Account activity" title={t.notifications} description="Persisted notifications for this signed-in account." action={<button className="button button-outline" type="button" onClick={() => navigateSection('overview')}>Back to overview</button>} />
        <section className="borrower-panel borrower-notifications-panel">
          {notificationsLoading ? <div className="borrower-skeleton-list" role="status" aria-label="Loading notifications"><span /><span /><span /></div> : notificationsError ? (
            <EmptyState title="Notifications are unavailable" action={<button className="button button-outline" type="button" onClick={() => navigateSection('overview')}>Return to overview</button>}>{notificationsError}</EmptyState>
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
        <section className="borrower-notice-card">
          <span aria-hidden="true">ⓘ</span>
          <p><strong>KYC status: {kycSummary?.status || user.kycStatus || 'NOT_STARTED'}.</strong> Personal and financial details are managed in your private KYC application. <Link to="/borrower/onboarding">Review or update your KYC details</Link>.</p>
        </section>
      </>
    )
  }

  const contentBySection = {
    overview: renderOverview,
    applications: renderApplications,
    account: renderAccount,
    repayments: renderRepayments,
    documents: renderDocuments,
    notifications: renderNotifications,
    transactions: renderTransactions,
    profile: renderProfile,
  }

  return (
    <main className="borrower-app" lang={language}>
      <header className="borrower-topbar">
        <Logo home />
        <div className="borrower-topbar-actions">
          {user.role?.toUpperCase() === 'BOTH' && <Link className="borrower-lender-link" to="/marketplace">Lender workspace ↗</Link>}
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
                  if (section.id === 'transactions') {
                    setTransactionsLoading(true)
                    setTransactionsError('')
                  }
                  navigateSection(section.id)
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
