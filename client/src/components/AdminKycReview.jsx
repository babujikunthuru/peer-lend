import { useEffect, useState } from 'react'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { adminApi, getApiErrorMessage, kycApi } from '../services/api.js'
import './AdminKycReview.css'

const statusLabels = {
  APPROVED: 'ఆమోదించబడింది',
  DRAFT: 'డ్రాఫ్ట్',
  REJECTED: 'తిరస్కరించబడింది',
  RESUBMISSION_REQUIRED: 'మళ్లీ సమర్పించాలి',
  SUBMITTED: 'సమర్పించబడింది',
  UNDER_REVIEW: 'సమీక్షలో ఉంది',
  VERIFIED: 'ధృవీకరించబడింది',
}
const statusLabel = (value) => statusLabels[value] || value
const roleLabel = (value) => ({
  ADMIN: 'నిర్వాహకుడు',
  BORROWER: 'రుణగ్రహీత',
  LENDER: 'రుణదాత',
  BOTH: 'రుణగ్రహీత మరియు రుణదాత',
}[value] || value)
const documentLabel = (value) => ({
  AADHAAR: 'ఆధార్',
  AADHAAR_CARD: 'ఆధార్ కార్డు',
  AADHAAR_BACK: 'ఆధార్ వెనుక వైపు',
  AADHAAR_FRONT: 'ఆధార్ ముందు వైపు',
  ADDRESS_PROOF: 'చిరునామా రుజువు',
  BANK_STATEMENT: 'బ్యాంక్ స్టేట్‌మెంట్',
  CANCELLED_CHEQUE: 'రద్దు చేసిన చెక్కు',
  INCOME_PROOF: 'ఆదాయ రుజువు',
  LOAN_SUPPORT: 'రుణ సహాయక పత్రం',
  PAN: 'PAN',
  PAN_CARD: 'PAN కార్డు',
  SELFIE: 'సెల్ఫీ',
  SIGNATURE: 'సంతకం',
}[value] || 'KYC పత్రం')
const employmentLabel = (value) => ({
  BUSINESS: 'వ్యాపారం',
  OTHER: 'ఇతరులు',
  SALARIED: 'జీతభత్య ఉద్యోగం',
  SELF_EMPLOYED: 'స్వయం ఉపాధి',
}[value] || value)

function PrivateDocument({ document, onReview }) {
  const [source, setSource] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''
    kycApi.getDocument(document._id)
      .then(({ data }) => {
        if (!active) return
        objectUrl = URL.createObjectURL(data)
        setSource(objectUrl)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'ఈ ప్రైవేట్ పత్రాన్ని లోడ్ చేయలేకపోయాం.'))
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [document._id])

  async function review(decision) {
    let reason = ''
    if (decision === 'reject') {
      reason = window.prompt('ఈ పత్రాన్ని తిరస్కరించడానికి కారణం:')
      if (reason === null) return
      if (!reason.trim()) return
    }
    await onReview(document, decision, reason)
  }

  return (
    <article className="admin-kyc-document">
      <header><div><strong>{documentLabel(document.type)}</strong><span>{statusLabel(document.status)} · {(document.size / 1024).toFixed(0)} KB</span></div><small>{document.originalName}</small></header>
      {error ? <p className="admin-kyc-inline-error">{error}</p> : !source ? <div className="admin-kyc-preview-loading">ప్రైవేట్ ఫైల్ లోడ్ అవుతోంది…</div> : document.mimeType === 'application/pdf'
        ? <iframe title={`${documentLabel(document.type)} KYC పత్రం`} src={source} />
        : <img src={source} alt={`${documentLabel(document.type)} KYC కోసం సమర్పించిన పత్రం`} />}
      {document.reviewReason && <p className="admin-kyc-review-reason">{document.reviewReason}</p>}
      {document.status !== 'APPROVED' && <div className="admin-kyc-doc-actions">
        <button type="button" onClick={() => review('approve')}>ఆమోదించండి</button>
        <button type="button" className="is-reject" onClick={() => review('reject')}>తిరస్కరించండి</button>
      </div>}
    </article>
  )
}

function AdminKycReview({ applicationIdToOpen, onReviewed }) {
  const [status, setStatus] = useState('SUBMITTED')
  const [applications, setApplications] = useState([])
  const [selected, setSelected] = useState(null)
  const [reason, setReason] = useState('')
  const [requiredFixesText, setRequiredFixesText] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadQueue(nextStatus = status) {
    setLoading(true)
    setError('')
    try {
      const { data } = await adminApi.getKycApplications(nextStatus === 'ALL' ? {} : { status: nextStatus })
      setApplications(data.data.applications)
      if (selected) {
        const fresh = data.data.applications.find((item) => item._id === selected._id)
        if (fresh) {
          const detail = await adminApi.getKycApplication(fresh._id)
          setSelected(detail.data.data.application)
        } else {
          setSelected(null)
        }
      }
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'KYC సమీక్ష వరుసను లోడ్ చేయలేకపోయాం.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    adminApi.getKycApplications(status === 'ALL' ? {} : { status })
      .then(({ data }) => { if (active) setApplications(data.data.applications) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'KYC సమీక్ష వరుసను లోడ్ చేయలేకపోయాం.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [status])
  useEffect(() => {
    if (!applicationIdToOpen) return undefined
    let active = true
    adminApi.getKycApplication(applicationIdToOpen)
      .then(({ data }) => {
        if (!active) return
        setSelected(data.data.application)
        setReason(data.data.application.reviewReason || '')
        setRequiredFixesText((data.data.application.requiredFixes || []).join('\n'))
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'లింక్ చేసిన KYC దరఖాస్తును తెరవలేకపోయాం.'))
      })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [applicationIdToOpen])
  usePeerLendSocket({
    adminActivity: (event) => {
      if (event?.type === 'KYC_SUBMITTED') loadQueue()
    },
  })

  async function openApplication(application) {
    setBusy(true)
    setError('')
    try {
      const { data } = await adminApi.getKycApplication(application._id)
      setSelected(data.data.application)
      setReason(data.data.application.reviewReason || '')
      setRequiredFixesText((data.data.application.requiredFixes || []).join('\n'))
      setNotice('')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'ఈ KYC దరఖాస్తును తెరవలేకపోయాం.'))
    } finally {
      setBusy(false)
    }
  }

  async function reviewDocument(document, decision, documentReason) {
    setBusy(true)
    setError('')
    try {
      await adminApi.reviewKycDocument(selected._id, document._id, decision, { reason: documentReason })
      await openApplication(selected)
      setNotice(decision === 'approve'
        ? 'పత్రం ఆమోదించబడింది; ఆడిట్ లాగ్‌లో నమోదు చేయబడింది.'
        : 'పత్రం తిరస్కరించబడింది; ఆడిట్ లాగ్‌లో నమోదు చేయబడింది.')
      onReviewed()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'పత్ర సమీక్షను నవీకరించలేకపోయాం.'))
    } finally {
      setBusy(false)
    }
  }

  async function reviewApplication(decision) {
    if (['REJECTED', 'RESUBMISSION_REQUIRED'].includes(decision) && !reason.trim()) {
      setError('తిరస్కరణకు లేదా కోరిన మార్పులకు కారణాన్ని నమోదు చేయండి.')
      return
    }
    const requiredFixes = requiredFixesText.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await adminApi.reviewKyc(selected._id, { decision, reason, requiredFixes })
      setSelected(data.data.application)
      setNotice({
        UNDER_REVIEW: 'KYC దరఖాస్తు సమీక్షలోకి తీసుకోబడింది.',
        VERIFIED: 'KYC ధృవీకరించబడింది.',
        RESUBMISSION_REQUIRED: 'మార్పుల కోసం KYC దరఖాస్తు తిరిగి పంపబడింది.',
        REJECTED: 'KYC దరఖాస్తు తిరస్కరించబడింది.',
      }[decision] || 'KYC సమీక్ష నవీకరించబడింది.')
      await loadQueue()
      onReviewed()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'KYC స్థితిని నవీకరించలేకపోయాం.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-kyc-workspace">
      <div className="admin-kyc-toolbar">
        <label>స్థితి వడపోత
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="SUBMITTED">సమర్పించబడింది</option>
            <option value="UNDER_REVIEW">సమీక్షలో ఉంది</option>
            <option value="RESUBMISSION_REQUIRED">మళ్లీ సమర్పించాలి</option>
            <option value="ALL">అన్ని దరఖాస్తులు</option>
          </select>
        </label>
        <button type="button" onClick={() => loadQueue()} disabled={loading}>{loading ? 'లోడ్ అవుతోంది…' : 'వరుసను రిఫ్రెష్ చేయండి'}</button>
      </div>
      {error && <div className="admin-kyc-error" role="alert">{error}</div>}
      {notice && <div className="admin-kyc-notice" role="status">{notice}</div>}
      <div className="admin-kyc-layout">
        <section className="admin-kyc-queue">
          <h2>దరఖాస్తులు ({applications.length})</h2>
          {loading ? <p>సమీక్ష వరుస లోడ్ అవుతోంది…</p> : applications.length === 0 ? <p>ఈ స్థితికి సరిపడే KYC దరఖాస్తులు లేవు.</p> : applications.map((item) => (
            <button type="button" key={item._id} className={`admin-kyc-queue-item${selected?._id === item._id ? ' is-selected' : ''}`} onClick={() => openApplication(item)}>
              <strong>{item.borrower?.name || 'దరఖాస్తుదారు ఖాతా'}</strong>
              <span>{item.borrower?.email}</span>
              <small>{roleLabel(item.borrower?.role || 'ఖాతా')} · {statusLabel(item.status)} · {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString('te-IN') : 'డ్రాఫ్ట్'}</small>
            </button>
          ))}
        </section>
        <section className="admin-kyc-details">
          {!selected ? <div className="admin-kyc-placeholder">ప్రొఫైల్, ప్రైవేట్ పత్రాలను సమీక్షించడానికి దరఖాస్తును ఎంచుకోండి.</div> : (
            <>
              <div className="admin-kyc-profile-heading"><div><p>{roleLabel(selected.borrower?.role || 'ఖాతా')} · {statusLabel(selected.status)}</p><h2>{selected.borrower?.name}</h2><span>{selected.borrower?.email} · {selected.borrower?.phone}</span></div><strong>{selected.identity?.verificationMode === 'SANDBOX' || !selected.identity?.verificationMode ? 'పరీక్షా' : selected.identity.verificationMode} మోడ్</strong></div>
              <div className="admin-kyc-profile-grid">
                <article><h3>వ్యక్తిగత వివరాలు</h3><p>పుట్టిన తేదీ: {selected.personal?.dateOfBirth ? new Date(selected.personal.dateOfBirth).toLocaleDateString('te-IN') : '—'}</p><p>{{ MALE: 'పురుషుడు', FEMALE: 'స్త్రీ', OTHER: 'ఇతరులు' }[selected.personal?.gender] || selected.personal?.gender} · {{ MARRIED: 'వివాహితులు', SINGLE: 'అవివాహితులు', DIVORCED: 'విడాకులు పొందినవారు', WIDOWED: 'వితంతువు' }[selected.personal?.maritalStatus] || selected.personal?.maritalStatus}</p><p>{selected.personal?.currentAddress?.line1}, {selected.personal?.currentAddress?.city}, {selected.personal?.currentAddress?.state} {selected.personal?.currentAddress?.pincode}</p></article>
                <article><h3>గుర్తింపు & బ్యాంక్</h3><p>PAN: {selected.identity?.panMasked || '—'}</p><p>Aadhaar: {selected.identity?.aadhaarMasked || '—'}</p><p>{selected.bank?.bankName} · {selected.bank?.accountNumberMasked}</p><p>IFSC: {selected.bank?.ifsc || '—'}</p></article>
                <article><h3>ఉద్యోగం & చెల్లింపు సామర్థ్యం</h3><p>{employmentLabel(selected.employment?.type)} · {selected.employment?.employerName}</p><p>ఆదాయం: {Number(selected.employment?.monthlyIncome || 0).toLocaleString('te-IN')}</p><p>ప్రస్తుత EMIలు: {Number(selected.employment?.monthlyObligations || 0).toLocaleString('te-IN')}</p><p>ఆదాయానికి రుణ నిష్పత్తి: {selected.employment?.monthlyIncome ? `${Math.round((Number(selected.employment.monthlyObligations || 0) / Number(selected.employment.monthlyIncome)) * 10000) / 100}%` : '—'}</p></article>
              </div>
              <div className="admin-kyc-documents">
                <h3>ప్రైవేట్ పత్రాలు · యజమాని/నిర్వాహకుడికి మాత్రమే ప్రాప్యత</h3>
                {selected.documents?.length ? selected.documents.map((document) => <PrivateDocument key={document._id} document={document} onReview={reviewDocument} />) : <p>ఏ పత్రాలూ అప్‌లోడ్ చేయలేదు.</p>}
              </div>
              <div className="admin-kyc-final-review">
                <label>సమీక్ష కారణం / సందేశం<textarea rows="3" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} /></label>
                <label>అవసరమైన సవరణలు, ఒక్కో వరుసలో ఒకటి<textarea rows="3" value={requiredFixesText} onChange={(event) => setRequiredFixesText(event.target.value)} /></label>
                <div>
                  <button type="button" disabled={busy} onClick={() => reviewApplication('UNDER_REVIEW')}>సమీక్షలో ఉన్నట్లు గుర్తించండి</button>
                  <button type="button" disabled={busy} onClick={() => reviewApplication('VERIFIED')}>KYC ధృవీకరించండి</button>
                  <button type="button" className="is-warning" disabled={busy} onClick={() => reviewApplication('RESUBMISSION_REQUIRED')}>మార్పులను కోరండి</button>
                  <button type="button" className="is-reject" disabled={busy} onClick={() => reviewApplication('REJECTED')}>తిరస్కరించండి</button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

export default AdminKycReview
