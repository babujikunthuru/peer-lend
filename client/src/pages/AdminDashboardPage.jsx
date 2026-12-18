import { Fragment, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AdminApprovalQueue from '../components/AdminApprovalQueue.jsx'
import { Badge, Card, DataTable, ProgressBar, StatCard } from '../components/DashboardPrimitives.jsx'
import { BarChart } from '../components/DashboardCharts.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { adminApi, getApiErrorMessage } from '../services/api.js'
import AdminKycReview from '../components/AdminKycReview.jsx'
import formatINR from '../utils/formatCurrency.js'
import createMonthlySeries from '../utils/monthlyChartData.js'
import translateApiMessage from '../utils/translateApiMessage.js'
import './AdminDashboardPage.css'

const sections = ['Overview', 'Lenders', 'Borrowers', 'KYC Review', 'Loans', 'Withdrawals', 'Transactions', 'Disputes', 'Audit log', 'Settings']
const sectionLabels = {
  Overview: 'అవలోకనం',
  Lenders: 'రుణదాతలు',
  Borrowers: 'రుణగ్రహీతలు',
  'KYC Review': 'KYC సమీక్ష',
  Loans: 'రుణాలు',
  Withdrawals: 'విత్‌డ్రాయల్‌లు',
  Transactions: 'లావాదేవీలు',
  Disputes: 'వివాదాలు',
  'Audit log': 'ఆడిట్ లాగ్',
  Settings: 'సెట్టింగ్‌లు',
}
const statusLabels = {
  ACTIVE: 'క్రియాశీలం',
  APPROVED: 'ఆమోదించబడింది',
  COMPLETED: 'పూర్తయింది',
  DEFAULTED: 'డిఫాల్ట్',
  DISMISSED: 'కొట్టివేయబడింది',
  FAILED: 'విఫలమైంది',
  FUNDED: 'నిధులు అందించబడ్డాయి',
  IN_REVIEW: 'సమీక్షలో ఉంది',
  MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
  NOT_STARTED: 'ప్రారంభించలేదు',
  NOT_SUBMITTED: 'సమర్పించలేదు',
  OPEN: 'తెరిచి ఉంది',
  OVERDUE: 'గడువు దాటింది',
  PENDING: 'పెండింగ్‌లో ఉంది',
  REJECTED: 'తిరస్కరించబడింది',
  RESOLVED: 'పరిష్కరించబడింది',
  RESUBMISSION_REQUIRED: 'మళ్లీ సమర్పించాలి',
  SUBMITTED: 'సమర్పించబడింది',
  SUSPENDED: 'సస్పెండ్ చేయబడింది',
  UNDER_REVIEW: 'సమీక్షలో ఉంది',
  VERIFIED: 'ధృవీకరించబడింది',
  FUNDING: 'నిధుల పంపిణీ',
  REPAYMENT: 'తిరిగి చెల్లింపు',
  REPAYMENT_RECEIVED: 'అందిన తిరిగి చెల్లింపు',
  INTEREST: 'వడ్డీ',
  DISBURSEMENT: 'రుణ పంపిణీ',
  DEPOSIT: 'డిపాజిట్',
  WITHDRAWAL: 'విత్‌డ్రాయల్',
  REFUND: 'రీఫండ్',
  PLATFORM_FEE: 'ప్లాట్‌ఫారమ్ ఫీజు',
  CREATED: 'సృష్టించబడింది',
  NOT_VERIFIED: 'ధృవీకరించబడలేదు',
  NEEDS_CORRECTION: 'సవరణ అవసరం',
}
const roleLabel = (value) => ({
  ADMIN: 'నిర్వాహకుడు',
  BORROWER: 'రుణగ్రహీత',
  LENDER: 'రుణదాత',
  SYSTEM: 'వ్యవస్థ',
}[value] || 'ఇతర పాత్ర')
const auditActionLabels = {
  BORROWER_BLOCK: 'రుణగ్రహీత ఖాతా నిరోధించబడింది',
  BORROWER_UNBLOCK: 'రుణగ్రహీత ఖాతా నిరోధం తొలగించబడింది',
  BORROWER_BLOCKED: 'రుణగ్రహీత ఖాతా నిరోధించబడింది',
  BORROWER_UNBLOCKED: 'రుణగ్రహీత ఖాతా నిరోధం తొలగించబడింది',
  DISPUTE_DISMISSED: 'వివాదం కొట్టివేయబడింది',
  DISPUTE_IN_REVIEW: 'వివాదం సమీక్షలో ఉంది',
  DISPUTE_RESOLVED: 'వివాదం పరిష్కరించబడింది',
  KYC_DOCUMENT_APPROVEDD: 'KYC పత్రం ఆమోదించబడింది',
  KYC_DOCUMENT_REJECTEDD: 'KYC పత్రం తిరస్కరించబడింది',
  KYC_REJECTED: 'KYC తిరస్కరించబడింది',
  KYC_RESUBMISSION_REQUIRED: 'KYC మళ్లీ సమర్పించాల్సి ఉంది',
  KYC_UNDER_REVIEW: 'KYC సమీక్షలో ఉంది',
  KYC_VERIFIED: 'KYC ధృవీకరించబడింది',
  LENDER_ACTIVATED: 'రుణదాత ఖాతా క్రియాశీలం చేయబడింది',
  LENDER_CREATED: 'రుణదాత ఖాతా సృష్టించబడింది',
  LENDER_DELETED: 'రుణదాత ఖాతా తొలగించబడింది',
  LENDER_LOAN_REJECT: 'రుణదాత రుణ అభ్యర్థనను తిరస్కరించారు',
  LENDER_LOAN_RETURN: 'రుణదాత రుణ అభ్యర్థనను సవరణ కోసం తిరిగి పంపారు',
  LENDER_LOAN_SUBMIT: 'రుణదాత సమీక్షను సమర్పించారు',
  LENDER_PASSWORD_RESET: 'రుణదాత పాస్‌వర్డ్ రీసెట్ చేయబడింది',
  LENDER_SUSPENDED: 'రుణదాత ఖాతా సస్పెండ్ చేయబడింది',
  LOAN_APPROVE: 'రుణం ఆమోదించబడింది',
  LOAN_APPROVED: 'రుణం ఆమోదించబడింది',
  LOAN_MORE_INFO: 'రుణానికి మరింత సమాచారం కోరబడింది',
  LOAN_REJECT: 'రుణం తిరస్కరించబడింది',
  LOAN_REJECTED: 'రుణం తిరస్కరించబడింది',
  PLATFORM_SETTINGS_UPDATED: 'ప్లాట్‌ఫారమ్ సెట్టింగ్‌లు నవీకరించబడ్డాయి',
  WITHDRAWAL_APPROVED: 'విత్‌డ్రాయల్ ఆమోదించబడింది',
  WITHDRAWAL_REJECTED: 'విత్‌డ్రాయల్ తిరస్కరించబడింది',
}
const auditTargetLabels = {
  Dispute: 'వివాదం',
  KycApplication: 'KYC దరఖాస్తు',
  KycDocument: 'KYC పత్రం',
  Loan: 'రుణం',
  PlatformSettings: 'ప్లాట్‌ఫారమ్ సెట్టింగ్‌లు',
  User: 'వినియోగదారు',
}
const kycDocumentLabels = {
  AADHAAR_BACK: 'ఆధార్ వెనుక వైపు',
  AADHAAR_FRONT: 'ఆధార్ ముందు వైపు',
  ADDRESS_PROOF: 'చిరునామా రుజువు',
  CANCELLED_CHEQUE: 'రద్దు చేసిన చెక్కు',
  INCOME_PROOF: 'ఆదాయ రుజువు',
  LOAN_SUPPORT: 'రుణ సహాయక పత్రం',
  PAN_CARD: 'PAN కార్డు',
  SELFIE: 'సెల్ఫీ',
  SIGNATURE: 'సంతకం',
}
const checklistSectionLabels = {
  ADDRESS: 'చిరునామా',
  BANK: 'బ్యాంక్',
  IDENTITY: 'గుర్తింపు',
  INCOME: 'ఆదాయం',
  REFERENCES: 'రిఫరెన్స్‌లు',
}
const statusLabel = (value) => statusLabels[value] || 'తెలియని స్థితి'
const money = formatINR

function AdminDashboardPage() {
  const { user, logout } = useAuth()
  const [section, setSection] = useState('Overview')
  const [overview, setOverview] = useState(null)
  const [lenders, setLenders] = useState([])
  const [borrowers, setBorrowers] = useState([])
  const [loans, setLoans] = useState([])
  const [kycApplications, setKycApplications] = useState([])
  const [transactions, setTransactions] = useState([])
  const [withdrawals, setWithdrawals] = useState([])
  const [disputes, setDisputes] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [transactionFilters, setTransactionFilters] = useState({ type: 'ALL', status: 'ALL', from: '', to: '' })
  const [transactionSearch, setTransactionSearch] = useState('')
  const [transactionUserSearch, setTransactionUserSearch] = useState('')
  const [transactionPagination, setTransactionPagination] = useState({ page: 1, total: 0, totalPages: 0 })
  const [interestRates, setInterestRates] = useState({})
  const [loanReviewReasons, setLoanReviewReasons] = useState({})
  const [kycApplicationToReview, setKycApplicationToReview] = useState('')
  const [activityTarget, setActivityTarget] = useState(null)
  const [search, setSearch] = useState('')
  const [lenderStatus, setLenderStatus] = useState('ALL')
  const [loanStatus, setLoanStatus] = useState('ALL')
  const [disputeStatus, setDisputeStatus] = useState('OPEN')
  const [lenderForm, setLenderForm] = useState({ name: '', email: '', phone: '', password: '' })
  const [showInitialPassword, setShowInitialPassword] = useState(false)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [platformSettings, setPlatformSettings] = useState(null)
  const [settingsLoading, setSettingsLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    try {
      const [overviewResult, lenderResult, borrowerResult, loanResult, kycResult, auditResult, withdrawalResult, settingsResult] = await Promise.all([
        adminApi.getOverview(),
        adminApi.getLenders(),
        adminApi.getBorrowers(),
        adminApi.getLoans(),
        adminApi.getKycApplications(),
        adminApi.getAuditLogs(),
        adminApi.getWithdrawals(),
        adminApi.getSettings(),
      ])
      setOverview(overviewResult.data.data)
      setLenders(lenderResult.data.data.lenders)
      setBorrowers(borrowerResult.data.data.borrowers)
      setLoans(loanResult.data.data.loans)
      setKycApplications(kycResult.data.data.applications)
      setAuditLogs(auditResult.data.data.logs)
      setWithdrawals(withdrawalResult.data.data.withdrawals)
      setPlatformSettings(settingsResult.data.data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'నిర్వాహక కార్యస్థలాన్ని లోడ్ చేయలేకపోయాం.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([
      adminApi.getOverview(),
      adminApi.getLenders(),
      adminApi.getBorrowers(),
      adminApi.getLoans(),
      adminApi.getKycApplications(),
      adminApi.getAuditLogs(),
      adminApi.getWithdrawals(),
      adminApi.getSettings(),
    ])
      .then(([overviewResult, lenderResult, borrowerResult, loanResult, kycResult, auditResult, withdrawalResult, settingsResult]) => {
        if (!active) return
        setOverview(overviewResult.data.data)
        setLenders(lenderResult.data.data.lenders)
        setBorrowers(borrowerResult.data.data.borrowers)
        setLoans(loanResult.data.data.loans)
        setKycApplications(kycResult.data.data.applications)
        setAuditLogs(auditResult.data.data.logs)
        setWithdrawals(withdrawalResult.data.data.withdrawals)
        setPlatformSettings(settingsResult.data.data)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'నిర్వాహక కార్యస్థలాన్ని లోడ్ చేయలేకపోయాం.'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    let active = true
    adminApi.getTransactions({
      ...transactionFilters,
      search: transactionSearch,
      user: transactionUserSearch,
      page: transactionPagination.page,
      limit: 10,
    })
      .then(({ data }) => {
        if (!active) return
        setTransactions(data.data.transactions)
        setTransactionPagination(data.data.pagination)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'లావాదేవీలను లోడ్ చేయలేకపోయాం.'))
      })
    return () => { active = false }
  }, [transactionFilters, transactionSearch, transactionUserSearch, transactionPagination.page])
  useEffect(() => {
    if (section !== 'Settings') return undefined
    let active = true
    adminApi.getSettings()
      .then(({ data }) => { if (active) setPlatformSettings(data.data) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'ప్లాట్‌ఫారమ్ సెట్టింగ్‌లను లోడ్ చేయలేకపోయాం.')) })
      .finally(() => { if (active) setSettingsLoading(false) })
    return () => { active = false }
  }, [section])
  useEffect(() => {
    if (section !== 'Disputes') return undefined
    let active = true
    adminApi.getDisputes({ status: disputeStatus })
      .then(({ data }) => { if (active) setDisputes(data.data.disputes) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'ఫిర్యాదులు, వివాదాలను లోడ్ చేయలేకపోయాం.')) })
    return () => { active = false }
  }, [section, disputeStatus])
  useEffect(() => {
    if (!activityTarget || activityTarget.section !== section) return
    document.getElementById(`admin-activity-target-${activityTarget.id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activityTarget, section, loans, transactions, disputes])
  usePeerLendSocket({
    adminActivity: () => {
      loadData()
    },
  })

  async function runAction(action, successMessage) {
    setError('')
    setNotice('')
    try {
      const result = await action()
      if (result?.data?.data?.temporaryPassword) {
        setTemporaryPassword(result.data.data.temporaryPassword)
      }
      setNotice(successMessage)
      await loadData()
      return result
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'కోరిన చర్యను పూర్తి చేయలేకపోయాం.'))
      return null
    }
  }

  async function createLender(event) {
    event.preventDefault()
    const result = await runAction(
      () => adminApi.createLender(lenderForm),
      'రుణదాత ఖాతా సృష్టించబడింది. దిగువ చూపిన ప్రారంభ పాస్‌వర్డ్‌ను సురక్షితంగా పంచుకోండి.',
    )
    if (result) {
      setLenderForm({ name: '', email: '', phone: '', password: '' })
      setShowInitialPassword(false)
    }
  }

  async function savePlatformSettings(event) {
    event.preventDefault()
    if (!platformSettings) return
    await runAction(
      () => adminApi.updateSettings(platformSettings),
      'ప్లాట్‌ఫారమ్ సెట్టింగ్‌లు భద్రపరచబడ్డాయి.',
    )
  }

  function openActivityRecord(activity) {
    if (activity.targetType === 'KycApplication' || activity.targetType === 'KycDocument') {
      setKycApplicationToReview(activity.applicationId || '')
      setActivityTarget(null)
      setSection('KYC Review')
      return
    }
    if (activity.targetType === 'Loan') {
      setLoanStatus('ALL')
      setActivityTarget({ section: 'Loans', id: String(activity.targetId) })
      setSection('Loans')
      return
    }
    if (activity.targetType === 'Transaction') {
      setTransactionFilters({ type: 'ALL', status: 'ALL', from: '', to: '' })
      setTransactionSearch(activity.reference || activity.actorName || '')
      setTransactionUserSearch('')
      setTransactionPagination((current) => ({ ...current, page: 1 }))
      setActivityTarget({ section: 'Transactions', id: String(activity.targetId) })
      setSection('Transactions')
      return
    }
    if (activity.targetType === 'Dispute') {
      setDisputeStatus('ALL')
      setActivityTarget({ section: 'Disputes', id: String(activity.targetId) })
      setSection('Disputes')
      return
    }
    setActivityTarget(null)
    setSection('Audit log')
  }

  function exportTransactions() {
    const fields = ['reference', 'user', 'type', 'status', 'amount', 'createdAt']
    const csv = [
      fields.join(','),
      ...visibleTransactions.map((transaction) => fields.map((field) => {
        const value = field === 'user' ? transaction.user?.email : transaction[field]
        const safeValue = /^[=+\-@]/.test(String(value ?? '')) ? `'${value}` : value
        return `"${String(safeValue ?? '').replaceAll('"', '""')}"`
      }).join(',')),
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'peerlend-transactions.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const filteredLenders = lenders.filter((lender) => (
    `${lender.name} ${lender.email} ${lender.lenderId}`.toLowerCase().includes(search.toLowerCase())
    && (lenderStatus === 'ALL' || (lenderStatus === 'ACTIVE' ? lender.isActive : !lender.isActive))
  ))
  const visibleLoans = loans.filter((loan) => loanStatus === 'ALL' || loan.status === loanStatus)
  const visibleTransactions = transactions
  const revenueSeries = createMonthlySeries(overview?.revenueByMonth, 6)
  const highestRevenueMonth = Math.max(0, ...revenueSeries.map((month) => month.value))
  const platformHealth = overview?.platformHealth || {}
  const healthRows = [
    {
      label: 'రుణ నిధుల రేటు',
      value: platformHealth.loanFundingRate,
      detail: `అర్హమైన ${platformHealth.loanFundingCounts?.eligible ?? 0} రుణాల్లో ${platformHealth.loanFundingCounts?.funded ?? 0}కి నిధులు అందాయి`,
    },
    {
      label: 'వసూళ్ల సామర్థ్యం',
      value: platformHealth.collectionEfficiency,
      detail: `షెడ్యూల్ చేసిన ${money(platformHealth.collectionAmounts?.scheduled ?? 0)}లో ${money(platformHealth.collectionAmounts?.collected ?? 0)} వసూలయ్యాయి`,
    },
    {
      label: 'KYC ఉత్తీర్ణత రేటు',
      value: platformHealth.kycPassRate,
      detail: `సమీక్షించిన ${platformHealth.kycCounts?.reviewed ?? 0}లో ${platformHealth.kycCounts?.verified ?? 0} ధృవీకరించబడ్డాయి`,
    },
    {
      label: 'పరిష్కరించిన వివాదాలు',
      value: platformHealth.disputesResolved,
      detail: `మొత్తం ${platformHealth.disputeCounts?.total ?? 0}లో ${platformHealth.disputeCounts?.resolved ?? 0} పరిష్కరించబడ్డాయి`,
    },
  ]
  const riskAlerts = loans.flatMap((loan) => {
    const grade = loan.borrowerFinancials?.riskGrade || loan.riskGrade
    const severity = loan.status === 'DEFAULTED' || grade === 'D'
      ? 'High'
      : loan.status === 'OVERDUE' || Number(loan.borrowerFinancials?.debtToIncomePercent) >= 40
        ? 'Medium'
        : grade === 'C' ? 'Low' : null
    return severity ? [{
      ...loan,
      severity,
      signal: loan.status === 'DEFAULTED'
        ? 'రుణం డిఫాల్ట్ అయింది'
        : loan.status === 'OVERDUE'
          ? 'తిరిగి చెల్లింపు గడువు దాటింది'
          : grade === 'D'
            ? 'అధిక రిస్క్ రుణ గ్రేడ్'
            : Number(loan.borrowerFinancials?.debtToIncomePercent) >= 40
              ? 'అధిక ఆదాయ-రుణ నిష్పత్తి'
              : 'పెరిగిన రుణ రిస్క్ గ్రేడ్',
    }] : []
  }).slice(0, 8)
  const roles = overview?.usersByRole || []
  const totalRoleCount = roles.reduce((total, item) => total + (Number(item.count) || 0), 0)

  return (
    <main className="admin-workspace">
      <header className="admin-header">
        <Link className="admin-brand" to="/admin"><span>PL</span> PeerLend <small>నిర்வాహకుడు</small></Link>
        <div className="admin-header-actions">
          <span>{user.name}</span>
          <button type="button" onClick={logout}>లాగ్ అవుట్</button>
        </div>
      </header>
      <div className="admin-layout">
        <aside className="admin-sidebar">
          <p>ప్లాట్‌ఫారమ్</p>
          {sections.map((item) => (
            <button
              type="button"
              key={item}
              className={section === item ? 'is-active' : ''}
              onClick={() => {
                if (item === 'Settings' && section !== item) setSettingsLoading(true)
                setSection(item)
                setSearch('')
                setNotice('')
                setError('')
              }}
            >
              {sectionLabels[item]}
            </button>
          ))}
        </aside>
        <section className="admin-content">
          <div className="admin-heading">
            <div><p>ప్లాట్‌ఫారమ్ నియంత్రణ</p><h1>{sectionLabels[section]}</h1></div>
            <button type="button" className="admin-refresh" onClick={loadData}>డేటాను రిఫ్రెష్ చేయండి</button>
          </div>
          {error && <div className="admin-message is-error" role="alert">{error}</div>}
          {notice && <div className="admin-message" role="status">{notice}</div>}
          {temporaryPassword && (
            <div className="admin-temp-password">
              <strong>రుణదాత పాస్‌వర్డ్ (ఒక్కసారి మాత్రమే చూపబడుతుంది)</strong>
              <code>{temporaryPassword}</code>
              <button type="button" onClick={() => setTemporaryPassword('')}>తీసివేయండి</button>
            </div>
          )}
          {loading ? <div className="admin-loading">ప్రస్తుత ప్లాట్‌ఫారమ్ రికార్డులు లోడ్ అవుతున్నాయి…</div> : null}
          {!loading && section === 'Overview' && overview && (
            <div className="role-dashboard admin-role-dashboard">
              <div className="role-dashboard-stat-grid">
                <StatCard label="మొత్తం వినియోగదారులు" value={overview.stats.totalUsers} />
                <StatCard label="మొత్తం పంపిణీ చేసిన మొత్తం" value={money(overview.stats.totalDisbursed)} />
                <StatCard
                  label="డిఫాల్ట్ రేటు"
                  value={overview.stats.defaultRate == null ? 'డేటా లేదు' : `${overview.stats.defaultRate}%`}
                />
                <StatCard label="ప్లాట్‌ఫారమ్ ఆదాయం" value={money(overview.stats.platformRevenue)} />
              </div>
              <div className="role-dashboard-two-col admin-dashboard-primary-row">
                <Card as="section" className="role-dashboard-panel">
                  <div className="ui-chart-heading">
                    <h2>నెలవారీ ఆదాయం</h2>
                    <p>గత ఆరు నెలలలో పూర్తయిన ప్లాట్‌ఫారమ్ ఫీజు లెడ్జర్ నమోదులు; బార్‌లు ఆరు నెలల గరిష్ఠ మొత్తంతో పోల్చబడ్డాయి.</p>
                  </div>
                  <BarChart data={revenueSeries} valueFormatter={money} ariaLabel="భారతీయ రూపాయల్లో నెలవారీ ప్లాట్‌ఫారమ్ ఆదాయం" />
                  <div className="admin-revenue-breakdown" aria-label="నెలవారీ ఆదాయ మొత్తాలు, సాపేక్ష పురోగతి">
                    {revenueSeries.map((month) => {
                      const [year, monthNumber] = month.key.split('-').map(Number)
                      const label = new Date(year, monthNumber - 1, 1)
                        .toLocaleString('te-IN', { month: 'short', year: 'numeric' })
                      return (
                        <div key={month.key}>
                          <div><span>{label}</span><strong>{money(month.value)}</strong></div>
                          <ProgressBar value={highestRevenueMonth ? month.value / highestRevenueMonth * 100 : 0} label={`${label} ఆదాయం ఆరు నెలల గరిష్ఠంతో పోల్చి`} />
                        </div>
                      )
                    })}
                  </div>
                  {!overview.revenueByMonth?.length && <p className="ui-chart-caption">గత ఆరు నెలల్లో ప్లాట్‌ఫారమ్ ఫీజు నమోదులు పూర్తికాలేదు. ప్రస్తుత నిధుల ప్రక్రియ ఈ ఫీజులను నమోదు చేయదు; అందువల్ల రుణ మొత్తాల ఆధారంగా ఆదాయాన్ని అంచనా వేయకుండా ఈ డెమో సున్నాగా చూపిస్తుంది.</p>}
                </Card>
                <Card as="section" className="role-dashboard-panel admin-health-panel">
                  <div className="ui-chart-heading">
                    <h2>ప్లాట్‌ఫారమ్ ఆరోగ్యం</h2>
                    <p>భద్రపరచిన రుణ, తిరిగి చెల్లింపు, KYC, వివాద రికార్డుల ఆధారంగా లెక్కించిన రేట్లు.</p>
                  </div>
                  {healthRows.map(({ label, value, detail }) => (
                    <div className="admin-health-row" key={label}>
                      <div><span>{label}</span><strong>{value == null ? 'డేటా లేదు' : `${value}%`}</strong></div>
                      <ProgressBar value={value ?? 0} label={`${label} పురోగతి`} />
                      <small>{detail}</small>
                    </div>
                  ))}
                </Card>
              </div>
              <Card as="section" className="role-dashboard-panel">
                <div className="role-dashboard-section-heading">
                  <div><h2>ఆమోదాల వరుస</h2><p>పెండింగ్‌లో ఉన్న రుణగ్రహీత రుణాలు, KYC పత్రాలు, విత్‌డ్రాయల్‌లను సమీక్షించండి.</p></div>
                  <span>మీ ఖాతా రికార్డుల నుంచి నిర్ణయాలు ప్రత్యక్షంగా నవీకరించబడతాయి</span>
                </div>
                <AdminApprovalQueue
                  kycApplications={kycApplications}
                  loans={loans}
                  maximumInterestRate={Number(platformSettings?.maximumInterestRate ?? 30)}
                  minimumInterestRate={Number(platformSettings?.minimumInterestRate ?? 5)}
                  onReviewed={loadData}
                  withdrawals={withdrawals}
                />
              </Card>
              <div className="role-dashboard-two-col admin-dashboard-secondary-row">
                <Card as="section" className="role-dashboard-panel">
                  <div className="ui-chart-heading">
                    <h2>మోసం, రిస్క్ హెచ్చరికలు</h2>
                    <p>నమోదైన రుణ రిస్క్ గ్రేడ్‌లు, తిరిగి చెల్లింపు స్థితుల ఆధారంగా హెచ్చరికలు రూపొందుతాయి; ప్రత్యేక మోసం ఫీడ్ అనుసంధానించలేదు.</p>
                  </div>
                  <DataTable
                    ariaLabel="రుణ రికార్డుల ఆధారంగా మోసం, రిస్క్ హెచ్చరికలు"
                    columns={[
                      { key: 'severity', header: 'తీవ్రత', render: (loan) => <span className={`ui-badge ui-badge--status ui-badge--${loan.severity.toLowerCase()}`}>{({ High: 'అధికం', Medium: 'మధ్యస్థం', Low: 'తక్కువ' })[loan.severity]}</span> },
                      { key: 'signal', header: 'సూచన' },
                      { key: 'borrower', header: 'రుణగ్రహీత', render: (loan) => loan.borrower?.name || 'రుణగ్రహీత' },
                      { key: 'status', header: 'రుణ స్థితి', render: (loan) => <Badge value={loan.status} /> },
                    ]}
                    emptyMessage="రుణ రిస్క్ లేదా తిరిగి చెల్లింపు హెచ్చరికలు ఏవీ నమోదు కాలేదు."
                    rows={riskAlerts}
                  />
                </Card>
                <Card as="section" className="role-dashboard-panel admin-role-panel">
                  <div className="ui-chart-heading">
                    <h2>పాత్రల వారీగా వినియోగదారులు</h2>
                    <p>నమోదైన ఖాతాల రికార్డుల నుంచి పాత్రల సంఖ్య.</p>
                  </div>
                  {roles.length ? roles.map(({ _id: role, count }) => (
                    <div className="admin-role-row" key={role}>
                      <div><span>{{ BOTH: 'రుణదాత మరియు రుణగ్రహీత', BORROWER: 'రుణగ్రహీత', LENDER: 'రుణదాత', ADMIN: 'నిర్వాహకుడు' }[role] || String(role).toLowerCase()}</span><strong>{count}</strong></div>
                      <ProgressBar value={totalRoleCount ? Number(count) / totalRoleCount * 100 : 0} label={`${role} వినియోగదారుల వాటా`} />
                    </div>
                  )) : <p className="role-dashboard-note">పాత్రల సంఖ్య అందుబాటులో లేదు.</p>}
                </Card>
              </div>
              <Card as="section" className="role-dashboard-panel admin-activity-panel">
                <div className="ui-chart-heading"><h2>ఇటీవలి ప్లాట్‌ఫారమ్ కార్యకలాపాలు</h2><p>భద్రపరచిన రుణ, KYC, లావాదేవీ, వివాద, నిర్వాహక ఈవెంట్‌లు. ప్రత్యక్ష నవీకరణలు ఈ ఫీడ్‌ను రిఫ్రెష్ చేస్తాయి.</p></div>
                {overview.activity?.length
                  ? overview.activity.map((entry) => (
                    <details className="admin-activity-item" key={entry.id}>
                      <summary className="admin-activity-row">
                        <strong>{translateApiMessage(entry.title)}</strong>
                        <span>
                          {entry.actorName}
                          {entry.subjectName && entry.subjectName !== entry.actorName ? ` · ${entry.subjectName}` : ''}
                          {' · '}{new Date(entry.createdAt).toLocaleString('te-IN')}
                        </span>
                      </summary>
                      <div className="admin-activity-details">
                        <p>{translateApiMessage(entry.description)}</p>
                        {entry.amount != null && <span>మొత్తం: {money(entry.amount)}</span>}
                        {entry.transactionStatus && <span>స్థితి: {statusLabel(entry.transactionStatus)}</span>}
                        {entry.reference && <span>రిఫరెన్స్: {entry.reference}</span>}
                        <button type="button" onClick={() => openActivityRecord(entry)}>సంబంధిత రికార్డును తెరవండి</button>
                      </div>
                    </details>
                  ))
                  : <p>ఇంకా ప్లాట్‌ఫారమ్ కార్యకలాపాలు నమోదు కాలేదు.</p>}
              </Card>
              <details className="admin-additional-reports">
                <summary>అదనపు ప్లాట్‌ఫారమ్ నివేదికలు</summary>
                <div className="role-dashboard-two-col">
                  <Card as="section" className="role-dashboard-panel">
                    <div className="ui-chart-heading"><h2>నెలవారీ రుణ అభ్యర్థనలు</h2></div>
                    <BarChart
                      data={(overview.loansByMonth || []).map((month) => ({
                        label: `${month._id.month}/${String(month._id.year).slice(-2)}`,
                        value: Number(month.count) || 0,
                      }))}
                      ariaLabel="నెలవారీ రుణ అభ్యర్థనలు"
                    />
                  </Card>
                  <Card as="section" className="role-dashboard-panel">
                    <div className="ui-chart-heading"><h2>నెలవారీ వినియోగదారుల వృద్ధి</h2></div>
                    <BarChart
                      data={(overview.usersByMonth || []).map((month) => ({
                        label: `${month._id.month}/${String(month._id.year).slice(-2)}`,
                        value: Number(month.count) || 0,
                      }))}
                      ariaLabel="నెలవారీ కొత్త వినియోగదారులు"
                    />
                  </Card>
                </div>
                <Card as="section" className="role-dashboard-panel">
                  <div className="ui-chart-heading"><h2>నిధుల పంపిణీ vs తిరిగి చెల్లింపులు</h2></div>
                  <DataTable
                    ariaLabel="నెలవారీ పూర్తయిన నిధుల పంపిణీ, తిరిగి చెల్లింపు లావాదేవీలు"
                    columns={[
                      { key: 'month', header: 'నెల', render: (item) => `${item.month}/${item.year}` },
                      { key: 'funded', header: 'నిధుల పంపిణీ', render: (item) => money(item.funded) },
                      { key: 'repaid', header: 'తిరిగి చెల్లింపులు', render: (item) => money(item.repaid) },
                    ]}
                    emptyMessage="ఇంకా నిధుల పంపిణీ లేదా తిరిగి చెల్లింపు లావాదేవీలు పూర్తికాలేదు."
                    rows={overview.fundingVsRepaymentByMonth || []}
                  />
                </Card>
              </details>
            </div>
          )}
          {!loading && section === 'Lenders' && (
            <>
              <form className="admin-create-form" onSubmit={createLender}>
                <h2>రుణదాత ఖాతా సృష్టించండి</h2>
                <input aria-label="రుణదాత పేరు" placeholder="పూర్తి పేరు" maxLength={100} required value={lenderForm.name} onChange={(e) => setLenderForm({ ...lenderForm, name: e.target.value })} />
                <input aria-label="రుణదాత ఇమెయిల్" placeholder="ఇమెయిల్ చిరునామా" type="email" required value={lenderForm.email} onChange={(e) => setLenderForm({ ...lenderForm, email: e.target.value })} />
                <input aria-label="రుణదాత ఫోన్" placeholder="10 అంకెల ఫోన్ నంబర్" inputMode="numeric" pattern="[0-9]{10}" required value={lenderForm.phone} onChange={(e) => setLenderForm({ ...lenderForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
                <div className="admin-password-entry">
                  <label htmlFor="lender-initial-password">ప్రారంభ పాస్‌వర్డ్</label>
                  <div>
                    <input
                      id="lender-initial-password"
                      aria-label="రుణదాత ప్రారంభ పాస్‌వర్డ్"
                      type={showInitialPassword ? 'text' : 'password'}
                      placeholder="సృష్టించడానికి ఖాళీగా ఉంచండి"
                      minLength={8}
                      maxLength={72}
                      autoComplete="new-password"
                      value={lenderForm.password}
                      onChange={(e) => setLenderForm({ ...lenderForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={showInitialPassword ? 'ప్రారంభ పాస్‌వర్డ్‌ను దాచండి' : 'ప్రారంభ పాస్‌వర్డ్‌ను చూపండి'}
                      aria-pressed={showInitialPassword}
                      onClick={() => setShowInitialPassword((visible) => !visible)}
                    >
                      {showInitialPassword ? 'దాచండి' : 'చూపండి'}
                    </button>
                  </div>
                  <small>స్వయంగా సృష్టించడానికి ఖాళీగా ఉంచండి. మొదటిసారి లాగిన్ అయినప్పుడు రుణదాత దీన్ని మార్చాలి.</small>
                </div>
                <button type="submit">రుణదాతను సృష్టించండి</button>
              </form>
              <div className="admin-list-filters">
                <input className="admin-search" placeholder="పేరు, ఇమెయిల్ లేదా Lender IDతో వెతకండి" value={search} onChange={(e) => setSearch(e.target.value)} />
                <label>స్థితి
                  <select value={lenderStatus} onChange={(event) => setLenderStatus(event.target.value)}>
                    <option value="ALL">అన్ని రుణదాతలు</option>
                    <option value="ACTIVE">క్రియాశీలం</option>
                    <option value="SUSPENDED">సస్పెండ్ చేయబడింది</option>
                  </select>
                </label>
              </div>
              <div className="admin-table-wrap"><table><thead><tr><th>రుణదాత ID</th><th>పేరు</th><th>ఇమెయిల్</th><th>స్థితి</th><th>చర్యలు</th></tr></thead><tbody>
                {filteredLenders.map((lender) => <tr key={lender._id}>
                  <td>{lender.lenderId || '—'}</td><td>{lender.name}</td><td>{lender.email}</td><td>{lender.isActive ? 'క్రియాశీలం' : 'సస్పెండ్ చేయబడింది'}</td>
                  <td className="admin-row-actions">
                    <button onClick={() => runAction(() => adminApi.updateLender(lender._id, lender.isActive ? 'suspend' : 'activate'), 'రుణదాత స్థితి నవీకరించబడింది.')}>{lender.isActive ? 'సస్పెండ్ చేయండి' : 'క్రియాశీలం చేయండి'}</button>
                    <button onClick={() => runAction(() => adminApi.updateLender(lender._id, 'reset-password'), 'పాస్‌వర్డ్ రీసెట్ చేయబడింది.')}>పాస్‌వర్డ్ రీసెట్</button>
                    <button onClick={() => window.confirm(`${lender.name}ను తొలగించాలా?`) && runAction(() => adminApi.updateLender(lender._id, 'delete'), 'రుణదాత తొలగించబడ్డారు.')}>తొలగించండి</button>
                  </td>
                </tr>)}
                {!filteredLenders.length && <tr><td colSpan="5">ఈ వెతుకులాటకు సరిపడే రుణదాత ఖాతాలు లేవు.</td></tr>}
              </tbody></table></div>
            </>
          )}
          {!loading && section === 'Borrowers' && (
            <div className="admin-table-wrap"><table><thead><tr><th>రుణగ్రహీత</th><th>ఇమెయిల్</th><th>KYC స్థితి</th><th>ఖాతా</th><th>చర్యలు</th></tr></thead><tbody>
              {borrowers.map((borrower) => <tr key={borrower._id}>
                <td>{borrower.name}</td><td>{borrower.email}</td><td>{statusLabel(borrower.kycStatus || 'NOT_SUBMITTED')}</td><td>{borrower.isActive ? 'క్రియాశీలం' : 'నిరోధించబడింది'}</td>
                <td className="admin-row-actions">
                  <button onClick={() => setSection('KYC Review')}>KYC సమీక్షించండి</button>
                  <button onClick={() => runAction(() => adminApi.updateBorrower(borrower._id, borrower.isActive ? 'block' : 'unblock'), 'రుణగ్రహీత ఖాతా స్థితి నవీకరించబడింది.')}>{borrower.isActive ? 'నిరోధించండి' : 'నిరోధం తొలగించండి'}</button>
                </td>
              </tr>)}
              {!borrowers.length && <tr><td colSpan="5">రుణగ్రహీత ఖాతాలు ఏవీ కనుగొనబడలేదు.</td></tr>}
            </tbody></table></div>
          )}
          {!loading && section === 'KYC Review' && <AdminKycReview applicationIdToOpen={kycApplicationToReview} onReviewed={loadData} />}
          {!loading && section === 'Loans' && (
            <>
            <div className="admin-list-filters">
              <label>రుణ స్థితి
                <select value={loanStatus} onChange={(event) => setLoanStatus(event.target.value)}>
                  <option value="ALL">అన్ని రుణ స్థితులు</option>
                  <option value="PENDING">పెండింగ్‌లో ఉంది</option>
                  <option value="SUBMITTED">సమర్పించబడింది</option>
                  <option value="UNDER_REVIEW">సమీక్షలో ఉంది</option>
                  <option value="APPROVED">ఆమోదించబడింది</option>
                  <option value="FUNDED">నిధులు అందించబడ్డాయి</option>
                  <option value="ACTIVE">క్రియాశీలం</option>
                  <option value="OVERDUE">గడువు దాటింది</option>
                  <option value="DEFAULTED">డిఫాల్ట్</option>
                  <option value="REJECTED">తిరస్కరించబడింది</option>
                  <option value="MORE_INFO_REQUIRED">మరింత సమాచారం అవసరం</option>
                </select>
              </label>
              <p>ఆమోదించిన అభ్యర్థనలకు నిధుల గడువు: {platformSettings?.fundingWindowDays ?? 30} రోజులు.</p>
            </div>
            <div className="admin-table-wrap"><table><thead><tr><th>రుణగ్రహీత</th><th>ఉద్దేశ్యం</th><th>మొత్తం</th><th>స్థితి</th><th>నెలవారీ ఆదాయం</th><th>నెలవారీ EMIలు</th><th>DTI</th><th>రిస్క్</th><th>KYC</th><th>సమర్పించిన తేదీ</th><th>నిధుల గడువు</th><th>సమీక్ష</th></tr></thead><tbody>
              {visibleLoans.map((loan) => <Fragment key={loan._id}><tr
                id={`admin-activity-target-${loan._id}`}
                className={activityTarget?.id === String(loan._id) ? 'is-activity-target' : ''}
              >
                <td>{loan.borrower?.name || '—'}</td><td>{loan.purpose}</td><td>{money(loan.amount)}</td><td>{statusLabel(loan.status)}</td>
                <td>{loan.borrowerFinancials?.monthlyIncome == null ? '—' : money(loan.borrowerFinancials.monthlyIncome)}</td>
                <td>{loan.borrowerFinancials?.monthlyObligations == null ? '—' : money(loan.borrowerFinancials.monthlyObligations)}</td>
                <td>{loan.borrowerFinancials?.debtToIncomePercent == null ? '—' : `${loan.borrowerFinancials.debtToIncomePercent}%`}</td>
                <td>{loan.borrowerFinancials?.riskGrade || 'గ్రేడ్ లేదు'}{loan.borrowerFinancials?.riskScore ? ` (${loan.borrowerFinancials.riskScore})` : ''}</td>
                <td>{statusLabel(loan.borrowerFinancials?.kycStatus || 'NOT_STARTED')}</td>
                <td>{new Date(loan.createdAt).toLocaleDateString('te-IN')}</td>
                <td>{loan.fundingDeadline ? new Date(loan.fundingDeadline).toLocaleDateString('te-IN') : '—'}</td>
                <td className="admin-row-actions">{['PENDING', 'UNDER_REVIEW'].includes(loan.status) ? <>
                  <label className="admin-interest-rate">APR %
                    <input
                      type="number"
                      min={platformSettings?.minimumInterestRate ?? 5}
                      max={platformSettings?.maximumInterestRate ?? 30}
                      step="0.01"
                      value={interestRates[loan._id] ?? ''}
                      onChange={(event) => setInterestRates((current) => ({ ...current, [loan._id]: event.target.value }))}
                      aria-label={`${loan.purpose} కోసం ఆమోదించాల్సిన వార్షిక వడ్డీ రేటు`}
                    />
                  </label>
                  <label className="admin-loan-review-reason">నిర్ణయ కారణం / రుణగ్రహీతకు సూచనలు
                    <textarea
                      rows="2"
                      maxLength="1000"
                      value={loanReviewReasons[loan._id] || ''}
                      onChange={(event) => setLoanReviewReasons((current) => ({ ...current, [loan._id]: event.target.value }))}
                      aria-label={`${loan.purpose} కోసం నిర్ణయ కారణం`}
                    />
                  </label>
                  <button
                    disabled={interestRates[loan._id] === undefined || interestRates[loan._id] === '' || !Number.isFinite(Number(interestRates[loan._id])) || Number(interestRates[loan._id]) < (platformSettings?.minimumInterestRate ?? 5) || Number(interestRates[loan._id]) > (platformSettings?.maximumInterestRate ?? 30)}
                    onClick={() => runAction(() => adminApi.reviewLoan(loan._id, 'approve', { interestRate: Number(interestRates[loan._id]) }), 'రుణం ఆమోదించబడింది.')}
                  >ఆమోదించండి</button>
                  <button disabled={(loanReviewReasons[loan._id] || '').trim().length < 10} onClick={() => runAction(() => adminApi.reviewLoan(loan._id, 'reject', { reason: loanReviewReasons[loan._id].trim() }), 'రుణం తిరస్కరించబడింది.')}>తిరస్కరించండి</button>
                  <button disabled={(loanReviewReasons[loan._id] || '').trim().length < 10} onClick={() => runAction(() => adminApi.reviewLoan(loan._id, 'more-info', { reason: loanReviewReasons[loan._id].trim() }), 'మరింత సమాచారం కోరబడింది.')}>సవరణ కోసం తిరిగి పంపండి</button>
                </> : loan.status === 'SUBMITTED' ? <span>రుణదాత సమీక్ష కోసం వేచి ఉంది</span> : '—'}</td>
              </tr><tr><td colSpan="12" className="admin-loan-details-cell">
                  <details open={activityTarget?.section === 'Loans' && activityTarget.id === String(loan._id)}>
                    <summary>సమీక్ష వివరాలు · {loan.lenderReview?.items?.length || 0} రుణదాత చెక్‌లిస్ట్ అంశాలు · {loan.statusHistory?.length || 0} చరిత్ర నమోదులు</summary>
                    <div className="admin-loan-review-details">
                      <section>
                        <h3>రుణదాత ధృవీకరణ</h3>
                        {loan.lenderReview?.reviewedBy && <p>{loan.lenderReview.reviewedBy.name || loan.lenderReview.reviewedBy.email || 'రుణదాత'} సమీక్షించిన తేదీ: {loan.lenderReview.reviewedAt ? new Date(loan.lenderReview.reviewedAt).toLocaleString('te-IN') : '—'}</p>}
                        {loan.lenderReview?.remark && <p>{loan.lenderReview.remark}</p>}
                        {loan.lenderReview?.items?.length ? <ul>{loan.lenderReview.items.map((item, index) => (
                          <li key={`${loan._id}-${item.section}-${index}`}>
                            <strong>{checklistSectionLabels[item.section] || 'ఇతర విభాగం'}: {statusLabel(item.decision)}</strong>
                            {item.remark && <span> — {item.remark}</span>}
                            {item.documentIds?.length > 0 && <small> · పత్రాలు: {item.documentIds.map((document) => kycDocumentLabels[document.type] || document.originalName || 'KYC పత్రం').join(', ')}</small>}
                          </li>
                        ))}</ul> : <p>రుణదాత చెక్‌లిస్ట్ ఇంకా సమర్పించలేదు.</p>}
                      </section>
                      <section>
                        <h3>స్థితి చరిత్ర</h3>
                        {loan.statusHistory?.length ? <ol>{[...loan.statusHistory].reverse().map((entry, index) => (
                          <li key={`${loan._id}-history-${index}`}>
                            <strong>{statusLabel(entry.fromStatus || 'CREATED')} → {statusLabel(entry.toStatus)}</strong>
                            <span> · {entry.actor?.name || entry.actor?.email || roleLabel(entry.actorRole || 'SYSTEM')} · {entry.createdAt ? new Date(entry.createdAt).toLocaleString('te-IN') : '—'}</span>
                            {entry.remark && <p>{entry.remark}</p>}
                          </li>
                        ))}</ol> : <p>స్థితి మార్పులు నమోదు కాలేదు.</p>}
                      </section>
                      <button type="button" disabled={!loan.kycApplication} onClick={() => {
                        setKycApplicationToReview(String(loan.kycApplication))
                        setSection('KYC Review')
                      }}>లింక్ చేసిన KYC దరఖాస్తును తెరవండి</button>
                    </div>
                  </details>
                </td></tr></Fragment>)}
              {!visibleLoans.length && <tr><td colSpan="12">ఈ స్థితికి సరిపడే రుణ అభ్యర్థనలు లేవు.</td></tr>}
            </tbody></table></div>
            </>
          )}
          {!loading && section === 'Settings' && (
            <form className="admin-settings-form" onSubmit={savePlatformSettings}>
              <p>డేటాబేస్ ఆధారిత ఈ పరిమితులు కొత్త రుణగ్రహీత దరఖాస్తులకు వర్తిస్తాయి. వడ్డీ సెట్టింగ్‌లను రుణగ్రహీత API, నిర్వాహక ఆమోద ఎండ్‌పాయింట్ రెండూ అమలు చేస్తాయి.</p>
              {settingsLoading || !platformSettings ? <div className="admin-loading">ప్లాట్‌ఫారమ్ సెట్టింగ్‌లు లోడ్ అవుతున్నాయి…</div> : (
                <>
                  <label>కనీస రుణ మొత్తం<input type="number" min="1" step="1" value={platformSettings.minimumLoanAmount} onChange={(event) => setPlatformSettings({ ...platformSettings, minimumLoanAmount: event.target.value })} /></label>
                  <label>గరిష్ఠ రుణ మొత్తం<input type="number" min="1" step="1" value={platformSettings.maximumLoanAmount} onChange={(event) => setPlatformSettings({ ...platformSettings, maximumLoanAmount: event.target.value })} /></label>
                  <label>కనీస వడ్డీ రేటు (%)<input type="number" min="0" max="60" step="0.01" value={platformSettings.minimumInterestRate} onChange={(event) => setPlatformSettings({ ...platformSettings, minimumInterestRate: event.target.value })} /></label>
                  <label>గరిష్ఠ వడ్డీ రేటు (%)<input type="number" min="0" max="60" step="0.01" value={platformSettings.maximumInterestRate} onChange={(event) => setPlatformSettings({ ...platformSettings, maximumInterestRate: event.target.value })} /></label>
                  <label>గరిష్ఠ EMI / ఆదాయం (%)<input type="number" min="10" max="60" step="1" value={platformSettings.maximumDebtToIncomePercent} onChange={(event) => setPlatformSettings({ ...platformSettings, maximumDebtToIncomePercent: event.target.value })} /></label>
                  <label>ప్లాట్‌ఫారమ్ ఫీజు (%)<input type="number" min="0" max="20" step="0.01" value={platformSettings.platformFeePercent} onChange={(event) => setPlatformSettings({ ...platformSettings, platformFeePercent: event.target.value })} /></label>
                  <label>నిధుల గడువు (రోజులు)<input type="number" min="1" max="180" step="1" value={platformSettings.fundingWindowDays} onChange={(event) => setPlatformSettings({ ...platformSettings, fundingWindowDays: event.target.value })} /></label>
                  <button type="submit">సెట్టింగ్‌లను భద్రపరచండి</button>
                </>
              )}
            </form>
          )}
          {!loading && section === 'Transactions' && (
            <>
              <div className="admin-transaction-filters">
                <select aria-label="లావాదేవీ రకాన్ని వడపోసండి" value={transactionFilters.type} onChange={(event) => { setTransactionFilters({ ...transactionFilters, type: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }}>
                  <option value="ALL">అన్ని రకాలు</option><option value="FUNDING">నిధుల పంపిణీ</option><option value="REPAYMENT">తిరిగి చెల్లింపు</option><option value="REPAYMENT_RECEIVED">అందిన తిరిగి చెల్లింపు</option><option value="INTEREST">వడ్డీ</option><option value="DEPOSIT">డిపాజిట్</option><option value="WITHDRAWAL">విత్‌డ్రాయల్</option><option value="REFUND">రీఫండ్</option><option value="PLATFORM_FEE">ప్లాట్‌ఫారమ్ ఫీజు</option>
                </select>
                <select aria-label="లావాదేవీ స్థితిని వడపోసండి" value={transactionFilters.status} onChange={(event) => { setTransactionFilters({ ...transactionFilters, status: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }}>
                  <option value="ALL">అన్ని స్థితులు</option><option value="PENDING">పెండింగ్‌లో ఉంది</option><option value="COMPLETED">పూర్తయింది</option><option value="FAILED">విఫలమైంది</option>
                </select>
                <label>నుంచి <input type="date" value={transactionFilters.from} onChange={(event) => { setTransactionFilters({ ...transactionFilters, from: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }} /></label>
                <label>వరకు <input type="date" value={transactionFilters.to} onChange={(event) => { setTransactionFilters({ ...transactionFilters, to: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }} /></label>
                <input aria-label="లావాదేవీ రిఫరెన్స్ లేదా వినియోగదారుని వెతకండి" placeholder="రిఫరెన్స్, పేరు లేదా ఇమెయిల్" value={transactionSearch} onChange={(event) => { setTransactionSearch(event.target.value); setTransactionPagination((current) => ({ ...current, page: 1 })) }} />
                <input aria-label="లావాదేవీ వినియోగదారుని వడపోసండి" placeholder="వినియోగదారుని వడపోసండి" value={transactionUserSearch} onChange={(event) => { setTransactionUserSearch(event.target.value); setTransactionPagination((current) => ({ ...current, page: 1 })) }} />
                <button type="button" className="admin-export" onClick={exportTransactions}>ప్రస్తుత పేజీ CSV ఎగుమతి ({visibleTransactions.length})</button>
              </div>
              <div className="admin-table-wrap"><table><thead><tr><th>రిఫరెన్స్</th><th>ఖాతా</th><th>రకం</th><th>మొత్తం</th><th>స్థితి</th><th>తేదీ</th></tr></thead><tbody>
                {visibleTransactions.map((transaction) => <tr
                  id={`admin-activity-target-${transaction._id}`}
                  className={activityTarget?.id === String(transaction._id) ? 'is-activity-target' : ''}
                  key={transaction._id}
                ><td>{transaction.reference}</td><td>{transaction.user?.email || '—'}</td><td>{statusLabel(transaction.type)}</td><td>{money(transaction.amount)}</td><td>{statusLabel(transaction.status)}</td><td>{new Date(transaction.createdAt).toLocaleString('te-IN')}</td></tr>)}
                {!visibleTransactions.length && <tr><td colSpan="6">ఈ వడపోతలకు సరిపడే లావాదేవీలు లేవు.</td></tr>}
              </tbody></table></div>
              <div className="admin-pagination">
                <span>మొత్తం {transactionPagination.total} లావాదేవీలు · {Math.max(1, transactionPagination.totalPages)}లో పేజీ {transactionPagination.page}</span>
                <button type="button" disabled={transactionPagination.page <= 1} onClick={() => setTransactionPagination((current) => ({ ...current, page: current.page - 1 }))}>మునుపటి</button>
                <button type="button" disabled={transactionPagination.page >= transactionPagination.totalPages} onClick={() => setTransactionPagination((current) => ({ ...current, page: current.page + 1 }))}>తదుపరి</button>
              </div>
            </>
          )}
          {!loading && section === 'Disputes' && (
            <>
              <div className="admin-list-filters">
                <label>ఫిర్యాదు స్థితి
                  <select value={disputeStatus} onChange={(event) => setDisputeStatus(event.target.value)}>
                    <option value="OPEN">తెరిచి ఉంది</option>
                    <option value="IN_REVIEW">సమీక్షలో ఉంది</option>
                    <option value="RESOLVED">పరిష్కరించబడింది</option>
                    <option value="DISMISSED">కొట్టివేయబడింది</option>
                    <option value="ALL">అన్ని స్థితులు</option>
                  </select>
                </label>
              </div>
              <div className="admin-table-wrap"><table><thead><tr><th>సమర్పించిన తేదీ</th><th>రుణగ్రహీత</th><th>వర్గం / విషయం</th><th>రుణం</th><th>స్థితి</th><th>వివరాలు / పరిష్కారం</th><th>చర్యలు</th></tr></thead><tbody>
                {disputes.map((dispute) => <tr
                  id={`admin-activity-target-${dispute._id}`}
                  className={activityTarget?.id === String(dispute._id) ? 'is-activity-target' : ''}
                  key={dispute._id}
                >
                  <td>{new Date(dispute.createdAt).toLocaleDateString('te-IN')}</td>
                  <td>{dispute.borrower?.name || '—'}<br />{dispute.borrower?.email}</td>
                  <td>{dispute.category}<br /><strong>{dispute.subject}</strong></td>
                  <td>{dispute.loan?.applicationNumber || dispute.loan?.purpose || '—'}</td>
                  <td>{statusLabel(dispute.status)}</td>
                  <td>{dispute.adminResolution || dispute.description}</td>
                  <td className="admin-row-actions">
                    {['OPEN', 'IN_REVIEW'].includes(dispute.status) && <>
                      {dispute.status === 'OPEN' && <button type="button" onClick={async () => {
                        const result = await runAction(() => adminApi.updateDispute(dispute._id, 'review'), 'ఫిర్యాదు సమీక్షకు పంపబడింది.')
                        if (result) {
                          const { data } = await adminApi.getDisputes({ status: disputeStatus })
                          setDisputes(data.data.disputes)
                        }
                      }}>సమీక్షించండి</button>}
                      <button type="button" onClick={async () => {
                        const resolution = window.prompt('రుణగ్రహీతతో పంచుకోవాల్సిన పరిష్కారాన్ని నమోదు చేయండి:')
                        if (!resolution?.trim()) return
                        const result = await runAction(() => adminApi.updateDispute(dispute._id, 'resolve', { resolution }), 'ఫిర్యాదు పరిష్కరించబడింది.')
                        if (result) {
                          const { data } = await adminApi.getDisputes({ status: disputeStatus })
                          setDisputes(data.data.disputes)
                        }
                      }}>పరిష్కరించండి</button>
                      <button type="button" onClick={async () => {
                        const resolution = window.prompt('ఈ ఫిర్యాదును కొట్టివేయడానికి కారణం:')
                        if (!resolution?.trim()) return
                        const result = await runAction(() => adminApi.updateDispute(dispute._id, 'dismiss', { resolution }), 'ఫిర్యాదు కొట్టివేయబడింది.')
                        if (result) {
                          const { data } = await adminApi.getDisputes({ status: disputeStatus })
                          setDisputes(data.data.disputes)
                        }
                      }}>కొట్టివేయండి</button>
                    </>}
                  </td>
                </tr>)}
                {!disputes.length && <tr><td colSpan="7">ఈ స్థితికి సరిపడే ఫిర్యాదులు లేదా వివాదాలు లేవు.</td></tr>}
              </tbody></table></div>
            </>
          )}
          {!loading && section === 'Withdrawals' && (
            <div className="admin-table-wrap"><table><thead><tr><th>అభ్యర్థించిన తేదీ</th><th>రుణదాత</th><th>రుణదాత ID</th><th>మొత్తం</th><th>రిఫరెన్స్</th><th>సమీక్ష</th></tr></thead><tbody>
              {withdrawals.map((withdrawal) => <tr key={withdrawal._id}>
                <td>{new Date(withdrawal.createdAt).toLocaleString('te-IN')}</td>
                <td>{withdrawal.user?.name || withdrawal.user?.email || '—'}</td>
                <td>{withdrawal.user?.lenderId || '—'}</td>
                <td>{money(withdrawal.amount)}</td>
                <td>{withdrawal.reference}</td>
                <td className="admin-row-actions">
                  <button onClick={() => runAction(() => adminApi.reviewWithdrawal(withdrawal._id, 'approve'), 'విత్‌డ్రాయల్ ఆమోదించబడింది.')}>ఆమోదించండి</button>
                  <button onClick={() => runAction(() => adminApi.reviewWithdrawal(withdrawal._id, 'reject'), 'విత్‌డ్రాయల్ తిరస్కరించబడింది; వాలెట్ నిల్వ పునరుద్ధరించబడింది.')}>తిరస్కరించండి</button>
                </td>
              </tr>)}
              {!withdrawals.length && <tr><td colSpan="6">సమీక్ష కోసం విత్‌డ్రాయల్ అభ్యర్థనలు ఏవీ లేవు.</td></tr>}
            </tbody></table></div>
          )}
          {!loading && section === 'Audit log' && (
            <div className="admin-table-wrap"><table><thead><tr><th>సమయం</th><th>చర్య చేసినవారు</th><th>చర్య</th><th>లక్ష్యం</th><th>IP</th></tr></thead><tbody>
              {auditLogs.map((entry) => <tr key={entry._id}><td>{new Date(entry.createdAt).toLocaleString('te-IN')}</td><td>{entry.actor?.email || '—'}</td><td>{auditActionLabels[entry.action] || 'ఇతర కార్యకలాపం'}</td><td>{auditTargetLabels[entry.targetType] || 'ఇతర అంశం'} {entry.targetId}</td><td>{entry.ip}</td></tr>)}
              {!auditLogs.length && <tr><td colSpan="5">నిర్వాహక ఆడిట్ ఈవెంట్‌లు నమోదు కాలేదు.</td></tr>}
            </tbody></table></div>
          )}
        </section>
      </div>
    </main>
  )
}

export default AdminDashboardPage
