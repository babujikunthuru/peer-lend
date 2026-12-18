import { useEffect, useState } from 'react'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { adminApi, getApiErrorMessage, kycApi } from '../services/api.js'
import './AdminKycReview.css'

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
        if (active) setError(getApiErrorMessage(requestError, 'Could not load this private document.'))
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [document._id])

  async function review(decision) {
    let reason = ''
    if (decision === 'reject') {
      reason = window.prompt('Reason for rejecting this document:')
      if (reason === null) return
      if (!reason.trim()) return
    }
    await onReview(document, decision, reason)
  }

  return (
    <article className="admin-kyc-document">
      <header><div><strong>{document.type.replaceAll('_', ' ')}</strong><span>{document.status} · {(document.size / 1024).toFixed(0)} KB</span></div><small>{document.originalName}</small></header>
      {error ? <p className="admin-kyc-inline-error">{error}</p> : !source ? <div className="admin-kyc-preview-loading">Loading private file…</div> : document.mimeType === 'application/pdf'
        ? <iframe title={`${document.type} KYC document`} src={source} />
        : <img src={source} alt={`${document.type} provided for KYC`} />}
      {document.reviewReason && <p className="admin-kyc-review-reason">{document.reviewReason}</p>}
      {document.status !== 'APPROVED' && <div className="admin-kyc-doc-actions">
        <button type="button" onClick={() => review('approve')}>Approve</button>
        <button type="button" className="is-reject" onClick={() => review('reject')}>Reject</button>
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
      setError(getApiErrorMessage(requestError, 'Could not load the KYC review queue.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    adminApi.getKycApplications(status === 'ALL' ? {} : { status })
      .then(({ data }) => { if (active) setApplications(data.data.applications) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Could not load the KYC review queue.')) })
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
        if (active) setError(getApiErrorMessage(requestError, 'Could not open the linked KYC application.'))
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
      setError(getApiErrorMessage(requestError, 'Could not open this KYC application.'))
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
      setNotice(`Document ${decision}d and recorded in the audit log.`)
      onReviewed()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Could not update the document review.'))
    } finally {
      setBusy(false)
    }
  }

  async function reviewApplication(decision) {
    if (['REJECTED', 'RESUBMISSION_REQUIRED'].includes(decision) && !reason.trim()) {
      setError('Enter a reason for rejection or requested changes.')
      return
    }
    const requiredFixes = requiredFixesText.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await adminApi.reviewKyc(selected._id, { decision, reason, requiredFixes })
      setSelected(data.data.application)
      setNotice(data.message)
      await loadQueue()
      onReviewed()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Could not update KYC status.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-kyc-workspace">
      <div className="admin-kyc-toolbar">
        <label>Status filter
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under review</option>
            <option value="RESUBMISSION_REQUIRED">Resubmission required</option>
            <option value="ALL">All applications</option>
          </select>
        </label>
        <button type="button" onClick={() => loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</button>
      </div>
      {error && <div className="admin-kyc-error" role="alert">{error}</div>}
      {notice && <div className="admin-kyc-notice" role="status">{notice}</div>}
      <div className="admin-kyc-layout">
        <section className="admin-kyc-queue">
          <h2>Applications ({applications.length})</h2>
          {loading ? <p>Loading review queue…</p> : applications.length === 0 ? <p>No KYC applications match this status.</p> : applications.map((item) => (
            <button type="button" key={item._id} className={`admin-kyc-queue-item${selected?._id === item._id ? ' is-selected' : ''}`} onClick={() => openApplication(item)}>
              <strong>{item.borrower?.name || 'Applicant account'}</strong>
              <span>{item.borrower?.email}</span>
              <small>{item.borrower?.role || 'Account'} · {item.status} · {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'Draft'}</small>
            </button>
          ))}
        </section>
        <section className="admin-kyc-details">
          {!selected ? <div className="admin-kyc-placeholder">Select an application to review its profile and private documents.</div> : (
            <>
              <div className="admin-kyc-profile-heading"><div><p>{selected.borrower?.role || 'Account'} · {selected.status}</p><h2>{selected.borrower?.name}</h2><span>{selected.borrower?.email} · {selected.borrower?.phone}</span></div><strong>{selected.identity?.verificationMode || 'SANDBOX'} MODE</strong></div>
              <div className="admin-kyc-profile-grid">
                <article><h3>Personal</h3><p>DOB: {selected.personal?.dateOfBirth ? new Date(selected.personal.dateOfBirth).toLocaleDateString() : '—'}</p><p>{selected.personal?.gender} · {selected.personal?.maritalStatus}</p><p>{selected.personal?.currentAddress?.line1}, {selected.personal?.currentAddress?.city}, {selected.personal?.currentAddress?.state} {selected.personal?.currentAddress?.pincode}</p></article>
                <article><h3>Identity & bank</h3><p>PAN: {selected.identity?.panMasked || '—'}</p><p>Aadhaar: {selected.identity?.aadhaarMasked || '—'}</p><p>{selected.bank?.bankName} · {selected.bank?.accountNumberMasked}</p><p>IFSC: {selected.bank?.ifsc || '—'}</p></article>
                <article><h3>Employment & affordability</h3><p>{selected.employment?.type} · {selected.employment?.employerName}</p><p>Income: {Number(selected.employment?.monthlyIncome || 0).toLocaleString()}</p><p>Existing EMIs: {Number(selected.employment?.monthlyObligations || 0).toLocaleString()}</p><p>Debt-to-income: {selected.employment?.monthlyIncome ? `${Math.round((Number(selected.employment.monthlyObligations || 0) / Number(selected.employment.monthlyIncome)) * 10000) / 100}%` : '—'}</p></article>
              </div>
              <div className="admin-kyc-documents">
                <h3>Private documents · owner/admin access only</h3>
                {selected.documents?.length ? selected.documents.map((document) => <PrivateDocument key={document._id} document={document} onReview={reviewDocument} />) : <p>No documents have been uploaded.</p>}
              </div>
              <div className="admin-kyc-final-review">
                <label>Review reason / message<textarea rows="3" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} /></label>
                <label>Required corrections, one per line<textarea rows="3" value={requiredFixesText} onChange={(event) => setRequiredFixesText(event.target.value)} /></label>
                <div>
                  <button type="button" disabled={busy} onClick={() => reviewApplication('UNDER_REVIEW')}>Mark under review</button>
                  <button type="button" disabled={busy} onClick={() => reviewApplication('VERIFIED')}>Verify KYC</button>
                  <button type="button" className="is-warning" disabled={busy} onClick={() => reviewApplication('RESUBMISSION_REQUIRED')}>Request changes</button>
                  <button type="button" className="is-reject" disabled={busy} onClick={() => reviewApplication('REJECTED')}>Reject</button>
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
