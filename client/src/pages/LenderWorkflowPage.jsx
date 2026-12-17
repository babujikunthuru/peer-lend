import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import LenderNavigation from '../components/LenderNavigation.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import './LenderWorkflowPage.css'

const money = (value) => new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
}).format(Number(value) || 0)

function date(value) {
  if (!value) return 'Not scheduled'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 'Not scheduled' : parsed.toLocaleDateString()
}

function downloadInvestmentReceipt(investment, transactions) {
  const rows = [
    ['Investment', investment._id],
    ['Loan', investment.loan?._id],
    ['Purpose', investment.loan?.purpose],
    ['Principal invested', investment.amountInvested],
    ['Expected interest', investment.expectedInterest],
    ['Principal repaid', investment.principalRepaid],
    ['Interest earned', investment.interestEarned],
    [],
    ['Reference', 'Type', 'Amount', 'Status', 'Date'],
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
      setError(getApiErrorMessage(requestError, 'Could not load this lender workspace section.'))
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
      setNotice(result.message)
      navigate('/lender/requests', { replace: true, state: { notice: result.message } })
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'The lender review could not be saved.'))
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
      setNotice(result.data.message)
      setAmount('')
      await loadData()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'The wallet request could not be completed.'))
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const result = await lenderApi.updateProfile(data.profile)
      setData((current) => ({ ...current, profile: result.data.data.profile }))
      setNotice(result.data.message)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Profile settings could not be saved.'))
    }
  }

  function signOut() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'You have been signed out.' } })
  }

  const title = investmentId
    ? 'Investment details'
    : loanId
      ? 'Review borrower request'
      : location.pathname === '/lender/requests'
        ? 'Requests to review'
        : location.pathname.split('/').pop().replace(/^\w/, (letter) => letter.toUpperCase())

  return (
    <main className="lender-workflow-page">
      <header className="dashboard-nav lender-workflow-header">
        <Logo home />
        <LenderNavigation />
        <div className="lender-workflow-user">
          <strong>{user.name}</strong>
          <button type="button" className="button dashboard-logout" onClick={signOut}>Log out</button>
        </div>
      </header>
      <section className="lender-workflow-content">
        <div className="lender-workflow-heading">
          <div>
            <p className="section-eyebrow">Lender workspace</p>
            <h1>{title}</h1>
          </div>
          {location.pathname === '/lender/wallet' && <span className="test-mode-badge">TEST MODE · NO REAL PAYMENTS</span>}
        </div>
        {error && <AuthMessage>{error}</AuthMessage>}
        {notice && <AuthMessage type="notice">{notice}</AuthMessage>}
        {loading ? (
          <div className="lender-workflow-loading" role="status">Loading your account records…</div>
        ) : loanId && data?.request ? (
          <RequestReview data={data} busy={actionBusy} onReview={submitReview} />
        ) : loanId ? (
          <div className="lender-workflow-empty">
            <h2>Request unavailable</h2>
            <p>This request may have been updated or is no longer waiting for lender review.</p>
            <Link className="button button-outline" to="/lender/requests">Return to request inbox</Link>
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
        <strong>Review each request before it reaches the funding marketplace.</strong>
        <p>Check the amount, purpose, repayment term and borrower profile. Contact the borrower if details need clarification. Lenders can request corrections; only an administrator can approve a loan for funding.</p>
      </section>
      {data === null ? (
        <div className="lender-workflow-empty">
          <h2>Requests unavailable</h2>
          <p>We couldn’t load the request inbox. Try again to check for new borrower applications.</p>
          <button className="button button-outline" type="button" onClick={onRetry}>Try again</button>
        </div>
      ) : requests.length ? (
        <div className="lender-request-list">
          {requests.map((request) => (
            <article className="lender-request-card" key={request._id}>
              <div className="lender-request-card-heading">
                <div>
                  <span className="lender-status-pill lender-status-submitted">{request.status.replaceAll('_', ' ')}</span>
                  <h2>{request.purpose}</h2>
                  <p>{request.applicationNumber} · Submitted {date(request.createdAt)}</p>
                </div>
                <strong>{money(request.amount)}</strong>
              </div>
              <div className="lender-request-facts">
                <span><small>Borrower</small>{request.borrower?.name || 'Borrower'}</span>
                <span><small>KYC</small>{request.borrower?.kycStatus || 'Unknown'}</span>
                <span><small>Category</small>{request.purposeCategory?.replaceAll('_', ' ') || 'Not specified'}</span>
                <span><small>Term</small>{request.duration} months · {request.repaymentFrequency?.toLowerCase()}</span>
                <span><small>Preferred rate</small>{Number(request.preferredInterestRate || 0).toFixed(2)}% APR</span>
                <span><small>Risk / credit score</small>{request.riskGrade || 'Unrated'}{request.riskScore ? ` · ${request.riskScore}` : ''}</span>
              </div>
              <p className="lender-request-summary">{request.description}</p>
              <Link className="button button-primary" to={`/lender/requests/${request._id}`}>Open and review request →</Link>
            </article>
          ))}
        </div>
      ) : (
        <div className="lender-workflow-empty">
          <h2>No requests waiting for review</h2>
          <p>New borrower applications will appear here and trigger an in-app notification.</p>
        </div>
      )}
      {pagination.totalPages > 1 && <div className="lender-workflow-pagination">
        <span>{pagination.total} requests · Page {page} of {pagination.totalPages}</span>
        <button className="button button-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <button className="button button-outline" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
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
        if (active) setError(getApiErrorMessage(requestError, 'Could not load this private document.'))
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [loanId, document._id])

  return (
    <article className="lender-request-document">
      <strong>{document.type.replaceAll('_', ' ')}</strong>
      <span>{document.status} · {Math.ceil(document.size / 1024)} KB</span>
      {error ? <p role="alert">{error}</p> : source ? (
        document.mimeType === 'application/pdf'
          ? <iframe title={`${document.type} KYC document`} src={source} />
          : <img src={source} alt={`${document.type} supplied for KYC`} />
      ) : <p role="status">Loading private document…</p>}
      {source && <a href={source} target="_blank" rel="noreferrer">Open document</a>}
      {document.reviewReason && <p>{document.reviewReason}</p>}
    </article>
  )
}

function RequestReview({ data, busy, onReview }) {
  const { request: loan, kycApplication, documents = [] } = data
  const borrower = loan.borrower || {}
  const sections = [
    ['IDENTITY', 'Identity'],
    ['ADDRESS', 'Address'],
    ['INCOME', 'Income'],
    ['BANK', 'Bank'],
    ['REFERENCES', 'References'],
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
      setValidationError('Enter overall remarks of at least 10 characters before returning or rejecting this request.')
      return
    }
    if (action === 'SUBMIT' && checklist.length !== sections.length) {
      setValidationError('Choose a decision for each of the five sections before sending this request to admin.')
      return
    }
    if (action === 'SUBMIT' && corrections.length) {
      setValidationError('Mark every section Verified before sending this request to admin. Use Return for correction if there is an issue.')
      return
    }
    if (action === 'RETURN' && !corrections.length) {
      setValidationError('Mark at least one section Not verified or Needs correction before returning this request.')
      return
    }
    if (action === 'RETURN' && corrections.some((item) => item.remark.length < 10)) {
      setValidationError('Add a correction note of at least 10 characters to each section marked for correction.')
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
      <Link className="lender-request-back" to="/lender/requests">← Back to request inbox</Link>
      <section className="lender-request-guidance">
        <strong>Review this application and the borrower’s verified KYC information.</strong>
        <p>Complete each checklist section before forwarding the request. Lender review does not approve the request for funding; final approval remains with the PeerLend administrator.</p>
      </section>
      <div className="lender-detail-summary lender-request-summary-grid">
        <article><span>Requested amount</span><strong>{money(loan.amount)}</strong></article>
        <article><span>Borrower KYC</span><strong>{borrower.kycStatus || 'Unknown'}</strong></article>
        <article><span>Requested term</span><strong>{loan.duration} months</strong></article>
        <article><span>Preferred APR</span><strong>{Number(loan.preferredInterestRate || 0).toFixed(2)}%</strong></article>
      </div>
      <section className="lender-workflow-panel lender-request-review-panel">
        <div className="lender-panel-heading">
          <div>
            <p className="section-eyebrow">{loan.applicationNumber}</p>
            <h2>{loan.purpose}</h2>
            <p>{loan.purposeCategory?.replaceAll('_', ' ') || 'Purpose category not specified'} · Submitted {date(loan.createdAt)}</p>
          </div>
          <span className="lender-status-pill lender-status-submitted">{loan.status.replaceAll('_', ' ')}</span>
        </div>
        <h3>Borrower’s explanation</h3>
        <p className="lender-request-description">{loan.description}</p>
        <div className="lender-request-facts">
          <span><small>Repayment schedule</small>{loan.repaymentFrequency?.toLowerCase() || 'Not specified'}</span>
          <span><small>Risk grade</small>{loan.riskGrade || 'Not rated'}</span>
        </div>
      </section>
      <section className="lender-workflow-panel lender-kyc-review">
        <div className="lender-panel-heading">
          <div><h2>Borrower KYC application</h2><p>{kycApplication?.status || 'KYC record unavailable'} · Submitted {date(kycApplication?.submittedAt)}</p></div>
          <strong>{kycApplication?.identity?.verificationMode || 'SANDBOX'} MODE</strong>
        </div>
        {kycApplication ? (
          <>
            <div className="lender-kyc-review-grid">
              <article><h3>Personal & address</h3>
                <p>{borrower.name} · {kycApplication.personal?.dateOfBirth ? date(kycApplication.personal.dateOfBirth) : 'DOB unavailable'} · {kycApplication.personal?.gender?.replaceAll('_', ' ')}</p>
                <p>{kycApplication.personal?.currentAddress?.line1}, {kycApplication.personal?.currentAddress?.city}, {kycApplication.personal?.currentAddress?.state} {kycApplication.personal?.currentAddress?.pincode}</p>
                <p>Permanent: {kycApplication.personal?.permanentSameAsCurrent ? 'same as current address' : `${kycApplication.personal?.permanentAddress?.line1 || ''}, ${kycApplication.personal?.permanentAddress?.city || ''}, ${kycApplication.personal?.permanentAddress?.state || ''}`}</p>
              </article>
              <article><h3>Identity & bank</h3>
                <p>PAN: {kycApplication.identity?.panMasked || '—'} · Aadhaar: {kycApplication.identity?.aadhaarMasked || '—'}</p>
                <p>{kycApplication.bank?.accountHolderName} · {kycApplication.bank?.bankName}</p>
                <p>Account: {kycApplication.bank?.accountNumberMasked || '—'} · IFSC {kycApplication.bank?.ifsc || '—'} · {kycApplication.bank?.branchName || ''}</p>
              </article>
              <article><h3>Employment & income</h3>
                <p>{kycApplication.employment?.type?.replaceAll('_', ' ')} · {kycApplication.employment?.employerName} · {kycApplication.employment?.designation}</p>
                <p>Monthly income {money(Number(kycApplication.employment?.monthlyIncome || 0) + Number(kycApplication.employment?.otherMonthlyIncome || 0))}</p>
                <p>Monthly obligations {money(kycApplication.employment?.monthlyObligations)} · Work: {kycApplication.employment?.workAddress}</p>
              </article>
              <article><h3>References & declarations</h3>
                {(kycApplication.references || []).map((reference, index) => <p key={`ref-${index}`}>{reference.name} · {reference.relationship} · {reference.phone}</p>)}
                <p>Consent recorded: {kycApplication.declarations?.declaredAt ? date(kycApplication.declarations.declaredAt) : 'No'}</p>
                <p>Accuracy, credit check, terms and privacy accepted: {['informationAccurate', 'creditCheckConsent', 'termsAccepted', 'privacyAccepted'].every((key) => kycApplication.declarations?.[key]) ? 'Yes' : 'Incomplete'}</p>
              </article>
            </div>
            <h3>KYC documents</h3>
            <div className="lender-request-documents">
              {documents.length
                ? documents.map((document) => <LenderRequestDocument key={document._id} loanId={loan._id} document={document} />)
                : <p>No KYC documents are available for this application.</p>}
            </div>
          </>
        ) : <p>The borrower’s KYC application could not be loaded.</p>}
      </section>
      <section className="lender-workflow-panel lender-borrower-contact">
        <h2>Borrower contact</h2>
        <strong>{borrower.name || 'Borrower'}</strong>
        <div className="lender-contact-actions">
          {borrower.email && <a className="button button-outline" href={`mailto:${borrower.email}`}>Email {borrower.email}</a>}
          {borrower.phone && <a className="button button-outline" href={`tel:${borrower.phone}`}>Call {borrower.phone}</a>}
          {!borrower.email && !borrower.phone && <span>Borrower contact details are unavailable.</span>}
        </div>
      </section>
      {canReview ? (
        <section className="lender-workflow-panel lender-review-checklist">
          <h2>Verification checklist</h2>
          <p>Mark each section and include a note for any issue. A correction or rejection requires an explanation.</p>
          {sections.map(([key, label]) => (
            <fieldset key={key}>
              <legend>{label}</legend>
              <label>Decision
                <select value={items[key].decision} onChange={(event) => updateItem(key, 'decision', event.target.value)}>
                  <option value="" disabled>Select a decision</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="NOT_VERIFIED">Not verified</option>
                  <option value="NEEDS_CORRECTION">Needs correction</option>
                </select>
              </label>
              <label>Remarks
                <textarea maxLength={1000} rows={2} value={items[key].remark} onChange={(event) => updateItem(key, 'remark', event.target.value)} />
              </label>
              {documents.filter((document) => sectionDocumentTypes[key].includes(document.type)).length > 0 && (
                <div className="lender-document-checklist">
                  <span>Documents to return for correction (optional)</span>
                  {documents.filter((document) => sectionDocumentTypes[key].includes(document.type)).map((document) => (
                    <label key={document._id}>
                      <input
                        type="checkbox"
                        checked={items[key].documentIds.includes(document._id)}
                        onChange={(event) => updateItem(key, 'documentIds', event.target.checked
                          ? [...items[key].documentIds, document._id]
                          : items[key].documentIds.filter((id) => id !== document._id))}
                      />
                      {document.type.replaceAll('_', ' ')}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          ))}
          <label htmlFor="lender-review-reason">Overall remarks / instructions</label>
          <textarea id="lender-review-reason" maxLength={1000} rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setValidationError('') }} />
          <div className="lender-review-actions">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => submit('SUBMIT')}>Complete review & send to Admin</button>
            <button type="button" className="button button-outline" disabled={busy} onClick={() => submit('RETURN')}>Return for correction</button>
            <button type="button" className="button button-outline lender-review-reject" disabled={busy} onClick={() => submit('REJECT')}>Reject request</button>
          </div>
          {validationError && <p className="lender-review-validation" role="alert">{validationError}</p>}
          {busy && <p role="status">Saving lender review…</p>}
        </section>
      ) : (
        <section className="lender-workflow-panel">
          <h2>Review status</h2>
          <p>This request is {loan.status.replaceAll('_', ' ').toLowerCase()} and is no longer waiting for lender review.</p>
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
            <thead><tr><th>Loan</th><th>Borrower</th><th>Invested</th><th>Rate</th><th>Tenure</th><th>Status</th><th>Next EMI</th><th>Received</th><th>Expected total</th></tr></thead>
            <tbody>{investments.map((investment) => (
              <tr key={investment._id}>
                <td><Link to={`/lender/investments/${investment._id}`}>{investment.loan?.purpose || 'Loan investment'}</Link><small>#{investment.loan?._id?.slice(-8)}</small></td>
                <td>{investment.loan?.borrower?.initials || 'P.B.'}{investment.loan?.borrower?.kycVerified ? ' · KYC verified' : ''}</td>
                <td>{money(investment.amountInvested)}</td>
                <td>{Number(investment.loan?.interestRate || 0).toFixed(2)}%</td>
                <td>{investment.loan?.duration || 0} months</td>
                <td><span className={`lender-status-pill lender-status-${investment.status?.toLowerCase()}`}>{investment.status}</span></td>
                <td>{date(investment.nextRepayment?.dueDate)}</td>
                <td>{money(Number(investment.principalRepaid) + Number(investment.interestEarned))}</td>
                <td>{money(Number(investment.amountInvested) + Number(investment.expectedInterest))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="lender-workflow-empty">
          <h2>No investments yet</h2>
          <p>Approved loan requests and their funding progress are available in the marketplace.</p>
          <Link className="button button-primary" to="/marketplace">Browse marketplace</Link>
        </div>
      )}
      {pagination.totalPages > 1 && <div className="lender-workflow-pagination">
        <span>Page {page} of {pagination.totalPages}</span>
        <button className="button button-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <button className="button button-outline" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </>
  )
}

function InvestmentDetails({ data }) {
  const { investment, repayments = [], transactions = [] } = data
  return (
    <>
      <div className="lender-detail-summary">
        <article><span>Principal invested</span><strong>{money(investment.amountInvested)}</strong></article>
        <article><span>Expected interest</span><strong>{money(investment.expectedInterest)}</strong></article>
        <article><span>Principal repaid</span><strong>{money(investment.principalRepaid)}</strong></article>
        <article><span>Interest earned</span><strong>{money(investment.interestEarned)}</strong></article>
      </div>
      <div className="lender-workflow-panel">
        <div className="lender-panel-heading">
          <div><h2>{investment.loan?.purpose || 'Loan investment'}</h2><p>{investment.loan?.borrower?.initials || 'P.B.'} · {investment.loan?.borrower?.kycVerified ? 'KYC verified' : 'KYC verification pending'} · {investment.loan?.duration} months · {investment.loan?.interestRate}% annual interest · {investment.status}</p></div>
          <button className="button button-outline" type="button" onClick={() => downloadInvestmentReceipt(investment, transactions)}>Download receipt CSV</button>
        </div>
        <h3>EMI schedule and payment timeline</h3>
        {repayments.length ? <div className="lender-workflow-table-wrap">
          <table className="lender-workflow-table">
            <thead><tr><th>Installment</th><th>Due date</th><th>Principal</th><th>Interest</th><th>Amount paid</th><th>Status</th></tr></thead>
            <tbody>{repayments.map((repayment) => <tr key={repayment._id}>
              <td>EMI {repayment.installmentNumber}</td><td>{date(repayment.dueDate)}</td>
              <td>{money(repayment.principalAmount)}</td><td>{money(repayment.interestAmount)}</td>
              <td>{money(repayment.paidAmount)}</td><td>{repayment.status}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>No EMI schedule has been generated yet.</p>}
      </div>
      <div className="lender-workflow-panel">
        <h2>Received payment timeline</h2>
        {transactions.length ? transactions.map((transaction) => (
          <p className="lender-timeline-row" key={transaction._id}>
            <strong>{transaction.type.replaceAll('_', ' ')}</strong>
            <span>{money(transaction.amount)} · {date(transaction.createdAt)} · {transaction.reference}</span>
          </p>
        )) : <p>No repayments have been received for this investment yet.</p>}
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
      <RepaymentGroup title="Upcoming · next 30 days" items={upcoming} />
      <RepaymentGroup title="Overdue" items={overdue} overdue />
      <section className="lender-workflow-panel">
        <h2>Received repayments and earnings</h2>
        {received.length ? received.map((item) => (
          <p className="lender-timeline-row" key={item._id}>
            <strong>{item.type === 'INTEREST' ? 'Interest earned' : 'Principal received'}</strong>
            <span>{item.loan?.purpose || 'Loan'} · {money(item.amount)} · {date(item.createdAt)}</span>
          </p>
        )) : <p>No repayment earnings have been recorded yet.</p>}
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
          <strong>{item.loan?.purpose || 'Loan repayment'}</strong>
          <span>EMI {item.installmentNumber} · Due {date(item.dueDate)}</span>
          {overdue && <span>{item.daysOverdue || 1} days overdue</span>}
          <b>{money(Math.max(0, item.lenderAmount - item.lenderReceived))}</b>
        </article>
      )) : <p>{overdue ? 'No overdue installments.' : 'No repayments are due in this period.'}</p>}
    </section>
  )
}

function WalletSection({ data, amount, setAmount, submitAction }) {
  return (
    <>
      <div className="lender-detail-summary">
        <article><span>Available balance</span><strong>{money(data?.availableBalance)}</strong></article>
        <article><span>Locked in investments</span><strong>{money(data?.lockedAmount)}</strong></article>
        <article><span>Interest earned</span><strong>{money(data?.totalReturns)}</strong></article>
        <article><span>Pending withdrawals</span><strong>{money(data?.pendingWithdrawals)}</strong></article>
      </div>
      <p className="lender-test-mode-note">Test mode only: wallet entries are simulated database transactions. No external payment gateway or real money is connected.</p>
      <div className="lender-wallet-actions">
        <form className="lender-workflow-panel" onSubmit={(event) => submitAction(event, 'deposit')}>
          <h2>Add test funds</h2>
          <label htmlFor="wallet-deposit">Amount</label>
          <input id="wallet-deposit" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <button className="button button-primary" type="submit">Add funds</button>
        </form>
        <form className="lender-workflow-panel" onSubmit={(event) => submitAction(event, 'withdraw')}>
          <h2>Request withdrawal</h2>
          <label htmlFor="wallet-withdraw">Amount</label>
          <input id="wallet-withdraw" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <button className="button button-outline" type="submit">Request admin approval</button>
          <p>Withdrawals remain pending until an administrator reviews them.</p>
        </form>
      </div>
      <section className="lender-workflow-panel">
        <h2>Wallet transactions</h2>
        {(data?.transactions || []).length ? <div className="lender-workflow-table-wrap">
          <table className="lender-workflow-table"><thead><tr><th>Reference</th><th>Type</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>{data.transactions.map((transaction) => <tr key={transaction._id}>
              <td>{transaction.reference}</td><td>{transaction.type}</td><td>{money(transaction.amount)}</td><td>{transaction.status}</td><td>{date(transaction.createdAt)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>No wallet transactions have been recorded.</p>}
      </section>
    </>
  )
}

function ProfileSection({ data, setData, saveProfile }) {
  const profile = data?.profile
  if (!profile) return <div className="lender-workflow-empty"><p>Profile details are unavailable.</p></div>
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
      <h2>Account details</h2>
      <div className="lender-profile-grid">
        <label>Name<input value={profile.name} readOnly /></label>
        <label>Email<input value={profile.email} readOnly /></label>
        <label>Phone<input value={profile.phone} readOnly /></label>
        <label>Lender ID<input value={profile.lenderId || ''} readOnly /></label>
        <label>KYC status<input value={profile.kycStatus || 'NOT_SUBMITTED'} readOnly /></label>
      </div>
      <h2>Bank details (last four digits only)</h2>
      <div className="lender-profile-grid">
        <label>Bank name<input maxLength="100" value={profile.bankDetails?.bankName || ''} onChange={(event) => updateBank('bankName', event.target.value)} /></label>
        <label>Account holder<input maxLength="100" value={profile.bankDetails?.accountHolder || ''} onChange={(event) => updateBank('accountHolder', event.target.value)} /></label>
        <label>Account last four digits<input inputMode="numeric" pattern="[0-9]{4}" maxLength="4" value={profile.bankDetails?.accountNumberLast4 || ''} onChange={(event) => updateBank('accountNumberLast4', event.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
      </div>
      <h2>Notification preferences</h2>
      <div className="lender-preference-options">
        <label><input type="checkbox" checked={profile.notificationPreferences?.inApp !== false} onChange={(event) => updatePreference('inApp', event.target.checked)} /> In-app notifications</label>
        <label><input type="checkbox" checked={Boolean(profile.notificationPreferences?.email)} onChange={(event) => updatePreference('email', event.target.checked)} /> Email notifications</label>
      </div>
      <div className="lender-profile-actions">
        <button className="button button-primary" type="submit">Save settings</button>
        <Link className="button button-outline" to="/change-password">Change password</Link>
      </div>
    </form>
  )
}

export default LenderWorkflowPage
