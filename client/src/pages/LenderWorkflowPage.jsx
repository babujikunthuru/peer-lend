import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import LenderNavigation from '../components/LenderNavigation.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import formatINR from '../utils/formatCurrency.js'
import translateApiMessage from '../utils/translateApiMessage.js'
import './LenderWorkflowPage.css'

const money = formatINR

function date(value) {
  if (!value) return 'షెడ్యూల్ చేయలేదు'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 'షెడ్యూల్ చేయలేదు' : parsed.toLocaleDateString('te-IN')
}

function displayStatus(value) {
  const labels = {
    NOT_SUBMITTED: 'సమర్పించలేదు',
    DRAFT: 'డ్రాఫ్ట్',
    SUBMITTED: 'సమర్పించబడింది',
    PENDING: 'పెండింగ్‌లో ఉంది',
    UNDER_REVIEW: 'పరిశీలనలో ఉంది',
    MORE_INFO_REQUIRED: 'మరింత సమాచారం అవసరం',
    APPROVED: 'ఆమోదించబడింది',
    REJECTED: 'తిరస్కరించబడింది',
    RETURNED: 'సవరణ కోసం తిరిగి పంపబడింది',
    RETURNED_FOR_CORRECTION: 'సవరణ కోసం తిరిగి పంపబడింది',
    RESUBMISSION_REQUIRED: 'మళ్లీ సమర్పించాలి',
    NEEDS_CORRECTION: 'సవరణ అవసరం',
    NOT_VERIFIED: 'ధృవీకరించలేదు',
    VERIFIED: 'ధృవీకరించబడింది',
    ACTIVE: 'క్రియాశీలం',
    FUNDING: 'నిధుల సమీకరణలో ఉంది',
    FUNDED: 'పూర్తిగా నిధులు సమకూరాయి',
    COMPLETED: 'పూర్తయింది',
    UPCOMING: 'రాబోయేది',
    PARTIAL: 'పాక్షికంగా చెల్లించబడింది',
    PAID: 'చెల్లించబడింది',
    OVERDUE: 'గడువు దాటింది',
    DEFAULTED: 'డిఫాల్ట్ అయింది',
    PROCESSING: 'ప్రాసెస్ అవుతోంది',
    FAILED: 'విఫలమైంది',
    SUCCESS: 'విజయవంతం',
    UNKNOWN: 'తెలియదు',
  }
  const normalized = String(value || '').toUpperCase()
  return labels[normalized] || (normalized ? 'ఇతర స్థితి' : '')
}

function displayEnum(value) {
  const labels = {
    IDENTITY: 'గుర్తింపు',
    ADDRESS: 'చిరునామా',
    INCOME: 'ఆదాయం',
    BANK: 'బ్యాంక్',
    REFERENCES: 'సూచనలు',
    PAN_CARD: 'PAN కార్డు',
    AADHAAR_FRONT: 'ఆధార్ ముందు వైపు',
    AADHAAR_BACK: 'ఆధార్ వెనుక వైపు',
    SELFIE: 'సెల్ఫీ',
    SIGNATURE: 'సంతకం',
    ADDRESS_PROOF: 'చిరునామా రుజువు',
    INCOME_PROOF: 'ఆదాయ రుజువు',
    LOAN_SUPPORT: 'రుణానికి సహాయక పత్రం',
    CANCELLED_CHEQUE: 'రద్దు చేసిన చెక్కు',
    MONTHLY: 'నెలవారీ',
    WEEKLY: 'వారానికొకసారి',
    BIWEEKLY: 'ప్రతి రెండు వారాలకు',
    SANDBOX: 'పరీక్షా వాతావరణం',
    MALE: 'పురుషుడు',
    FEMALE: 'స్త్రీ',
    OTHER: 'ఇతర',
    EDUCATION: 'విద్య',
    MEDICAL: 'వైద్యం',
    BUSINESS: 'వ్యాపారం',
    HOME_IMPROVEMENT: 'ఇంటి మెరుగుదల',
    PERSONAL: 'వ్యక్తిగత',
    NOT_SPECIFIED: 'పేర్కొనలేదు',
    UNRATED: 'గ్రేడ్ నిర్ణయించలేదు',
    WALLET_DEPOSIT: 'వాలెట్ డిపాజిట్',
    WALLET_WITHDRAWAL: 'వాలెట్ విత్‌డ్రా',
    SIMULATED_FUNDING: 'అనుకరణ నిధుల సమీకరణ',
    FUNDING: 'నిధుల సమీకరణ',
    DISBURSEMENT: 'రుణ పంపిణీ',
    REPAYMENT: 'తిరిగి చెల్లింపు',
    INTEREST: 'వడ్డీ',
    REFUND: 'వాపసు',
    NON_BINARY: 'నాన్-బైనరీ',
    PREFER_NOT_TO_SAY: 'చెప్పదలచుకోలేదు',
    STUDENT: 'విద్యార్థి',
    SELF_EMPLOYED: 'స్వయం ఉపాధి',
    SALARIED: 'జీతభత్యం పొందేవారు',
  }
  const normalized = String(value || '').toUpperCase()
  return labels[normalized] || (normalized ? 'ఇతర వివరాలు' : '')
}

function downloadInvestmentReceipt(investment, transactions) {
  const rows = [
    ['పెట్టుబడి', investment._id],
    ['రుణం', investment.loan?._id],
    ['ఉద్దేశం', investment.loan?.purpose],
    ['పెట్టుబడి పెట్టిన అసలు మొత్తం', investment.amountInvested],
    ['అంచనా వడ్డీ', investment.expectedInterest],
    ['తిరిగి చెల్లించిన అసలు మొత్తం', investment.principalRepaid],
    ['ఆర్జించిన వడ్డీ', investment.interestEarned],
    [],
    ['రిఫరెన్స్', 'రకం', 'మొత్తం', 'స్థితి', 'తేదీ'],
    ...transactions.map((transaction) => [
      transaction.reference,
      transaction.type,
      transaction.amount,
      transaction.status,
      transaction.createdAt,
    ]),
  ]
  const csv = rows.map((row) => row.map((value) => {
    const text = String(value ?? '')
    const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text
    return `"${safeText.replaceAll('"', '""')}"`
  }).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `peerlend-investment-${investment._id.slice(-8)}-receipt.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

function LenderWorkflowPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { investmentId, loanId } = useParams()
  const [data, setData] = useState(null)
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [amount, setAmount] = useState('')
  const [page, setPage] = useState(1)
  const requestKey = `${location.pathname}:${investmentId || loanId || ''}:${page}`
  const loading = loadedKey !== requestKey

  const loadData = useCallback(async () => {
    try {
      let response
      if (investmentId) response = await lenderApi.getInvestment(investmentId)
      else if (loanId) response = await lenderApi.getRequest(loanId)
      else if (location.pathname === '/lender/requests') {
        response = await lenderApi.getRequests({ page, limit: 10 })
      }
      else if (location.pathname === '/lender/investments') {
        response = await lenderApi.getInvestments({ page, limit: 10 })
      } else if (location.pathname === '/lender/repayments') response = await lenderApi.getRepayments()
      else if (location.pathname === '/lender/wallet') response = await lenderApi.getWallet()
      else response = await lenderApi.getProfile()
      setData(response.data.data)
      setError('')
    } catch (requestError) {
      setData(null)
      setError(getApiErrorMessage(requestError, 'రుణదాత కార్యస్థలంలోని ఈ విభాగాన్ని లోడ్ చేయలేకపోయాం.'))
    } finally {
      setLoadedKey(requestKey)
    }
  }, [investmentId, loanId, location.pathname, page, requestKey])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    loadData()
  }, [loadData])
  usePeerLendSocket({
    loanFunded: loadData,
    repaymentMade: loadData,
    paymentReceived: loadData,
    walletUpdated: loadData,
    notificationCreated: loadData,
    loanUpdated: loadData,
  })

  async function submitReview(action, review) {
    setActionBusy(true)
    setError('')
    setNotice('')
    try {
      const { data: result } = await lenderApi.reviewRequest(loanId, { action, ...review })
      const notice = translateApiMessage(result.message)
      setNotice(notice)
      navigate('/lender/requests', { replace: true, state: { notice } })
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'రుణదాత సమీక్షను సేవ్ చేయలేకపోయాం.'))
    } finally {
      setActionBusy(false)
    }
  }

  async function submitWalletAction(event, action) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const request = action === 'deposit'
        ? lenderApi.addFunds(Number(amount))
        : lenderApi.requestWithdrawal(Number(amount))
      const result = await request
      setNotice(translateApiMessage(result.data.message))
      setAmount('')
      await loadData()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'వాలెట్ అభ్యర్థనను పూర్తి చేయలేకపోయాం.'))
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const result = await lenderApi.updateProfile(data.profile)
      setData((current) => ({ ...current, profile: result.data.data.profile }))
      setNotice(translateApiMessage(result.data.message))
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'ప్రొఫైల్ సెట్టింగ్‌లను సేవ్ చేయలేకపోయాం.'))
    }
  }

  function signOut() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'మీరు సైన్ అవుట్ అయ్యారు.' } })
  }

  const title = investmentId
    ? 'పెట్టుబడి వివరాలు'
    : loanId
      ? 'రుణగ్రహీత అభ్యర్థనను సమీక్షించండి'
      : location.pathname === '/lender/requests'
        ? 'సమీక్షించాల్సిన అభ్యర్థనలు'
        : ({ dashboard: 'డాష్‌బోర్డ్', investments: 'పెట్టుబడులు', repayments: 'తిరిగి చెల్లింపులు', wallet: 'వాలెట్', profile: 'ప్రొఫైల్' }[location.pathname.split('/').pop()] || 'రుణదాత కార్యస్థలం')

  return (
    <main className="lender-workflow-page">
      <header className="dashboard-nav lender-workflow-header">
        <Logo home />
        <LenderNavigation />
        <div className="lender-workflow-user">
          <strong>{user.name}</strong>
          <button type="button" className="button dashboard-logout" onClick={signOut}>లాగ్ అవుట్</button>
        </div>
      </header>
      <section className="lender-workflow-content">
        <div className="lender-workflow-heading">
          <div>
            <p className="section-eyebrow">రుణదాత కార్యస్థలం</p>
            <h1>{title}</h1>
          </div>
          {location.pathname === '/lender/wallet' && <span className="test-mode-badge">పరీక్షా విధానం · నిజమైన చెల్లింపులు లేవు</span>}
        </div>
        {error && <AuthMessage>{error}</AuthMessage>}
        {notice && <AuthMessage type="notice">{notice}</AuthMessage>}
        {loading ? (
          <div className="lender-workflow-loading" role="status">మీ ఖాతా రికార్డులను లోడ్ చేస్తున్నాం…</div>
        ) : loanId && data?.request ? (
          <RequestReview data={data} busy={actionBusy} onReview={submitReview} />
        ) : loanId ? (
          <div className="lender-workflow-empty">
            <h2>అభ్యర్థన అందుబాటులో లేదు</h2>
            <p>ఈ అభ్యర్థన నవీకరించబడి ఉండవచ్చు లేదా ఇకపై రుణదాత సమీక్ష కోసం వేచి ఉండకపోవచ్చు.</p>
            <Link className="button button-outline" to="/lender/requests">అభ్యర్థనల జాబితాకు తిరిగి వెళ్ళండి</Link>
          </div>
        ) : location.pathname === '/lender/requests' ? (
          <RequestInbox data={data} page={page} setPage={setPage} onRetry={loadData} />
        ) : investmentId && data?.investment ? (
          <InvestmentDetails data={data} />
        ) : location.pathname === '/lender/investments' ? (
          <InvestmentList data={data} page={page} setPage={setPage} />
        ) : location.pathname === '/lender/repayments' ? (
          <RepaymentOverview data={data} />
        ) : location.pathname === '/lender/wallet' ? (
          <WalletSection
            data={data}
            amount={amount}
            setAmount={setAmount}
            submitAction={submitWalletAction}
          />
        ) : (
          <ProfileSection data={data} setData={setData} saveProfile={saveProfile} />
        )}
      </section>
    </main>
  )
}

function RequestInbox({ data, page, setPage, onRetry }) {
  const requests = data?.requests || []
  const pagination = data?.pagination || { total: 0, totalPages: 0 }

  return (
    <>
      <section className="lender-request-guidance">
        <strong>ప్రతి అభ్యర్థన నిధుల మార్కెట్‌ప్లేస్‌కు చేరే ముందు సమీక్షించండి.</strong>
        <p>మొత్తం, ఉద్దేశం, తిరిగి చెల్లింపు కాలం, రుణగ్రహీత ప్రొఫైల్‌ను పరిశీలించండి. వివరాలపై స్పష్టత అవసరమైతే రుణగ్రహీతను సంప్రదించండి. రుణదాతలు సవరణలను కోరవచ్చు; రుణానికి నిధులు ఇవ్వడానికి నిర్వాహకుడు మాత్రమే ఆమోదించగలరు.</p>
      </section>
      {data === null ? (
        <div className="lender-workflow-empty">
          <h2>అభ్యర్థనలు అందుబాటులో లేవు</h2>
          <p>అభ్యర్థనల జాబితాను లోడ్ చేయలేకపోయాం. కొత్త రుణగ్రహీత దరఖాస్తులను చూడటానికి మళ్లీ ప్రయత్నించండి.</p>
          <button className="button button-outline" type="button" onClick={onRetry}>మళ్లీ ప్రయత్నించండి</button>
        </div>
      ) : requests.length ? (
        <div className="lender-request-list">
          {requests.map((request) => (
            <article className="lender-request-card" key={request._id}>
              <div className="lender-request-card-heading">
                <div>
                  <span className="lender-status-pill lender-status-submitted">{displayStatus(request.status)}</span>
                  <h2>{request.purpose}</h2>
                  <p>{request.applicationNumber} · సమర్పించిన తేదీ {date(request.createdAt)}</p>
                </div>
                <strong>{money(request.amount)}</strong>
              </div>
              <div className="lender-request-facts">
                <span><small>రుణగ్రహీత</small>{request.borrower?.name || 'రుణగ్రహీత'}</span>
                <span><small>KYC</small>{displayStatus(request.borrower?.kycStatus || 'UNKNOWN')}</span>
                <span><small>వర్గం</small>{displayEnum(request.purposeCategory || 'NOT_SPECIFIED')}</span>
                <span><small>కాలవ్యవధి</small>{request.duration} నెలలు · {displayEnum(request.repaymentFrequency)}</span>
                <span><small>ఇష్టపడే రేటు</small>{Number(request.preferredInterestRate || 0).toFixed(2)}% APR</span>
                <span><small>రిస్క్ / క్రెడిట్ స్కోర్</small>{displayEnum(request.riskGrade || 'UNRATED')}{request.riskScore ? ` · ${request.riskScore}` : ''}</span>
              </div>
              <p className="lender-request-summary">{request.description}</p>
              <Link className="button button-primary" to={`/lender/requests/${request._id}`}>అభ్యర్థనను తెరిచి సమీక్షించండి →</Link>
            </article>
          ))}
        </div>
      ) : (
        <div className="lender-workflow-empty">
          <h2>సమీక్ష కోసం అభ్యర్థనలు లేవు</h2>
          <p>కొత్త రుణగ్రహీత దరఖాస్తులు ఇక్కడ కనిపిస్తాయి; యాప్‌లో నోటిఫికేషన్ కూడా వస్తుంది.</p>
        </div>
      )}
      {pagination.totalPages > 1 && <div className="lender-workflow-pagination">
        <span>{pagination.total} అభ్యర్థనలు · పేజీ {page} / {pagination.totalPages}</span>
        <button className="button button-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>మునుపటి</button>
        <button className="button button-outline" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>తదుపరి</button>
      </div>}
    </>
  )
}

function LenderRequestDocument({ loanId, document }) {
  const [source, setSource] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''
    lenderApi.getRequestDocument(loanId, document._id)
      .then(({ data }) => {
        if (!active) return
        objectUrl = URL.createObjectURL(data)
        setSource(objectUrl)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'ఈ గోప్య పత్రాన్ని లోడ్ చేయలేకపోయాం.'))
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [loanId, document._id])

  return (
    <article className="lender-request-document">
      <strong>{displayEnum(document.type)}</strong>
      <span>{displayStatus(document.status)} · {Math.ceil(document.size / 1024)} KB</span>
      {error ? <p role="alert">{error}</p> : source ? (
        document.mimeType === 'application/pdf'
          ? <iframe title={`${displayEnum(document.type)} KYC పత్రం`} src={source} />
          : <img src={source} alt={`KYC కోసం అందించిన ${displayEnum(document.type)}`} />
      ) : <p role="status">గోప్య పత్రాన్ని లోడ్ చేస్తున్నాం…</p>}
      {source && <a href={source} target="_blank" rel="noreferrer">పత్రాన్ని తెరవండి</a>}
      {document.reviewReason && <p>{document.reviewReason}</p>}
    </article>
  )
}

function RequestReview({ data, busy, onReview }) {
  const { request: loan, kycApplication, documents = [] } = data
  const borrower = loan.borrower || {}
  const sections = [
    ['IDENTITY', 'గుర్తింపు'],
    ['ADDRESS', 'చిరునామా'],
    ['INCOME', 'ఆదాయం'],
    ['BANK', 'బ్యాంక్'],
    ['REFERENCES', 'సూచనలు'],
  ]
  const sectionDocumentTypes = {
    IDENTITY: ['PAN_CARD', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'SELFIE', 'SIGNATURE'],
    ADDRESS: ['ADDRESS_PROOF'],
    INCOME: ['INCOME_PROOF', 'LOAN_SUPPORT'],
    BANK: ['CANCELLED_CHEQUE'],
    REFERENCES: [],
  }
  const [items, setItems] = useState(() => Object.fromEntries(sections.map(([key]) => [
    key,
    { decision: '', remark: '', documentIds: [] },
  ])))
  const [reason, setReason] = useState('')
  const [validationError, setValidationError] = useState('')
  const canReview = ['PENDING', 'SUBMITTED', 'UNDER_REVIEW'].includes(loan.status)

  function updateItem(section, field, value) {
    setItems((current) => ({ ...current, [section]: { ...current[section], [field]: value } }))
    setValidationError('')
  }

  function submit(action) {
    const checklist = sections.map(([section]) => ({
      section,
      decision: items[section].decision,
      remark: items[section].remark.trim(),
      documentIds: items[section].documentIds,
    })).filter((item) => item.decision)
    const corrections = checklist.filter((item) => item.decision !== 'VERIFIED')
    if (['RETURN', 'REJECT'].includes(action) && reason.trim().length < 10) {
      setValidationError('ఈ అభ్యర్థనను తిరిగి పంపడానికి లేదా తిరస్కరించడానికి ముందు కనీసం 10 అక్షరాల సమగ్ర వ్యాఖ్యను నమోదు చేయండి.')
      return
    }
    if (action === 'SUBMIT' && checklist.length !== sections.length) {
      setValidationError('నిర్వాహకుడికి పంపే ముందు ఐదు విభాగాల్లో ప్రతిదానికి ఒక నిర్ణయాన్ని ఎంచుకోండి.')
      return
    }
    if (action === 'SUBMIT' && corrections.length) {
      setValidationError('నిర్వాహకుడికి పంపే ముందు ప్రతి విభాగాన్ని ధృవీకరించబడినదిగా గుర్తించండి. సమస్య ఉంటే సవరణ కోసం తిరిగి పంపండి.')
      return
    }
    if (action === 'RETURN' && !corrections.length) {
      setValidationError('ఈ అభ్యర్థనను తిరిగి పంపే ముందు కనీసం ఒక విభాగాన్ని ధృవీకరించలేదు లేదా సవరణ అవసరం అని గుర్తించండి.')
      return
    }
    if (action === 'RETURN' && corrections.some((item) => item.remark.length < 10)) {
      setValidationError('సవరణ కోసం గుర్తించిన ప్రతి విభాగానికి కనీసం 10 అక్షరాల సవరణ గమనికను జోడించండి.')
      return
    }
    setValidationError('')
    onReview(action, {
      items: checklist,
      reason: reason.trim(),
    })
  }

  return (
    <>
      <Link className="lender-request-back" to="/lender/requests">← అభ్యర్థనల జాబితాకు తిరిగి వెళ్ళండి</Link>
      <section className="lender-request-guidance">
        <strong>ఈ దరఖాస్తును, రుణగ్రహీత ధృవీకరించిన KYC సమాచారాన్ని సమీక్షించండి.</strong>
        <p>అభ్యర్థనను ముందుకు పంపే ముందు ప్రతి తనిఖీ విభాగాన్ని పూర్తి చేయండి. రుణదాత సమీక్ష నిధుల కోసం అభ్యర్థనను ఆమోదించదు; తుది ఆమోదం PeerLend నిర్వాహకుడిదే.</p>
      </section>
      <div className="lender-detail-summary lender-request-summary-grid">
        <article><span>అభ్యర్థించిన మొత్తం</span><strong>{money(loan.amount)}</strong></article>
        <article><span>రుణగ్రహీత KYC</span><strong>{displayStatus(borrower.kycStatus || 'UNKNOWN')}</strong></article>
        <article><span>అభ్యర్థించిన కాలవ్యవధి</span><strong>{loan.duration} నెలలు</strong></article>
        <article><span>ఇష్టపడే APR</span><strong>{Number(loan.preferredInterestRate || 0).toFixed(2)}%</strong></article>
      </div>
      <section className="lender-workflow-panel lender-request-review-panel">
        <div className="lender-panel-heading">
          <div>
            <p className="section-eyebrow">{loan.applicationNumber}</p>
            <h2>{loan.purpose}</h2>
            <p>{displayEnum(loan.purposeCategory || 'NOT_SPECIFIED')} · సమర్పించిన తేదీ {date(loan.createdAt)}</p>
          </div>
          <span className="lender-status-pill lender-status-submitted">{displayStatus(loan.status)}</span>
        </div>
        <h3>రుణగ్రహీత వివరణ</h3>
        <p className="lender-request-description">{loan.description}</p>
        <div className="lender-request-facts">
          <span><small>తిరిగి చెల్లింపు షెడ్యూల్</small>{displayEnum(loan.repaymentFrequency || 'NOT_SPECIFIED')}</span>
          <span><small>రిస్క్ గ్రేడ్</small>{displayEnum(loan.riskGrade || 'UNRATED')}</span>
        </div>
      </section>
      <section className="lender-workflow-panel lender-kyc-review">
        <div className="lender-panel-heading">
          <div><h2>రుణగ్రహీత KYC దరఖాస్తు</h2><p>{kycApplication?.status ? displayStatus(kycApplication.status) : 'KYC రికార్డు అందుబాటులో లేదు'} · సమర్పించిన తేదీ {date(kycApplication?.submittedAt)}</p></div>
          <strong>{displayEnum(kycApplication?.identity?.verificationMode || 'SANDBOX')} విధానం</strong>
        </div>
        {kycApplication ? (
          <>
            <div className="lender-kyc-review-grid">
              <article><h3>వ్యక్తిగత వివరాలు, చిరునామా</h3>
                <p>{borrower.name} · {kycApplication.personal?.dateOfBirth ? date(kycApplication.personal.dateOfBirth) : 'పుట్టిన తేదీ అందుబాటులో లేదు'} · {displayEnum(kycApplication.personal?.gender)}</p>
                <p>{kycApplication.personal?.currentAddress?.line1}, {kycApplication.personal?.currentAddress?.city}, {kycApplication.personal?.currentAddress?.state} {kycApplication.personal?.currentAddress?.pincode}</p>
                <p>శాశ్వత చిరునామా: {kycApplication.personal?.permanentSameAsCurrent ? 'ప్రస్తుత చిరునామానే' : `${kycApplication.personal?.permanentAddress?.line1 || ''}, ${kycApplication.personal?.permanentAddress?.city || ''}, ${kycApplication.personal?.permanentAddress?.state || ''}`}</p>
              </article>
              <article><h3>గుర్తింపు, బ్యాంక్ వివరాలు</h3>
                <p>PAN: {kycApplication.identity?.panMasked || '—'} · Aadhaar: {kycApplication.identity?.aadhaarMasked || '—'}</p>
                <p>{kycApplication.bank?.accountHolderName} · {kycApplication.bank?.bankName}</p>
                <p>ఖాతా: {kycApplication.bank?.accountNumberMasked || '—'} · IFSC {kycApplication.bank?.ifsc || '—'} · {kycApplication.bank?.branchName || ''}</p>
              </article>
              <article><h3>ఉద్యోగం, ఆదాయం</h3>
                <p>{displayEnum(kycApplication.employment?.type)} · {kycApplication.employment?.employerName} · {kycApplication.employment?.designation}</p>
                <p>నెలవారీ ఆదాయం {money(Number(kycApplication.employment?.monthlyIncome || 0) + Number(kycApplication.employment?.otherMonthlyIncome || 0))}</p>
                <p>నెలవారీ బాధ్యతలు {money(kycApplication.employment?.monthlyObligations)} · పని చిరునామా: {kycApplication.employment?.workAddress}</p>
              </article>
              <article><h3>సూచనలు, ప్రకటనలు</h3>
                {(kycApplication.references || []).map((reference, index) => <p key={`ref-${index}`}>{reference.name} · {reference.relationship} · {reference.phone}</p>)}
                <p>సమ్మతి నమోదు: {kycApplication.declarations?.declaredAt ? date(kycApplication.declarations.declaredAt) : 'లేదు'}</p>
                <p>సమాచార ఖచ్చితత్వం, క్రెడిట్ తనిఖీ, నిబంధనలు, గోప్యతకు అంగీకారం: {['informationAccurate', 'creditCheckConsent', 'termsAccepted', 'privacyAccepted'].every((key) => kycApplication.declarations?.[key]) ? 'అవును' : 'అసంపూర్ణం'}</p>
              </article>
            </div>
            <h3>KYC పత్రాలు</h3>
            <div className="lender-request-documents">
              {documents.length
                ? documents.map((document) => <LenderRequestDocument key={document._id} loanId={loan._id} document={document} />)
                : <p>ఈ దరఖాస్తుకు KYC పత్రాలు అందుబాటులో లేవు.</p>}
            </div>
          </>
        ) : <p>రుణగ్రహీత KYC దరఖాస్తును లోడ్ చేయలేకపోయాం.</p>}
      </section>
      <section className="lender-workflow-panel lender-borrower-contact">
        <h2>రుణగ్రహీత సంప్రదింపు</h2>
        <strong>{borrower.name || 'రుణగ్రహీత'}</strong>
        <div className="lender-contact-actions">
          {borrower.email && <a className="button button-outline" href={`mailto:${borrower.email}`}>ఇమెయిల్ {borrower.email}</a>}
          {borrower.phone && <a className="button button-outline" href={`tel:${borrower.phone}`}>కాల్ చేయండి {borrower.phone}</a>}
          {!borrower.email && !borrower.phone && <span>రుణగ్రహీత సంప్రదింపు వివరాలు అందుబాటులో లేవు.</span>}
        </div>
      </section>
      {canReview ? (
        <section className="lender-workflow-panel lender-review-checklist">
          <h2>ధృవీకరణ తనిఖీ జాబితా</h2>
          <p>ప్రతి విభాగాన్ని గుర్తించి, సమస్య ఉంటే గమనికను జోడించండి. సవరణ లేదా తిరస్కరణకు కారణం వివరించాలి.</p>
          {sections.map(([key, label]) => (
            <fieldset key={key}>
              <legend>{label}</legend>
              <label>నిర్ణయం
                <select value={items[key].decision} onChange={(event) => updateItem(key, 'decision', event.target.value)}>
                  <option value="" disabled>నిర్ణయాన్ని ఎంచుకోండి</option>
                  <option value="VERIFIED">ధృవీకరించబడింది</option>
                  <option value="NOT_VERIFIED">ధృవీకరించలేదు</option>
                  <option value="NEEDS_CORRECTION">సవరణ అవసరం</option>
                </select>
              </label>
              <label>వ్యాఖ్యలు
                <textarea maxLength={1000} rows={2} value={items[key].remark} onChange={(event) => updateItem(key, 'remark', event.target.value)} />
              </label>
              {documents.filter((document) => sectionDocumentTypes[key].includes(document.type)).length > 0 && (
                <div className="lender-document-checklist">
                  <span>సవరణ కోసం తిరిగి పంపాల్సిన పత్రాలు (ఐచ్ఛికం)</span>
                  {documents.filter((document) => sectionDocumentTypes[key].includes(document.type)).map((document) => (
                    <label key={document._id}>
                      <input
                        type="checkbox"
                        checked={items[key].documentIds.includes(document._id)}
                        onChange={(event) => updateItem(key, 'documentIds', event.target.checked
                          ? [...items[key].documentIds, document._id]
                          : items[key].documentIds.filter((id) => id !== document._id))}
                      />
                      {displayEnum(document.type)}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          ))}
          <label htmlFor="lender-review-reason">సమగ్ర వ్యాఖ్యలు / సూచనలు</label>
          <textarea id="lender-review-reason" maxLength={1000} rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setValidationError('') }} />
          <div className="lender-review-actions">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => submit('SUBMIT')}>సమీక్ష పూర్తి చేసి నిర్వాహకుడికి పంపండి</button>
            <button type="button" className="button button-outline" disabled={busy} onClick={() => submit('RETURN')}>సవరణ కోసం తిరిగి పంపండి</button>
            <button type="button" className="button button-outline lender-review-reject" disabled={busy} onClick={() => submit('REJECT')}>అభ్యర్థనను తిరస్కరించండి</button>
          </div>
          {validationError && <p className="lender-review-validation" role="alert">{validationError}</p>}
          {busy && <p role="status">రుణదాత సమీక్షను సేవ్ చేస్తున్నాం…</p>}
        </section>
      ) : (
        <section className="lender-workflow-panel">
          <h2>సమీక్ష స్థితి</h2>
          <p>ఈ అభ్యర్థన {displayStatus(loan.status)}; ఇకపై రుణదాత సమీక్ష కోసం వేచి లేదు.</p>
          {loan.rejectionReason && <p>{loan.rejectionReason}</p>}
        </section>
      )}
    </>
  )
}

function InvestmentList({ data, page, setPage }) {
  const investments = data?.investments || []
  const pagination = data?.pagination || { totalPages: 0 }
  return (
    <>
      {investments.length ? (
        <div className="lender-workflow-table-wrap">
          <table className="lender-workflow-table">
            <thead><tr><th>రుణం</th><th>రుణగ్రహీత</th><th>పెట్టుబడి</th><th>రేటు</th><th>కాలవ్యవధి</th><th>స్థితి</th><th>తదుపరి EMI</th><th>అందిన మొత్తం</th><th>అంచనా మొత్తం</th></tr></thead>
            <tbody>{investments.map((investment) => (
              <tr key={investment._id}>
                <td><Link to={`/lender/investments/${investment._id}`}>{investment.loan?.purpose || 'రుణ పెట్టుబడి'}</Link><small>#{investment.loan?._id?.slice(-8)}</small></td>
                <td>{investment.loan?.borrower?.initials || 'P.B.'}{investment.loan?.borrower?.kycVerified ? ' · KYC ధృవీకరించబడింది' : ''}</td>
                <td>{money(investment.amountInvested)}</td>
                <td>{Number(investment.loan?.interestRate || 0).toFixed(2)}%</td>
                <td>{investment.loan?.duration || 0} నెలలు</td>
                <td><span className={`lender-status-pill lender-status-${investment.status?.toLowerCase()}`}>{displayStatus(investment.status)}</span></td>
                <td>{date(investment.nextRepayment?.dueDate)}</td>
                <td>{money(Number(investment.principalRepaid) + Number(investment.interestEarned))}</td>
                <td>{money(Number(investment.amountInvested) + Number(investment.expectedInterest))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="lender-workflow-empty">
          <h2>ఇంకా పెట్టుబడులు లేవు</h2>
          <p>ఆమోదించిన రుణ అభ్యర్థనలు, వాటి నిధుల సమీకరణ పురోగతి మార్కెట్‌ప్లేస్‌లో అందుబాటులో ఉన్నాయి.</p>
          <Link className="button button-primary" to="/marketplace">మార్కెట్‌ప్లేస్‌ను చూడండి</Link>
        </div>
      )}
      {pagination.totalPages > 1 && <div className="lender-workflow-pagination">
        <span>పేజీ {page} / {pagination.totalPages}</span>
        <button className="button button-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>మునుపటి</button>
        <button className="button button-outline" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>తదుపరి</button>
      </div>}
    </>
  )
}

function InvestmentDetails({ data }) {
  const { investment, repayments = [], transactions = [] } = data
  return (
    <>
      <div className="lender-detail-summary">
        <article><span>పెట్టుబడి పెట్టిన అసలు మొత్తం</span><strong>{money(investment.amountInvested)}</strong></article>
        <article><span>అంచనా వడ్డీ</span><strong>{money(investment.expectedInterest)}</strong></article>
        <article><span>తిరిగి చెల్లించిన అసలు మొత్తం</span><strong>{money(investment.principalRepaid)}</strong></article>
        <article><span>ఆర్జించిన వడ్డీ</span><strong>{money(investment.interestEarned)}</strong></article>
      </div>
      <div className="lender-workflow-panel">
        <div className="lender-panel-heading">
          <div><h2>{investment.loan?.purpose || 'రుణ పెట్టుబడి'}</h2><p>{investment.loan?.borrower?.initials || 'P.B.'} · {investment.loan?.borrower?.kycVerified ? 'KYC ధృవీకరించబడింది' : 'KYC ధృవీకరణ పెండింగ్‌లో ఉంది'} · {investment.loan?.duration} నెలలు · {investment.loan?.interestRate}% వార్షిక వడ్డీ · {displayStatus(investment.status)}</p></div>
          <button className="button button-outline" type="button" onClick={() => downloadInvestmentReceipt(investment, transactions)}>రసీదు CSV డౌన్‌లోడ్ చేయండి</button>
        </div>
        <h3>EMI షెడ్యూల్, చెల్లింపుల వివరాలు</h3>
        {repayments.length ? <div className="lender-workflow-table-wrap">
          <table className="lender-workflow-table">
            <thead><tr><th>వాయిదా</th><th>చెల్లింపు తేదీ</th><th>అసలు మొత్తం</th><th>వడ్డీ</th><th>చెల్లించిన మొత్తం</th><th>స్థితి</th></tr></thead>
            <tbody>{repayments.map((repayment) => <tr key={repayment._id}>
              <td>EMI {repayment.installmentNumber}</td><td>{date(repayment.dueDate)}</td>
              <td>{money(repayment.principalAmount)}</td><td>{money(repayment.interestAmount)}</td>
              <td>{money(repayment.paidAmount)}</td><td>{displayStatus(repayment.status)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>ఇంకా EMI షెడ్యూల్ రూపొందించలేదు.</p>}
      </div>
      <div className="lender-workflow-panel">
        <h2>అందిన చెల్లింపుల వివరాలు</h2>
        {transactions.length ? transactions.map((transaction) => (
          <p className="lender-timeline-row" key={transaction._id}>
            <strong>{displayEnum(transaction.type)}</strong>
            <span>{money(transaction.amount)} · {date(transaction.createdAt)} · {transaction.reference}</span>
          </p>
        )) : <p>ఈ పెట్టుబడికి ఇంకా తిరిగి చెల్లింపులు అందలేదు.</p>}
      </div>
    </>
  )
}

function RepaymentOverview({ data }) {
  const upcoming = data?.upcoming || []
  const overdue = data?.overdue || []
  const received = data?.received || []
  return (
    <div className="lender-repayment-columns">
      <RepaymentGroup title="రాబోయేవి · తదుపరి 30 రోజులు" items={upcoming} />
      <RepaymentGroup title="గడువు దాటినవి" items={overdue} overdue />
      <section className="lender-workflow-panel">
        <h2>అందిన తిరిగి చెల్లింపులు, ఆదాయం</h2>
        {received.length ? received.map((item) => (
          <p className="lender-timeline-row" key={item._id}>
            <strong>{item.type === 'INTEREST' ? 'ఆర్జించిన వడ్డీ' : 'అందిన అసలు మొత్తం'}</strong>
            <span>{item.loan?.purpose || 'రుణం'} · {money(item.amount)} · {date(item.createdAt)}</span>
          </p>
        )) : <p>ఇంకా తిరిగి చెల్లింపు ఆదాయం నమోదు కాలేదు.</p>}
      </section>
    </div>
  )
}

function RepaymentGroup({ title, items, overdue = false }) {
  return (
    <section className="lender-workflow-panel">
      <h2>{title}</h2>
      {items.length ? items.map((item) => (
        <article className={`lender-repayment-row${overdue ? ' is-overdue' : ''}`} key={item._id}>
          <strong>{item.loan?.purpose || 'రుణ తిరిగి చెల్లింపు'}</strong>
          <span>EMI {item.installmentNumber} · చెల్లింపు తేదీ {date(item.dueDate)}</span>
          {overdue && <span>{item.daysOverdue || 1} రోజులు గడువు దాటింది</span>}
          <b>{money(Math.max(0, item.lenderAmount - item.lenderReceived))}</b>
        </article>
      )) : <p>{overdue ? 'గడువు దాటిన వాయిదాలు లేవు.' : 'ఈ వ్యవధిలో చెల్లించాల్సిన వాయిదాలు లేవు.'}</p>}
    </section>
  )
}

function WalletSection({ data, amount, setAmount, submitAction }) {
  return (
    <>
      <div className="lender-detail-summary">
        <article><span>అందుబాటులో ఉన్న బ్యాలెన్స్</span><strong>{money(data?.availableBalance)}</strong></article>
        <article><span>పెట్టుబడుల్లో నిలిపిన మొత్తం</span><strong>{money(data?.lockedAmount)}</strong></article>
        <article><span>ఆర్జించిన వడ్డీ</span><strong>{money(data?.totalReturns)}</strong></article>
        <article><span>పెండింగ్ విత్‌డ్రాలు</span><strong>{money(data?.pendingWithdrawals)}</strong></article>
      </div>
      <p className="lender-test-mode-note">పరీక్షా విధానం మాత్రమే: వాలెట్ ఎంట్రీలు డేటాబేస్‌లోని అనుకరణ లావాదేవీలు. బయటి చెల్లింపు గేట్‌వే లేదా నిజమైన డబ్బు అనుసంధానించలేదు.</p>
      <div className="lender-wallet-actions">
        <form className="lender-workflow-panel" onSubmit={(event) => submitAction(event, 'deposit')}>
          <h2>పరీక్షా నిధులు జోడించండి</h2>
          <label htmlFor="wallet-deposit">మొత్తం</label>
          <input id="wallet-deposit" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <button className="button button-primary" type="submit">నిధులు జోడించండి</button>
        </form>
        <form className="lender-workflow-panel" onSubmit={(event) => submitAction(event, 'withdraw')}>
          <h2>విత్‌డ్రా అభ్యర్థించండి</h2>
          <label htmlFor="wallet-withdraw">మొత్తం</label>
          <input id="wallet-withdraw" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <button className="button button-outline" type="submit">నిర్వాహకుడి ఆమోదం కోరండి</button>
          <p>నిర్వాహకుడు సమీక్షించే వరకు విత్‌డ్రాలు పెండింగ్‌లో ఉంటాయి.</p>
        </form>
      </div>
      <section className="lender-workflow-panel">
        <h2>వాలెట్ లావాదేవీలు</h2>
        {(data?.transactions || []).length ? <div className="lender-workflow-table-wrap">
          <table className="lender-workflow-table"><thead><tr><th>రిఫరెన్స్</th><th>రకం</th><th>మొత్తం</th><th>స్థితి</th><th>తేదీ</th></tr></thead>
            <tbody>{data.transactions.map((transaction) => <tr key={transaction._id}>
              <td>{transaction.reference}</td><td>{displayEnum(transaction.type)}</td><td>{money(transaction.amount)}</td><td>{displayStatus(transaction.status)}</td><td>{date(transaction.createdAt)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>వాలెట్ లావాదేవీలు ఏవీ నమోదు కాలేదు.</p>}
      </section>
    </>
  )
}

function ProfileSection({ data, setData, saveProfile }) {
  const profile = data?.profile
  if (!profile) return <div className="lender-workflow-empty"><p>ప్రొఫైల్ వివరాలు అందుబాటులో లేవు.</p></div>
  function updateBank(field, value) {
    setData((current) => ({
      ...current,
      profile: { ...current.profile, bankDetails: { ...current.profile.bankDetails, [field]: value } },
    }))
  }
  function updatePreference(field, value) {
    setData((current) => ({
      ...current,
      profile: { ...current.profile, notificationPreferences: { ...current.profile.notificationPreferences, [field]: value } },
    }))
  }
  return (
    <form className="lender-workflow-panel lender-profile-form" onSubmit={saveProfile}>
      <h2>ఖాతా వివరాలు</h2>
      <div className="lender-profile-grid">
        <label>పేరు<input value={profile.name} readOnly /></label>
        <label>ఇమెయిల్<input value={profile.email} readOnly /></label>
        <label>ఫోన్<input value={profile.phone} readOnly /></label>
        <label>రుణదాత ID<input value={profile.lenderId || ''} readOnly /></label>
        <label>KYC స్థితి<input value={displayStatus(profile.kycStatus || 'NOT_SUBMITTED')} readOnly /></label>
      </div>
      <h2>బ్యాంక్ వివరాలు (చివరి నాలుగు అంకెలు మాత్రమే)</h2>
      <div className="lender-profile-grid">
        <label>బ్యాంక్ పేరు<input maxLength="100" value={profile.bankDetails?.bankName || ''} onChange={(event) => updateBank('bankName', event.target.value)} /></label>
        <label>ఖాతాదారుడి పేరు<input maxLength="100" value={profile.bankDetails?.accountHolder || ''} onChange={(event) => updateBank('accountHolder', event.target.value)} /></label>
        <label>ఖాతా చివరి నాలుగు అంకెలు<input inputMode="numeric" pattern="[0-9]{4}" maxLength="4" value={profile.bankDetails?.accountNumberLast4 || ''} onChange={(event) => updateBank('accountNumberLast4', event.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
      </div>
      <h2>నోటిఫికేషన్ ప్రాధాన్యతలు</h2>
      <div className="lender-preference-options">
        <label><input type="checkbox" checked={profile.notificationPreferences?.inApp !== false} onChange={(event) => updatePreference('inApp', event.target.checked)} /> యాప్‌లో నోటిఫికేషన్‌లు</label>
        <label><input type="checkbox" checked={Boolean(profile.notificationPreferences?.email)} onChange={(event) => updatePreference('email', event.target.checked)} /> ఇమెయిల్ నోటిఫికేషన్‌లు</label>
      </div>
      <div className="lender-profile-actions">
        <button className="button button-primary" type="submit">సెట్టింగ్‌లను సేవ్ చేయండి</button>
        <Link className="button button-outline" to="/change-password">పాస్‌వర్డ్ మార్చండి</Link>
      </div>
    </form>
  )
}

export default LenderWorkflowPage
