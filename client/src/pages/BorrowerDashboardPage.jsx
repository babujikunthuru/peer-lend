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
import translateApiMessage from '../utils/translateApiMessage.js'
import { getApiErrorMessage, kycApi, loanApi, notificationApi, transactionApi } from '../services/api.js'
import './BorrowerDashboard.css'
import './BorrowerKyc.css'

const dateFormatter = new Intl.DateTimeFormat('te-IN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const sections = [
  { id: 'overview', icon: '⌂', label: 'సారాంశం' },
  { id: 'applications', icon: '▤', label: 'నా దరఖాస్తులు' },
  { id: 'account', icon: '◉', label: 'రుణ ఖాతా' },
  { id: 'repayments', icon: '↻', label: 'EMI & చెల్లింపులు' },
  { id: 'documents', icon: '▧', label: 'పత్రాలు' },
  { id: 'notifications', icon: '♧', label: 'నోటిఫికేషన్లు' },
  { id: 'transactions', icon: '↗', label: 'లావాదేవీలు' },
  { id: 'profile', icon: '◎', label: 'ప్రొఫైల్ & KYC' },
]

const sectionTitles = {
  overview: 'సారాంశం',
  applications: 'నా రుణ దరఖాస్తులు',
  account: 'నా రుణ ఖాతా',
  repayments: 'EMI & తిరిగి చెల్లింపులు',
  documents: 'పత్రాలు & ఒప్పందాలు',
  notifications: 'నోటిఫికేషన్లు',
  profile: 'ప్రొఫైల్ & KYC',
}

const loanStatusLabels = {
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
  FAILED: 'విఫలమైంది',
  REPAID: 'చెల్లించబడింది',
  DEFAULTED: 'ఎగవేత',
  MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
  REJECTED: 'తిరస్కరించబడింది',
}

const documentTypeLabels = {
  PAN_CARD: 'PAN కార్డు',
  AADHAAR_FRONT: 'ఆధార్ ముందు వైపు',
  AADHAAR_BACK: 'ఆధార్ వెనుక వైపు',
  ADDRESS_PROOF: 'చిరునామా రుజువు',
  SELFIE: 'సెల్ఫీ',
  SIGNATURE: 'సంతకం',
  INCOME_PROOF: 'ఆదాయ రుజువు',
  CANCELLED_CHEQUE: 'రద్దు చేసిన చెక్కు',
  LOAN_SUPPORT: 'రుణ సహాయక పత్రం',
}

function displayCorrectionFix(value) {
  const fix = String(value).replace(/^DOC:/, '').replace(/^SECTION:/, '')
  const sectionsByCode = {
    IDENTITY: 'గుర్తింపు',
    ADDRESS: 'చిరునామా',
    INCOME: 'ఆదాయం',
    BANK: 'బ్యాంక్',
    REFERENCES: 'సూచనలు',
  }
  return sectionsByCode[fix] || documentTypeLabels[fix] || 'సరిచేయాల్సిన అంశం'
}

function formatCurrency(value) {
  return formatINR(value)
}

function formatDate(value) {
  if (!value) return 'షెడ్యూల్ చేయలేదు'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'షెడ్యూల్ చేయలేదు' : dateFormatter.format(date)
}

function LoanStatus({ status }) {
  const normalized = normalizeLoanStatus(status)?.toLowerCase() || 'unknown'
  const label = loanStatusLabels[normalized.toUpperCase()] || 'స్థితి అందుబాటులో లేదు'
  return <span className={`loan-status status-${normalized}`}>{label}</span>
}

function ApplicationTimeline({ status, history = [] }) {
  const stages = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'REPAID']
  const loanStatus = normalizeLoanStatus(status)
  const statusHistory = Array.isArray(history)
    ? history.filter((entry) => entry && typeof entry === 'object')
    : []
  if (!loanStatus) return <p className="borrower-application-notice" role="status">రుణ స్థితి ఇంకా అందుబాటులో లేదు.</p>
  const normalized = loanStatus === 'PENDING' ? 'SUBMITTED'
    : ['COMPLETED', 'REPAID'].includes(loanStatus) ? 'REPAID'
      : loanStatus
  if (normalized === 'DRAFT') return <p className="borrower-application-notice">ముసాయిదా సేవ్ చేయబడింది · సమర్పించడానికి దరఖాస్తును కొనసాగించండి.</p>
  if (['REJECTED', 'MORE_INFO_REQUIRED', 'DEFAULTED'].includes(normalized)) {
    const label = normalized === 'REJECTED'
      ? 'దరఖాస్తు తిరస్కరించబడింది'
      : normalized === 'MORE_INFO_REQUIRED' ? 'చర్య అవసరం · దిద్దుబాటు కోసం తిరిగి పంపబడింది' : 'రుణం ఎగవేతగా గుర్తించబడింది'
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
      <ol className="borrower-application-timeline" aria-label={`దరఖాస్తు స్థితి: ${loanStatusLabels[normalized] || normalized}`}>
        {stages.slice(0, Math.max(activeIndex + 1, 1)).map((stage, index) => (
          <li className={index === activeIndex ? 'is-current' : 'is-complete'} key={stage}>{loanStatusLabels[stage] || stage}</li>
        ))}
      </ol>
      {statusHistory.length > 0 && <StatusHistory history={statusHistory} />}
    </>
  )
}

function StatusHistory({ history }) {
  return (
    <details className="borrower-application-history">
      <summary>దరఖాస్తు చరిత్ర ({history.length} నవీకరణలు)</summary>
      <ol>
        {[...history].reverse().map((entry, index) => (
          <li key={`${entry.createdAt || entry.toStatus}-${index}`}>
            <strong>{loanStatusLabels[entry.toStatus] || 'నవీకరించబడింది'}</strong>
            <time dateTime={entry.createdAt}>{entry.createdAt ? new Date(entry.createdAt).toLocaleString('te-IN') : 'సమయం అందుబాటులో లేదు'}</time>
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
  const t = {
    dashboard: 'రుణగ్రహీత డాష్‌బోర్డ్',
    welcome: 'మీ రుణ ప్రయాణాన్ని స్పష్టంగా తెలుసుకోండి.',
    apply: 'రుణం కోసం దరఖాస్తు చేయండి',
    applications: sectionTitles.applications,
    account: sectionTitles.account,
    repayments: sectionTitles.repayments,
    documents: sectionTitles.documents,
    notifications: sectionTitles.notifications,
    profile: sectionTitles.profile,
  }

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
          throw new TypeError('సర్వర్ నుంచి KYC ధృవీకరణకు సంబంధించిన పూర్తి వివరాలు అందలేదు.')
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
        requestError instanceof TypeError ? requestError.message : 'మీ రుణ రికార్డులను లోడ్ చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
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
            requestError instanceof TypeError ? requestError.message : 'మీ రుణ రికార్డులను లోడ్ చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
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
            'నోటిఫికేషన్లు తాత్కాలికంగా అందుబాటులో లేవు.',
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
        if (active) setTransactionsError(getApiErrorMessage(requestError, 'లావాదేవీలు తాత్కాలికంగా అందుబాటులో లేవు.'))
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
            message: getApiErrorMessage(requestError, 'తిరిగి చెల్లింపు షెడ్యూల్‌ను లోడ్ చేయలేకపోయాం.'),
          })
        }
      })

    return () => { active = false }
  }, [activeLoan?._id, repayableStatus])

  function handleLogout() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'మీరు లాగ్ అవుట్ అయ్యారు.' } })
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
        'ఈ నోటిఫికేషన్‌ను నవీకరించలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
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
      ['ఈమెయిల్, మొబైల్ ధృవీకరించబడ్డాయి', contactVerification.emailVerified && contactVerification.phoneVerified],
      ['వ్యక్తిగత వివరాలు, చిరునామాలు', Boolean(kycSummary?.personal?.dateOfBirth && kycSummary.personal.currentAddress?.line1)],
      ['గుర్తింపు పత్రాలు', Boolean(
        kycSummary?.identity?.panMasked
        && kycSummary.identity.aadhaarLast4
        && ['PAN_CARD', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'ADDRESS_PROOF', 'SELFIE', 'SIGNATURE']
          .every((type) => documentTypes.has(type)),
      )],
      ['ఉద్యోగం, ఆదాయ రుజువు', Boolean(kycSummary?.employment?.monthlyIncome && documentTypes.has('INCOME_PROOF'))],
      ['బ్యాంక్ వివరాలు, రద్దు చేసిన చెక్కు', Boolean(kycSummary?.bank?.accountNumberMasked && kycSummary.bank.ifsc && documentTypes.has('CANCELLED_CHEQUE'))],
      ['సూచనలు, ప్రకటనలు', Boolean(kycSummary?.references?.length === 2 && kycSummary.declarations?.declaredAt)],
    ]
    const recentLoans = [...loans]
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
      .slice(0, 3)
    const trackerLoan = activeLoan || recentLoans[0]
    const trustLoan = activeLoan || loans.find((loan) => loan.riskScore != null) || null
    const loanStages = ['దరఖాస్తు', 'ధృవీకరణ', 'నిధులు సమకూరాయి', 'తిరిగి చెల్లింపు']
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
            <h1>{firstName ? `${firstName}, ` : ''}నమస్కారం.</h1>
            <p>{t.welcome}</p>
            <div className="borrower-welcome-actions">
              {createRequestLink}
              <button className="button button-outline borrower-button-light" type="button" onClick={() => navigateSection('applications')}>
                        నా దరఖాస్తులు చూడండి
              </button>
            </div>
          </div>
          <div className="borrower-welcome-decoration" aria-hidden="true">
            <span className="borrower-orbit borrower-orbit-one" />
            <span className="borrower-orbit borrower-orbit-two" />
            <span className="borrower-orbit-center">P</span>
          </div>
        </section>

        <section className={`borrower-kyc-banner${kycSummary?.status === 'VERIFIED' ? ' is-verified' : ''}`} aria-label="KYC ధృవీకరణ స్థితి">
          <div>
            <span className="section-eyebrow">గుర్తింపు ధృవీకరణ</span>
            <strong>{kycLoading ? 'KYC స్థితిని తనిఖీ చేస్తోంది…' : `KYC స్థితి: ${loanStatusLabels[kycSummary?.status] || 'ప్రారంభించలేదు'}`}</strong>
            <p>{kycSummary?.status === 'VERIFIED'
              ? 'ధృవీకరించిన మీ ప్రొఫైల్ రుణ దరఖాస్తుకు సిద్ధంగా ఉంది.'
              : kycSummary?.status === 'SUBMITTED' || kycSummary?.status === 'UNDER_REVIEW'
                ? 'మీ KYC సమీక్షలో ఉంది. సమీక్ష కొనసాగుతుండగా రుణ అభ్యర్థన సమర్పించవచ్చు; నిర్వాహక ఆమోదానికి ధృవీకరించిన KYC అవసరం.'
                : kycSummary?.reviewReason || 'మొదటి రుణానికి దరఖాస్తు చేసే ముందు గుర్తింపు ధృవీకరణ పూర్తి చేయండి.'}</p>
            {kycError && <p role="alert">{kycError}</p>}
            {kycSummary?.requiredFixes?.length > 0 && <ul>{kycSummary.requiredFixes.map((item) => <li key={item}>{displayCorrectionFix(item)}</li>)}</ul>}
            <ul className="borrower-kyc-checklist" aria-label="KYC పూర్తి స్థితి జాబితా">
              {kycChecklist.map(([label, complete]) => (
                <li className={complete ? 'is-complete' : ''} key={label}>
                  <span aria-hidden="true">{complete ? '✓' : '○'}</span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
          {kycSummary?.status === 'VERIFIED' ? (
            <Link className="button button-primary" to="/loans/new">రుణం కోసం దరఖాస్తు చేయండి</Link>
          ) : ['SUBMITTED', 'UNDER_REVIEW'].includes(kycSummary?.status) ? (
            <div className="borrower-welcome-actions">
              <Link className="button button-outline" to="/borrower/onboarding">KYC సమీక్షలో ఉంది · KYC చూడండి</Link>
              <Link className="button button-primary" to="/loans/new">రుణం కోసం దరఖాస్తు చేయండి</Link>
            </div>
          ) : (
            <Link className="button button-primary" to="/borrower/onboarding">KYC పూర్తి చేయండి</Link>
          )}
        </section>

        <div className="role-dashboard-two-col borrower-dashboard-loan-row">
          <Card as="section" className="role-dashboard-panel borrower-active-loan-card">
            <div className="role-dashboard-section-heading">
              <div><p className="section-eyebrow">రుణ ఖాతా</p><h2>క్రియాశీల రుణం</h2></div>
              {activeLoan && <Badge value={activeLoan.status} />}
            </div>
            {loansLoading ? <p role="status">మీ రుణ ఖాతా లోడ్ అవుతోంది…</p> : activeLoan ? (
              <>
                <p className="borrower-loan-id">
                  రుణ ID · {activeLoan._id.slice(-8)}
                  {activeLoan.applicationNumber && ` · ${activeLoan.applicationNumber}`}
                </p>
                <strong className="borrower-loan-amount">{formatCurrency(activeLoan.amount)}</strong>
                <div className="borrower-loan-repaid-line">
                  <span>{formatCurrency(repaidTotal)} చెల్లించారు</span>
                  <span>{formatCurrency(repaymentTotal)} మొత్తంలో</span>
                </div>
                <ProgressBar value={repaymentProgress} label="రుణ తిరిగి చెల్లింపు పురోగతి" />
                <div className="borrower-dashboard-loan-facts">
                  <div><span>తదుపరి EMI</span><strong>{activeLoan.nextEmiAmount ? formatCurrency(activeLoan.nextEmiAmount) : 'షెడ్యూల్ చేయలేదు'}</strong></div>
                  <div><span>గడువు తేదీ</span><strong>{formatDate(activeLoan.nextEmiDueDate)}</strong></div>
                  <div><span>వడ్డీ రేటు</span><strong>{Number(activeLoan.interestRate ?? activeLoan.preferredInterestRate ?? 0).toFixed(2)}% వార్షికం</strong></div>
                  <div>
                    <span>మిగిలిన కాలవ్యవధి</span>
                    <strong>{repaymentSchedule.length ? `${unpaidInstallments} వాయిదాలు` : repayableStatus ? 'షెడ్యూల్ అందుబాటులో లేదు' : 'నిధులు సమకూరిన తర్వాత ప్రారంభం'}</strong>
                  </div>
                </div>
                {repaymentScheduleError && <AuthMessage>{repaymentScheduleError}</AuthMessage>}
                <Link
                  className="ui-button ui-button--primary borrower-pay-emi"
                  to={repayableStatus ? `/loans/${activeLoan._id}/repayments` : '/borrower?section=repayments'}
                >
                  ఇప్పుడే EMI చెల్లించండి
                </Link>
              </>
            ) : (
              <div className="role-dashboard-empty">
                <p>ఇంకా క్రియాశీల రుణ ఖాతా అందుబాటులో లేదు.</p>
                <Link to="/loans/new">రుణం కోసం దరఖాస్తు చేయండి →</Link>
              </div>
            )}
          </Card>
          <Card as="section" className="role-dashboard-panel borrower-trust-card">
            <p className="section-eyebrow">ఖాతా స్థితి</p>
            <h2>విశ్వసనీయత స్కోరు</h2>
            <strong className="borrower-trust-score">{trustScore ?? '—'}</strong>
            <p>{trustScore == null ? 'ఇంకా రుణ రిస్క్ స్కోరు అందుబాటులో లేదు.' : 'సేవ్ చేసిన రుణ రిస్క్ అంచనా ఆధారంగా.'}</p>
            <Badge kind="grade" value={trustLoan?.riskGrade || 'UNRATED'} />
            <ProgressBar value={scoreProgress} label="300 నుంచి 900 వరకు రిస్క్ స్కోరు పురోగతి" />
            <span className={`borrower-kyc-trust${isKycVerified ? ' is-verified' : ''}`}>
              {isKycVerified ? 'KYC ధృవీకరించబడింది ✓' : `KYC ${loanStatusLabels[kycSummary?.status || user.kycStatus] || 'ప్రారంభించలేదు'}`}
            </span>
          </Card>
        </div>

        <Card as="section" className="role-dashboard-panel borrower-status-tracker">
          <div className="role-dashboard-section-heading">
          <div><p className="section-eyebrow">మీ తాజా అభ్యర్థన</p><h2>రుణ అభ్యర్థన స్థితి</h2></div>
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
          <ProgressBar value={stageIndex < 0 ? 0 : ((stageIndex + 1) / loanStages.length) * 100} label="రుణ అభ్యర్థన పురోగతి" />
          {trackerLoan?.status === 'REJECTED' && <p className="role-dashboard-note">ఈ అభ్యర్థన తిరస్కరించబడింది. నిర్వాహకుడు నమోదు చేసిన కారణాన్ని నా దరఖాస్తుల్లో చూడండి.</p>}
        </Card>

        <div className="role-dashboard-two-col borrower-dashboard-tools">
          <Card as="section" className="role-dashboard-panel">
            <div className="role-dashboard-section-heading">
              <div><p className="section-eyebrow">గడువు తేదీలు & చెల్లింపు స్థితి</p><h2>తిరిగి చెల్లింపు షెడ్యూల్</h2></div>
              {activeLoan && <Link to={`/loans/${activeLoan._id}/repayments`}>పూర్తి షెడ్యూల్ →</Link>}
            </div>
            {repaymentScheduleError && <AuthMessage>{repaymentScheduleError}</AuthMessage>}
            {repaymentScheduleLoading ? <p role="status">తిరిగి చెల్లింపు షెడ్యూల్ లోడ్ అవుతోంది…</p> : (
              <DataTable
                ariaLabel="రుణగ్రహీత తిరిగి చెల్లింపు షెడ్యూల్"
                columns={[
                  { key: 'dueDate', header: 'గడువు తేదీ', render: (item) => formatDate(item.dueDate) },
                  { key: 'amount', header: 'EMI', render: (item) => formatCurrency(item.amount) },
                  {
                    key: 'status',
                    header: 'స్థితి',
                    render: (item) => <Badge value={item.status === 'PAID' ? 'చెల్లించబడింది' : item.status === 'OVERDUE' ? 'గడువు దాటింది' : 'రాబోయేది'} />,
                  },
                ]}
                rows={repaymentSchedule}
                emptyMessage="ఈ ఖాతాకు తిరిగి చెల్లింపు షెడ్యూల్ ఇంకా అందుబాటులో లేదు."
              />
            )}
          </Card>
          <Card as="section" className="role-dashboard-panel borrower-emi-calculator">
            <div className="role-dashboard-section-heading">
              <div><p className="section-eyebrow">మీ నెలవారీ చెల్లింపును ప్లాన్ చేయండి</p><h2>EMI కాలిక్యులేటర్</h2></div>
            </div>
            <label>
              <span>రుణ మొత్తం <strong>{formatCurrency(calculatorAmount)}</strong></span>
              <input type="range" min="10000" max="500000" step="10000" value={calculatorAmount} onChange={(event) => setCalculatorAmount(Number(event.target.value))} />
            </label>
            <label>
              <span>వార్షిక వడ్డీ రేటు <strong>{calculatorRate}%</strong></span>
              <input type="range" min="8" max="24" step="0.25" value={calculatorRate} onChange={(event) => setCalculatorRate(Number(event.target.value))} />
            </label>
            <label>
              <span>కాలవ్యవధి <strong>{calculatorTenure} నెలలు</strong></span>
              <input type="range" min="3" max="36" step="1" value={calculatorTenure} onChange={(event) => setCalculatorTenure(Number(event.target.value))} />
            </label>
            <div className="borrower-emi-result">
              <span>అంచనా నెలవారీ EMI</span>
              <strong>{calculatorEmi == null ? '—' : formatCurrency(calculatorEmi)}</strong>
              <small>ఈ అంచనా సాధారణ తగ్గుతున్న బాకీ EMI సూత్రాన్ని ఉపయోగిస్తుంది.</small>
            </div>
          </Card>
        </div>
        <div className="borrower-summary-metrics" aria-label="రుణ ఖాతా సారాంశం">
          <span>{loansLoading ? 'దరఖాస్తులు లోడ్ అవుతున్నాయి…' : `${loans.length} రుణ దరఖాస్తులు`}</span>
          <span>{loansLoading ? '—' : `${activeLoans.length} క్రియాశీల ఖాతాలు`}</span>
          <span>{loansLoading ? '—' : `బాకీ అసలు ${formatCurrency(outstandingPrincipal)}`}</span>
          <span>{loansLoading ? '—' : `${completedLoans} పూర్తయిన రుణాలు`}</span>
        </div>

        {loansError && (
          <div className="borrower-panel borrower-load-error">
            <AuthMessage>{loansError}</AuthMessage>
            <button className="button button-outline" type="button" onClick={loadLoans}>రుణ రికార్డులను మళ్లీ లోడ్ చేయండి</button>
          </div>
        )}

        <div className="borrower-overview-grid">
          <section className="borrower-panel borrower-overview-activity">
            <div className="borrower-panel-heading">
              <div><p className="section-eyebrow">మీ ఖాతా నుంచి</p><h2>ఇటీవలి దరఖాస్తులు</h2></div>
              <button className="borrower-text-button" type="button" onClick={() => navigateSection('applications')}>అన్నీ చూడండి →</button>
            </div>
            {loansLoading ? (
              <div className="borrower-skeleton-list" role="status" aria-label="రుణ దరఖాస్తులు లోడ్ అవుతున్నాయి">
                <span /><span /><span />
              </div>
            ) : recentLoans.length === 0 ? (
              <EmptyState
                title="మీ దరఖాస్తులు ఇక్కడ కనిపిస్తాయి"
                action={createRequestLink}
              >
                రుణ అభ్యర్థనతో ప్రారంభించండి. దరఖాస్తు స్థితి మారినప్పుడు ఇక్కడ నవీకరించబడుతుంది.
              </EmptyState>
            ) : (
              <div className="borrower-recent-list">
                {recentLoans.map((loan) => (
                  <article className="borrower-recent-row" key={loan._id}>
                    <span className="borrower-row-mark" aria-hidden="true">↗</span>
                    <div><strong>{loan.purpose}</strong><span>సమర్పించిన తేదీ {formatDate(loan.createdAt)}</span></div>
                    <LoanStatus status={loan.status} />
                    <strong>{formatCurrency(loan.amount)}</strong>
                  </article>
                ))}
              </div>
            )}
          </section>
          <section className="borrower-panel borrower-status-panel">
            <div className="borrower-panel-heading">
              <div><p className="section-eyebrow">దరఖాస్తు ప్రక్రియ</p><h2>ప్రస్తుత స్థితి</h2></div>
            </div>
            {loansLoading ? <div className="borrower-loading-inline" role="status">మీ స్థితులు లోడ్ అవుతున్నాయి…</div> : loans.length === 0 ? (
              <p className="borrower-muted-copy">చూపించడానికి దరఖాస్తు స్థితి ఇంకా లేదు.</p>
            ) : (
              <ul className="borrower-status-list">
                {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'DEFAULTED', 'MORE_INFO_REQUIRED', 'REJECTED']
                  .filter((status) => statusCounts[status])
                  .map((status) => (
                    <li key={status}><span className={`borrower-status-dot borrower-dot-${status.toLowerCase()}`} /><span>{loanStatusLabels[status] || status}</span><strong>{statusCounts[status]}</strong></li>
                  ))}
              </ul>
            )}
          </section>
        </div>

        <section className="borrower-insight-banner">
          <span aria-hidden="true">ⓘ</span>
          <p>
            <strong>ఏవి అనుసంధానమై ఉన్నాయో, లేవో తెలుసుకోండి.</strong> పైన చూపిన రుణ మొత్తాలు, స్థితులు మీ PeerLend రికార్డుల నుంచి వచ్చాయి.
            క్రెడిట్ బ్యూరో, రుణ ఆఫర్ లేదా AI ఆమోద సేవ ఏదీ అనుసంధానించబడలేదు.
          </p>
        </section>
      </>
    )
  }

  function renderApplications() {
    return (
      <>
        <PageHeading eyebrow="మీ PeerLend రికార్డులు" title={t.applications} description="మీ ఖాతా నుంచి సమర్పించిన రుణ అభ్యర్థనలు, వాటి తాజా స్థితిని చూడండి." action={createRequestLink} />
        <section className="borrower-panel">
          <div className="borrower-filter-row">
            <label className="borrower-search">
              <span className="sr-only">దరఖాస్తులను వెతకండి</span>
              <span aria-hidden="true">⌕</span>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ఉద్దేశ్యం లేదా వివరణతో వెతకండి" />
            </label>
            <label className="borrower-filter-select">
              <span className="sr-only">స్థితి ఆధారంగా దరఖాస్తులను వడపోసండి</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="ALL">అన్ని స్థితులు</option>
                {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'DEFAULTED', 'MORE_INFO_REQUIRED', 'REJECTED'].map((status) => (
                  <option value={status} key={status}>{loanStatusLabels[status] || status}</option>
                ))}
              </select>
            </label>
            <button className="button button-outline" type="button" onClick={loadLoans} disabled={loansLoading}>
              {loansLoading ? 'తాజా చేస్తోంది…' : 'తాజా చేయండి'}
            </button>
          </div>
          {loansError && <AuthMessage>{loansError}</AuthMessage>}
          {loansLoading ? (
            <div className="borrower-skeleton-list" role="status" aria-label="దరఖాస్తులు లోడ్ అవుతున్నాయి"><span /><span /><span /></div>
          ) : loansError ? (
            <EmptyState title="దరఖాస్తులు అందుబాటులో లేవు" action={<button className="button button-outline" type="button" onClick={loadLoans}>మళ్లీ ప్రయత్నించండి</button>}>
              మీరు సేవ్ చేసిన దరఖాస్తుల్లో మార్పులు చేయలేదు. వాటిని లోడ్ చేయడానికి మళ్లీ ప్రయత్నించండి.
            </EmptyState>
          ) : filteredLoans.length === 0 ? (
            <EmptyState title={loans.length ? 'సరిపోలే దరఖాస్తులు లేవు' : 'ఇంకా దరఖాస్తులు లేవు'} action={loans.length ? (
              <button className="borrower-text-button" type="button" onClick={() => { setSearch(''); setStatusFilter('ALL') }}>ఫిల్టర్లను తొలగించండి</button>
            ) : createRequestLink}>
              {loans.length ? 'వేరే పదంతో లేదా స్థితి ఫిల్టర్‌తో వెతకండి.' : 'ప్రారంభించడానికి అభ్యర్థన సృష్టించండి. మీ అసలు దరఖాస్తు రికార్డులు ఇక్కడ కనిపిస్తాయి.'}
            </EmptyState>
          ) : (
            <div className="borrower-application-list">
              {filteredLoans.map((loan) => (
                <article className="borrower-application-card" key={loan._id}>
                  <div className="borrower-application-title">
                    <div><span className="section-eyebrow">{loan.applicationNumber || 'రుణ అభ్యర్థన'}</span><h2>{loan.purpose}</h2></div>
                    <LoanStatus status={loan.status} />
                  </div>
                  <p>{loan.description}</p>
                  <ApplicationTimeline status={loan.status} history={loan.statusHistory || []} />
                  {loan.rejectionReason && <p className="borrower-application-notice">{loan.rejectionReason}</p>}
                  {['APPROVED', 'FUNDING', 'FUNDED'].includes(loan.status) && (
                    <div className="borrower-funding-progress">
                      <div>
                        <span>నిధుల పురోగతి</span>
                        <strong>{formatCurrency(loan.fundedAmount || 0)} of {formatCurrency(loan.amount)}</strong>
                      </div>
                      <div
                        className="borrower-progress-track"
                        role="progressbar"
                        aria-label={`${loan.purpose} నిధుల పురోగతి`}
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
                    <span>కోరిన మొత్తం <strong>{formatCurrency(loan.amount)}</strong></span>
                    <span>{loan.duration} నెలలు</span>
                    <span>{formatRepaymentFrequency(loan.repaymentFrequency)}</span>
                    <span>APR {Number(loan.interestRate ?? loan.preferredInterestRate ?? 0).toFixed(2)}%</span>
                    <span>{loan.status === 'DRAFT' ? 'సృష్టించిన తేదీ' : 'సమర్పించిన తేదీ'} {formatDate(
                      (Array.isArray(loan.statusHistory)
                        ? loan.statusHistory.find((item) => item.toStatus === 'SUBMITTED')?.createdAt
                        : null) || loan.createdAt,
                    )}</span>
                  </div>
                  {loan.status === 'MORE_INFO_REQUIRED' && (
                    <div className="borrower-correction-banner" role="status">
                      <strong>సమీక్ష కొనసాగించడానికి చర్య అవసరం</strong>
                      <p>{loan.rejectionReason || 'పైన ఉన్న రుణదాత లేదా నిర్వాహకుడి గమనికలను చూసి మీ అభ్యర్థనను నవీకరించండి.'}</p>
                      {kycSummary?.status === 'RESUBMISSION_REQUIRED' ? (
                        <Link className="button button-primary" to="/borrower/onboarding">తిరిగి పంపిన KYC విభాగాలను సవరించండి / పత్రాలను మళ్లీ అప్‌లోడ్ చేయండి</Link>
                      ) : (
                        <Link className="button button-primary" to="/loans/new">సవరించి మళ్లీ సమర్పించండి</Link>
                      )}
                    </div>
                  )}
                  <details className="borrower-application-details">
                    <summary>దరఖాస్తు & KYC వివరాలు</summary>
                    <div className="borrower-application-details-grid">
                      <section>
                        <h3>అభ్యర్థన</h3>
                        <p>{({
                          EDUCATION: 'విద్య',
                          MEDICAL: 'వైద్యం',
                          BUSINESS: 'వ్యాపారం',
                          HOME_IMPROVEMENT: 'ఇంటి మెరుగుదల',
                          PERSONAL: 'వ్యక్తిగత అవసరాలు',
                          OTHER: 'ఇతర',
                        })[loan.purposeCategory] || 'ఉద్దేశ్యం పేర్కొనలేదు'} · {loan.duration} నెలలు · {formatRepaymentFrequency(loan.repaymentFrequency)}</p>
                        <p>కోరిన APR {Number(loan.preferredInterestRate || 0).toFixed(2)}%{loan.interestRate != null ? ` · ఆమోదించిన APR ${Number(loan.interestRate).toFixed(2)}%` : ''}</p>
                      </section>
                      <section>
                        <h3>KYC ప్రొఫైల్</h3>
                        <p>స్థితి: {loanStatusLabels[kycSummary?.status] || 'ప్రారంభించలేదు'}</p>
                        <p>{kycSummary?.personal?.currentAddress?.city || 'చిరునామా సేవ్ చేయలేదు'} · {({
                          SALARIED: 'జీతభత్య ఉద్యోగి',
                          SELF_EMPLOYED: 'స్వయం ఉపాధి',
                          BUSINESS: 'వ్యాపారం',
                          STUDENT: 'విద్యార్థి',
                          OTHER: 'ఇతర',
                        })[kycSummary?.employment?.type] || 'ఉద్యోగ వివరాలు సేవ్ చేయలేదు'}</p>
                        <p>నెలవారీ ఆదాయం {formatCurrency(Number(kycSummary?.employment?.monthlyIncome || 0) + Number(kycSummary?.employment?.otherMonthlyIncome || 0))}</p>
                      </section>
                      <section>
                        <h3>అప్‌లోడ్ చేసిన KYC పత్రాలు</h3>
                        {kycSummary?.documents?.length
                          ? <ul>{kycSummary.documents.map((document) => <li key={document._id}>{documentTypeLabels[document.type] || 'పత్రం'} · {loanStatusLabels[document.status] || 'తెలియని స్థితి'}</li>)}</ul>
                          : <p>KYC పత్రాల వివరాలు అందుబాటులో లేవు.</p>}
                      </section>
                    </div>
                  </details>
                  {['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'DEFAULTED'].includes(loan.status) && (
                    <Link className="borrower-inline-link" to={`/loans/${loan._id}/repayments`}>
                      {['COMPLETED', 'DEFAULTED'].includes(loan.status) ? 'తిరిగి చెల్లింపు చరిత్ర చూడండి →' : 'తిరిగి చెల్లింపులను నిర్వహించండి →'}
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
          eyebrow="మీ ఖాతా కార్యకలాపాలు"
          title="లావాదేవీలు"
          description="మీ PeerLend ఖాతాకు సంబంధించిన నిధుల జమ, తిరిగి చెల్లింపులు, వాపసులను చూడండి."
        />
        <section className="borrower-panel">
          {transactionsError && <AuthMessage>{transactionsError}</AuthMessage>}
          {transactionsLoading ? (
            <div className="borrower-loading-inline" role="status">మీ లావాదేవీలు లోడ్ అవుతున్నాయి…</div>
          ) : transactionsError ? (
            <EmptyState title="లావాదేవీలు అందుబాటులో లేవు" action={(
              <button
                className="button button-outline"
                type="button"
                onClick={() => {
                  setTransactionsLoading(true)
                  setTransactionsError('')
                  setTransactionRefresh((current) => current + 1)
                }}
              >
                మళ్లీ ప్రయత్నించండి
              </button>
            )}>
              మీ లావాదేవీ చరిత్రలో మార్పులు చేయలేదు.
            </EmptyState>
          ) : transactions.length === 0 ? (
            <EmptyState title="ఇంకా లావాదేవీలు లేవు">
              మీ నిధుల జమ, తిరిగి చెల్లింపు కార్యకలాపాలు అందుబాటులోకి వచ్చినప్పుడు ఇక్కడ కనిపిస్తాయి.
            </EmptyState>
          ) : (
            <div className="borrower-recent-list">
              {transactions.map((transaction) => (
                <article className="borrower-recent-row" key={transaction._id}>
                  <span className="borrower-row-mark" aria-hidden="true">↗</span>
                  <div>
                    <strong>{({
                      LOAN_FUNDING: 'రుణ నిధుల జమ',
                      REPAYMENT: 'తిరిగి చెల్లింపు',
                      REFUND: 'వాపసు',
                      WALLET_DEPOSIT: 'వాలెట్‌లో జమ',
                    })[transaction.type] || 'లావాదేవీ'}</strong>
                    <span>{formatDate(transaction.createdAt)} · {transaction.loan?.purpose || 'రుణ అభ్యర్థన'}</span>
                    <span>{transaction.reference || `లావాదేవీ ${transaction._id.slice(-8)}`}</span>
                  </div>
                  <span className={`loan-status status-${transaction.status.toLowerCase()}`}>{loanStatusLabels[transaction.status] || 'తెలియని స్థితి'}</span>
                  <strong>{formatCurrency(transaction.amount)}</strong>
                </article>
              ))}
            </div>
          )}
          <p className="borrower-muted-copy">PeerLend డెమో కార్యకలాపాల కోసం లావాదేవీ చరిత్ర చూపబడుతుంది. నిజమైన చెల్లింపులు ప్రాసెస్ చేయబడవు.</p>
        </section>
      </>
    )
  }

  function renderAccount() {
    const accounts = loans.filter((loan) => ['APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED', 'REPAID', 'DEFAULTED'].includes(loan.status))
    return (
      <>
        <PageHeading eyebrow="సేవ్ చేసిన రుణ రికార్డులు" title={t.account} description="ఆమోదించిన రుణానికి నిధుల సమకూర్పు, మీ EMI షెడ్యూల్, తిరిగి చెల్లింపు పురోగతిని గమనించండి." />
        <section className="borrower-panel">
          {loansLoading ? <div className="borrower-skeleton-list" role="status" aria-label="రుణ ఖాతాలు లోడ్ అవుతున్నాయి"><span /><span /><span /></div> : accounts.length === 0 ? (
            <EmptyState title="ఇంకా ఆమోదించిన రుణ ఖాతాలు లేవు">
              నిధులు సమకూరుతున్నప్పుడు ఆమోదించిన రుణాలు ఇక్కడ కనిపిస్తాయి. రుణానికి పూర్తిగా నిధులు సమకూరిన తర్వాత EMI, తిరిగి చెల్లింపు నియంత్రణలు అందుబాటులోకి వస్తాయి.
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
                      <div><span className="section-eyebrow">ఖాతా {loan._id.slice(-8)}</span><h2>{loan.purpose}</h2></div>
                      <LoanStatus status={loan.status} />
                    </div>
                    <div className="borrower-account-values">
                      <div><span>అసలు రుణ మొత్తం</span><strong>{formatCurrency(amount)}</strong></div>
                      {awaitingFunding ? (
                        <>
                          <div><span>ఇప్పటివరకు సమకూరిన నిధులు</span><strong>{formatCurrency(loan.fundedAmount || 0)}</strong></div>
                          <div><span>ఇంకా సమకూరాల్సిన నిధులు</span><strong>{formatCurrency(loan.remainingAmount ?? amount)}</strong></div>
                        </>
                      ) : (
                        <>
                          <div><span>చెల్లించిన అసలు</span><strong>{formatCurrency(paid)}</strong></div>
                          <div><span>మిగిలిన అసలు</span><strong>{formatCurrency(remaining)}</strong></div>
                          <div><span>షెడ్యూల్ చేసిన EMI</span><strong>{loan.emiAmount ? formatCurrency(loan.emiAmount) : 'షెడ్యూల్ పెండింగ్‌లో ఉంది'}</strong></div>
                          <div><span>తదుపరి EMI గడువు</span><strong>{formatDate(loan.nextEmiDueDate)}</strong></div>
                        </>
                      )}
                    </div>
                    <div className="borrower-progress-track" role="progressbar" aria-label={`${loan.purpose} ${awaitingFunding ? 'నిధుల సమకూర్పు' : 'తిరిగి చెల్లింపు'} పురోగతి`} aria-valuenow={awaitingFunding ? fundingProgress : progress} aria-valuemin="0" aria-valuemax="100">
                      <span style={{ width: `${awaitingFunding ? fundingProgress : progress}%` }} />
                    </div>
                    <div className="borrower-account-bottom">
                      {awaitingFunding ? (
                        <>
                          <span>{fundingProgress}% నిధులు సమకూరాయి · పూర్తిగా నిధులు సమకూరిన తర్వాత EMI షెడ్యూల్ ప్రారంభమవుతుంది.</span>
                          <Link className="borrower-inline-link" to="/dashboard?section=applications">దరఖాస్తు చూడండి →</Link>
                        </>
                      ) : (
                        <>
                          <span>అసలులో {progress}% చెల్లించారు · {loan.duration} నెలలు · {formatRepaymentFrequency(loan.repaymentFrequency)}</span>
                          <Link className="borrower-inline-link" to={`/loans/${loan._id}/repayments`}>ఖాతా చూడండి →</Link>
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
        <PageHeading eyebrow="రుణగ్రహీత తిరిగి చెల్లింపు కేంద్రం" title={t.repayments} description="మీ నెలవారీ EMI, రాబోయే గడువు తేదీ, చెల్లింపు చరిత్రను చూడండి." />
        <section className="borrower-panel">
          {loansLoading ? <div className="borrower-skeleton-list" role="status" aria-label="తిరిగి చెల్లింపు ఖాతాలు లోడ్ అవుతున్నాయి"><span /><span /></div> : repayableLoans.length === 0 && fundingLoans.length === 0 ? (
            <EmptyState title="తిరిగి చెల్లింపు ఖాతాలు సిద్ధంగా లేవు">
              నిధులు సమకూరుతున్నప్పుడు ఆమోదించిన రుణాలు ఇక్కడ కనిపిస్తాయి. నిధులు పూర్తిగా సమకూరిన తర్వాత నెలవారీ EMI చెల్లింపులు అందుబాటులోకి వస్తాయి.
            </EmptyState>
          ) : (
            <>
              {repayableLoans.length > 0 && <div className="borrower-repayment-list">
                {repayableLoans.map((loan) => (
                  <article className="borrower-repayment-card" key={loan._id}>
                    <div><LoanStatus status={loan.status} /><h2>{loan.purpose}</h2><p>{loan.duration} నెలలు · {formatRepaymentFrequency(loan.repaymentFrequency)}</p></div>
                    <div><span>షెడ్యూల్ చేసిన EMI</span><strong>{loan.emiAmount ? formatCurrency(loan.emiAmount) : 'షెడ్యూల్ పెండింగ్‌లో ఉంది'}</strong></div>
                    <div><span>తదుపరి EMI గడువు</span><strong>{formatDate(loan.nextEmiDueDate)}</strong></div>
                    <Link className="button button-primary" to={`/loans/${loan._id}/repayments`}>{['COMPLETED', 'REPAID', 'DEFAULTED'].includes(loan.status) ? 'తిరిగి చెల్లింపు చరిత్ర చూడండి →' : 'తిరిగి చెల్లింపు వివరాలు తెరవండి →'}</Link>
                  </article>
                ))}
              </div>}
              {fundingLoans.length > 0 && <div className="borrower-notice-card">
                <span aria-hidden="true">ⓘ</span>
                <p>{fundingLoans.length === 1 ? 'ఒక ఆమోదించిన రుణానికి పూర్తిస్థాయి నిధుల కోసం వేచి ఉంది.' : `${fundingLoans.length} ఆమోదించిన రుణాలు పూర్తిస్థాయి నిధుల కోసం వేచి ఉన్నాయి.`} నిధులు పూర్తయ్యాక ఖచ్చితమైన EMI షెడ్యూల్, చెల్లింపు బటన్ ఇక్కడ కనిపిస్తాయి.</p>
              </div>}
            </>
          )}
        </section>
        <section className="borrower-notice-card">
          <span aria-hidden="true">ⓘ</span>
          <p><strong>పరీక్ష మోడ్:</strong> EMI షెడ్యూల్‌లు, అసలు-వడ్డీ కేటాయింపు, వాలెట్ డెబిట్‌లు, రుణదాతలకు జమలు, లావాదేవీ రికార్డులు డేటాబేస్‌లో భద్రపరచబడతాయి. నిజమైన డబ్బు బదిలీ కాదు.</p>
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
        name: documentTypeLabels[document.type] || 'పత్రం',
      })
    } catch (requestError) {
      setDocumentError(getApiErrorMessage(requestError, 'ఈ ప్రైవేట్ పత్రాన్ని తెరవలేకపోయాం.'))
    }
  }

  function renderDocuments() {
    const documents = kycSummary?.documents || []
    return (
      <>
        <PageHeading eyebrow="ప్రైవేట్ ఖాతా పత్రాలు" title={t.documents} description="మీ KYC అప్‌లోడ్‌లు ధృవీకరించిన, యజమానికి మాత్రమే అందుబాటులో ఉండే మార్గాల ద్వారా చూపబడతాయి." />
        <section className="borrower-panel">
          {kycLoading ? (
            <div className="borrower-skeleton-list" role="status" aria-label="ప్రైవేట్ పత్రాలు లోడ్ అవుతున్నాయి"><span /><span /></div>
          ) : documents.length === 0 ? (
            <EmptyState title="ఇంకా KYC పత్రాలు అప్‌లోడ్ చేయలేదు" action={<Link className="button button-primary" to="/borrower/onboarding">KYC పూర్తి చేయండి</Link>}>
              KYC సమయంలో మీరు అప్‌లోడ్ చేసే పత్రాలు ఇక్కడ జాబితా చేయబడతాయి; మీకు, అనుమతి ఉన్న నిర్వాహకులకు మాత్రమే కనిపిస్తాయి.
            </EmptyState>
          ) : (
            <div className="borrower-document-list">
              {documents.map((document) => (
                <article className="borrower-document-row" key={document._id}>
                  <div>
                    <strong>{documentTypeLabels[document.type] || 'పత్రం'}</strong>
                    <span>{loanStatusLabels[document.status] || document.status.toLowerCase()} · {document.mimeType === 'application/pdf' ? 'PDF' : 'చిత్రం'} · అప్‌లోడ్ తేదీ {formatDate(document.createdAt)}</span>
                  </div>
                  <button className="button button-outline" type="button" onClick={() => previewDocument(document)}>సురక్షితంగా చూడండి</button>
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
                <button className="button button-outline" type="button" onClick={() => setDocumentPreview(null)}>మూసివేయండి</button>
              </div>
              {documentPreview.mimeType === 'application/pdf' ? (
                <iframe title={`ప్రైవేట్ ${documentPreview.name}`} src={documentPreview.url} />
              ) : (
                <img alt={`ప్రైవేట్ ${documentPreview.name}`} src={documentPreview.url} />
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
        <PageHeading eyebrow="ఖాతా కార్యకలాపాలు" title={t.notifications} description="ఈ సైన్-ఇన్ ఖాతా కోసం భద్రపరచిన నోటిఫికేషన్లు." action={<button className="button button-outline" type="button" onClick={() => navigateSection('overview')}>సారాంశానికి తిరిగి వెళ్లండి</button>} />
        <section className="borrower-panel borrower-notifications-panel">
          {notificationsLoading ? <div className="borrower-skeleton-list" role="status" aria-label="నోటిఫికేషన్లు లోడ్ అవుతున్నాయి"><span /><span /><span /></div> : notificationsError ? (
            <EmptyState title="నోటిఫికేషన్లు అందుబాటులో లేవు" action={<button className="button button-outline" type="button" onClick={() => navigateSection('overview')}>సారాంశానికి తిరిగి వెళ్లండి</button>}>{notificationsError}</EmptyState>
          ) : notifications.length === 0 ? (
            <EmptyState title="మీరు అన్ని నోటిఫికేషన్లు చూశారు">కొత్తగా సేవ్ చేసిన రుణ, ఖాతా నోటిఫికేషన్లు అందుబాటులోకి వచ్చినప్పుడు ఇక్కడ కనిపిస్తాయి.</EmptyState>
          ) : (
            <ul className="borrower-notification-list">
              {notifications.map((notification) => (
                <li key={notification._id} className={notification.isRead ? 'is-read' : ''}>
                  <span className="borrower-notification-dot" aria-hidden="true" />
                  <div><strong>{translateApiMessage(notification.title)}</strong><p>{translateApiMessage(notification.message)}</p><time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time></div>
                  <button className="borrower-text-button" type="button" onClick={() => markNotificationRead(notification)} disabled={notification.isRead}>{notification.isRead ? 'చదివారు' : 'చదివినట్లు గుర్తించండి'}</button>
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
        <PageHeading eyebrow="మీ ఖాతా" title={t.profile} description="మీ ప్రస్తుత ప్రొఫైల్ వివరాలు సైన్-ఇన్ చేసిన ఖాతా నుంచి తీసుకోబడ్డాయి." />
        <section className="borrower-panel borrower-profile-card">
          <div className="borrower-profile-avatar" aria-hidden="true">{user.name.trim().charAt(0).toUpperCase()}</div>
          <div className="borrower-profile-details">
            <div><span>పూర్తి పేరు</span><strong>{user.name}</strong></div>
            <div><span>ఈమెయిల్ చిరునామా</span><strong>{user.email}</strong></div>
            <div><span>ఖాతా పాత్ర</span><strong>{user.role?.toUpperCase() === 'BOTH' ? 'రుణగ్రహీత & రుణదాత' : user.role?.toUpperCase() === 'BORROWER' ? 'రుణగ్రహీత' : user.role?.toUpperCase() === 'LENDER' ? 'రుణదాత' : user.role}</strong></div>
            <div><span>ఫోన్ నంబర్</span><strong>{user.phone || 'అందించలేదు'}</strong></div>
          </div>
        </section>
        <section className="borrower-notice-card">
          <span aria-hidden="true">ⓘ</span>
          <p><strong>KYC స్థితి: {loanStatusLabels[kycSummary?.status || user.kycStatus] || 'ప్రారంభించలేదు'}.</strong> వ్యక్తిగత, ఆర్థిక వివరాలు మీ ప్రైవేట్ KYC దరఖాస్తులో నిర్వహించబడతాయి. <Link to="/borrower/onboarding">మీ KYC వివరాలను సమీక్షించండి లేదా నవీకరించండి</Link>.</p>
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
    <main className="borrower-app" lang="te">
      <header className="borrower-topbar">
        <Logo home />
        <div className="borrower-topbar-actions">
          {user.role?.toUpperCase() === 'BOTH' && <Link className="borrower-lender-link" to="/marketplace">రుణదాత కార్యస్థలం ↗</Link>}
          <NotificationBell />
          <span className="borrower-user-name">{user.name}</span>
          <button className="button dashboard-logout" type="button" onClick={handleLogout}>లాగ్ అవుట్</button>
        </div>
      </header>

      <div className="borrower-workspace">
        <aside className="borrower-sidebar" aria-label="రుణగ్రహీత కార్యస్థలం">
          <div className="borrower-sidebar-intro"><span className="section-eyebrow">మీ కార్యస్థలం</span><strong>రుణగ్రహీత</strong></div>
          <nav className="borrower-sidebar-nav" aria-label="రుణగ్రహీత విభాగాలు">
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
                <span>{section.label}</span>
              </button>
            ))}
            <Link className="borrower-sidebar-link borrower-apply-link" to="/loans/new"><span className="borrower-sidebar-icon" aria-hidden="true">＋</span><span>రుణం కోసం దరఖాస్తు చేయండి</span></Link>
          </nav>
          <div className="borrower-sidebar-safety"><span aria-hidden="true">⌑</span><p>మీ పాస్‌వర్డ్ లేదా OTP ఎవరితోనూ పంచుకోవద్దు. సందేశంలో PeerLend వాటిని అడగదు.</p></div>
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
