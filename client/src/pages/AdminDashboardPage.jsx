import { Fragment, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { adminApi, getApiErrorMessage } from '../services/api.js'
import AdminKycReview from '../components/AdminKycReview.jsx'
import './AdminDashboardPage.css'

const sections = ['Overview', 'Lenders', 'Borrowers', 'KYC Review', 'Loans', 'Withdrawals', 'Transactions', 'Disputes', 'Audit log', 'Settings']
const money = (amount) => new Intl.NumberFormat(undefined, {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
}).format(Number(amount) || 0)

function AdminDashboardPage() {
  const { user, logout } = useAuth()
  const [section, setSection] = useState('Overview')
  const [overview, setOverview] = useState(null)
  const [lenders, setLenders] = useState([])
  const [borrowers, setBorrowers] = useState([])
  const [loans, setLoans] = useState([])
  const [transactions, setTransactions] = useState([])
  const [withdrawals, setWithdrawals] = useState([])
  const [disputes, setDisputes] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [liveActivity, setLiveActivity] = useState([])
  const [transactionFilters, setTransactionFilters] = useState({ type: 'ALL', status: 'ALL', from: '', to: '' })
  const [transactionSearch, setTransactionSearch] = useState('')
  const [transactionUserSearch, setTransactionUserSearch] = useState('')
  const [transactionPagination, setTransactionPagination] = useState({ page: 1, total: 0, totalPages: 0 })
  const [interestRates, setInterestRates] = useState({})
  const [loanReviewReasons, setLoanReviewReasons] = useState({})
  const [kycApplicationToReview, setKycApplicationToReview] = useState('')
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
      const [overviewResult, lenderResult, borrowerResult, loanResult, auditResult, withdrawalResult] = await Promise.all([
        adminApi.getOverview(),
        adminApi.getLenders(),
        adminApi.getBorrowers(),
        adminApi.getLoans(),
        adminApi.getAuditLogs(),
        adminApi.getWithdrawals(),
      ])
      setOverview(overviewResult.data.data)
      setLenders(lenderResult.data.data.lenders)
      setBorrowers(borrowerResult.data.data.borrowers)
      setLoans(loanResult.data.data.loans)
      setAuditLogs(auditResult.data.data.logs)
      setWithdrawals(withdrawalResult.data.data.withdrawals)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Could not load the admin workspace.'))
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
      adminApi.getAuditLogs(),
      adminApi.getWithdrawals(),
    ])
      .then(([overviewResult, lenderResult, borrowerResult, loanResult, auditResult, withdrawalResult]) => {
        if (!active) return
        setOverview(overviewResult.data.data)
        setLenders(lenderResult.data.data.lenders)
        setBorrowers(borrowerResult.data.data.borrowers)
        setLoans(loanResult.data.data.loans)
        setAuditLogs(auditResult.data.data.logs)
        setWithdrawals(withdrawalResult.data.data.withdrawals)
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError, 'Could not load the admin workspace.'))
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
        if (active) setError(getApiErrorMessage(requestError, 'Could not load transactions.'))
      })
    return () => { active = false }
  }, [transactionFilters, transactionSearch, transactionUserSearch, transactionPagination.page])
  useEffect(() => {
    if (section !== 'Settings') return undefined
    let active = true
    adminApi.getSettings()
      .then(({ data }) => { if (active) setPlatformSettings(data.data) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Could not load platform settings.')) })
      .finally(() => { if (active) setSettingsLoading(false) })
    return () => { active = false }
  }, [section])
  useEffect(() => {
    if (section !== 'Disputes') return undefined
    let active = true
    adminApi.getDisputes({ status: disputeStatus })
      .then(({ data }) => { if (active) setDisputes(data.data.disputes) })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError, 'Could not load complaints and disputes.')) })
    return () => { active = false }
  }, [section, disputeStatus])
  usePeerLendSocket({
    adminActivity: (event) => {
      setLiveActivity((items) => [event, ...items].slice(0, 8))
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
      setError(getApiErrorMessage(requestError, 'The requested action could not be completed.'))
      return null
    }
  }

  async function createLender(event) {
    event.preventDefault()
    const result = await runAction(
      () => adminApi.createLender(lenderForm),
      'Lender account created. Share the initial password shown below securely.',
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
      'Platform settings saved.',
    )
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

  return (
    <main className="admin-workspace">
      <header className="admin-header">
        <Link className="admin-brand" to="/admin"><span>PL</span> PeerLend <small>ADMIN</small></Link>
        <div className="admin-header-actions">
          <span>{user.name}</span>
          <button type="button" onClick={logout}>Sign out</button>
        </div>
      </header>
      <div className="admin-layout">
        <aside className="admin-sidebar">
          <p>PLATFORM</p>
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
              {item}
            </button>
          ))}
        </aside>
        <section className="admin-content">
          <div className="admin-heading">
            <div><p>PLATFORM CONTROL</p><h1>{section}</h1></div>
            <button type="button" className="admin-refresh" onClick={loadData}>Refresh data</button>
          </div>
          {error && <div className="admin-message is-error" role="alert">{error}</div>}
          {notice && <div className="admin-message" role="status">{notice}</div>}
          {temporaryPassword && (
            <div className="admin-temp-password">
              <strong>Lender password (shown once)</strong>
              <code>{temporaryPassword}</code>
              <button type="button" onClick={() => setTemporaryPassword('')}>Dismiss</button>
            </div>
          )}
          {loading ? <div className="admin-loading">Loading live platform records…</div> : null}
          {!loading && section === 'Overview' && overview && (
            <>
              <div className="admin-stat-grid">
                {[
                  ['Users', overview.stats.totalUsers],
                  ['Lenders', overview.stats.lenders],
                  ['Borrowers', overview.stats.borrowers],
                  ['Active loans', overview.stats.activeLoans],
                  ['Funded', money(overview.stats.totalFunded)],
                  ['Repaid', money(overview.stats.totalRepaid)],
                  ['Overdue amount', money(overview.stats.overdueAmount)],
                  ['Pending loan approvals', overview.stats.pendingApprovals],
                  ['Pending KYC', overview.stats.pendingKyc],
                  ['Defaulters', overview.stats.defaulters],
                  ['Platform fees', money(overview.stats.platformRevenue)],
                  ['Default rate', overview.stats.defaultRate === null ? 'No data' : `${overview.stats.defaultRate}%`],
                ].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
              </div>
              <div className="admin-overview-grid">
                <article className="admin-panel">
                  <h2>Loan requests by month</h2>
                  <div className="admin-bars">
                    {overview.loansByMonth.map((month) => (
                      <div key={`${month._id.year}-${month._id.month}`}>
                        <span style={{ height: `${Math.max(8, month.count * 18)}px` }} title={`${month.count} requests`} />
                        <small>{month._id.month}/{String(month._id.year).slice(-2)}</small>
                      </div>
                    ))}
                    {!overview.loansByMonth.length && <p>No loan request history yet.</p>}
                  </div>
                  <p className="admin-data-note">Bars show persisted loan request counts; no illustrative data.</p>
                </article>
                <article className="admin-panel">
                  <h2>Live activity</h2>
                  {liveActivity.map((event, index) => (
                    <p className="admin-activity-row" key={`${event.type}-${event.loanId}-${index}`}>
                      <strong>{event.type.replaceAll('_', ' ')}</strong>
                      <span>{event.loanId ? `Loan ${String(event.loanId).slice(-6)}` : ''} · {new Date(event.createdAt).toLocaleString()}</span>
                    </p>
                  ))}
                  <h2>Recent admin actions</h2>
                  {overview.activity.length
                    ? overview.activity.map((entry) => (
                      <p className="admin-activity-row" key={entry._id}>
                        <strong>{entry.action.replaceAll('_', ' ')}</strong>
                        <span>{entry.actor?.name || 'Admin'} · {new Date(entry.createdAt).toLocaleString()}</span>
                      </p>
                    ))
                    : <p>No audited admin actions yet.</p>}
                </article>
              </div>
              <div className="admin-overview-grid">
                <article className="admin-panel">
                  <h2>User growth by month</h2>
                  <div className="admin-bars">
                    {overview.usersByMonth.map((month) => (
                      <div key={`${month._id.year}-${month._id.month}`}>
                        <span style={{ height: `${Math.max(8, month.count * 18)}px` }} title={`${month.count} new accounts`} />
                        <small>{month._id.month}/{String(month._id.year).slice(-2)}</small>
                      </div>
                    ))}
                    {!overview.usersByMonth.length && <p>No user growth history yet.</p>}
                  </div>
                </article>
                <article className="admin-panel">
                  <h2>Funding vs repayments</h2>
                  <div className="admin-flow-legend"><span><i className="is-funded" /> Funding</span><span><i className="is-repaid" /> Repayments</span></div>
                  <div className="admin-flow-chart" role="img" aria-label="Monthly completed funding and repayment transactions">
                    {(overview.fundingVsRepaymentByMonth || []).map((month) => {
                      const peak = Math.max(
                        1,
                        ...overview.fundingVsRepaymentByMonth.flatMap((item) => [Number(item.funded) || 0, Number(item.repaid) || 0]),
                      )
                      return (
                        <div className="admin-flow-row" key={`${month.year}-${month.month}`}>
                          <span>{month.month}/{String(month.year).slice(-2)}</span>
                          <div>
                            <i className="is-funded" style={{ width: `${Math.max(0, (month.funded / peak) * 100)}%` }} />
                            <i className="is-repaid" style={{ width: `${Math.max(0, (month.repaid / peak) * 100)}%` }} />
                          </div>
                          <small>{money(month.funded)} / {money(month.repaid)}</small>
                        </div>
                      )
                    })}
                    {!overview.fundingVsRepaymentByMonth?.length && <p>No completed funding or repayment transactions yet.</p>}
                  </div>
                  <p className="admin-data-note">Values are aggregated from completed transaction records. Platform fees count recorded fee transactions only.</p>
                </article>
              </div>
            </>
          )}
          {!loading && section === 'Lenders' && (
            <>
              <form className="admin-create-form" onSubmit={createLender}>
                <h2>Create a lender account</h2>
                <input aria-label="Lender name" placeholder="Full name" maxLength={100} required value={lenderForm.name} onChange={(e) => setLenderForm({ ...lenderForm, name: e.target.value })} />
                <input aria-label="Lender email" placeholder="Email address" type="email" required value={lenderForm.email} onChange={(e) => setLenderForm({ ...lenderForm, email: e.target.value })} />
                <input aria-label="Lender phone" placeholder="10-digit phone" inputMode="numeric" pattern="[0-9]{10}" required value={lenderForm.phone} onChange={(e) => setLenderForm({ ...lenderForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
                <div className="admin-password-entry">
                  <label htmlFor="lender-initial-password">Initial password</label>
                  <div>
                    <input
                      id="lender-initial-password"
                      aria-label="Lender initial password"
                      type={showInitialPassword ? 'text' : 'password'}
                      placeholder="Leave blank to generate"
                      minLength={8}
                      maxLength={72}
                      autoComplete="new-password"
                      value={lenderForm.password}
                      onChange={(e) => setLenderForm({ ...lenderForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={showInitialPassword ? 'Hide initial password' : 'Show initial password'}
                      aria-pressed={showInitialPassword}
                      onClick={() => setShowInitialPassword((visible) => !visible)}
                    >
                      {showInitialPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <small>Leave blank to generate one. The lender must change it at first sign-in.</small>
                </div>
                <button type="submit">Create lender</button>
              </form>
              <div className="admin-list-filters">
                <input className="admin-search" placeholder="Search name, email or Lender ID" value={search} onChange={(e) => setSearch(e.target.value)} />
                <label>Status
                  <select value={lenderStatus} onChange={(event) => setLenderStatus(event.target.value)}>
                    <option value="ALL">All lenders</option>
                    <option value="ACTIVE">Active</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>
                </label>
              </div>
              <div className="admin-table-wrap"><table><thead><tr><th>Lender ID</th><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead><tbody>
                {filteredLenders.map((lender) => <tr key={lender._id}>
                  <td>{lender.lenderId || '—'}</td><td>{lender.name}</td><td>{lender.email}</td><td>{lender.isActive ? 'Active' : 'Suspended'}</td>
                  <td className="admin-row-actions">
                    <button onClick={() => runAction(() => adminApi.updateLender(lender._id, lender.isActive ? 'suspend' : 'activate'), 'Lender status updated.')}>{lender.isActive ? 'Suspend' : 'Activate'}</button>
                    <button onClick={() => runAction(() => adminApi.updateLender(lender._id, 'reset-password'), 'Password reset.')}>Reset password</button>
                    <button onClick={() => window.confirm(`Delete ${lender.name}?`) && runAction(() => adminApi.updateLender(lender._id, 'delete'), 'Lender deleted.')}>Delete</button>
                  </td>
                </tr>)}
                {!filteredLenders.length && <tr><td colSpan="5">No lender accounts match this search.</td></tr>}
              </tbody></table></div>
            </>
          )}
          {!loading && section === 'Borrowers' && (
            <div className="admin-table-wrap"><table><thead><tr><th>Borrower</th><th>Email</th><th>KYC status</th><th>Account</th><th>Actions</th></tr></thead><tbody>
              {borrowers.map((borrower) => <tr key={borrower._id}>
                <td>{borrower.name}</td><td>{borrower.email}</td><td>{borrower.kycStatus || 'NOT_SUBMITTED'}</td><td>{borrower.isActive ? 'Active' : 'Blocked'}</td>
                <td className="admin-row-actions">
                  <button onClick={() => setSection('KYC Review')}>Review KYC</button>
                  <button onClick={() => runAction(() => adminApi.updateBorrower(borrower._id, borrower.isActive ? 'block' : 'unblock'), 'Borrower account status updated.')}>{borrower.isActive ? 'Block' : 'Unblock'}</button>
                </td>
              </tr>)}
              {!borrowers.length && <tr><td colSpan="5">No borrower accounts found.</td></tr>}
            </tbody></table></div>
          )}
          {!loading && section === 'KYC Review' && <AdminKycReview applicationIdToOpen={kycApplicationToReview} onReviewed={loadData} />}
          {!loading && section === 'Loans' && (
            <>
            <div className="admin-list-filters">
              <label>Loan status
                <select value={loanStatus} onChange={(event) => setLoanStatus(event.target.value)}>
                  <option value="ALL">All loan statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="UNDER_REVIEW">Under review</option>
                  <option value="APPROVED">Approved</option>
                  <option value="FUNDED">Funded</option>
                  <option value="ACTIVE">Active</option>
                  <option value="OVERDUE">Overdue</option>
                  <option value="DEFAULTED">Defaulted</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="MORE_INFO_REQUIRED">More info required</option>
                </select>
              </label>
              <p>Funding window for approved requests: {platformSettings?.fundingWindowDays ?? 30} days.</p>
            </div>
            <div className="admin-table-wrap"><table><thead><tr><th>Borrower</th><th>Purpose</th><th>Amount</th><th>Status</th><th>Income / month</th><th>EMIs / month</th><th>DTI</th><th>Risk</th><th>KYC</th><th>Submitted</th><th>Funding deadline</th><th>Review</th></tr></thead><tbody>
              {visibleLoans.map((loan) => <Fragment key={loan._id}><tr>
                <td>{loan.borrower?.name || '—'}</td><td>{loan.purpose}</td><td>{money(loan.amount)}</td><td>{loan.status}</td>
                <td>{loan.borrowerFinancials?.monthlyIncome == null ? '—' : money(loan.borrowerFinancials.monthlyIncome)}</td>
                <td>{loan.borrowerFinancials?.monthlyObligations == null ? '—' : money(loan.borrowerFinancials.monthlyObligations)}</td>
                <td>{loan.borrowerFinancials?.debtToIncomePercent == null ? '—' : `${loan.borrowerFinancials.debtToIncomePercent}%`}</td>
                <td>{loan.borrowerFinancials?.riskGrade || 'UNRATED'}{loan.borrowerFinancials?.riskScore ? ` (${loan.borrowerFinancials.riskScore})` : ''}</td>
                <td>{loan.borrowerFinancials?.kycStatus || 'NOT_STARTED'}</td>
                <td>{new Date(loan.createdAt).toLocaleDateString()}</td>
                <td>{loan.fundingDeadline ? new Date(loan.fundingDeadline).toLocaleDateString() : '—'}</td>
                <td className="admin-row-actions">{['PENDING', 'UNDER_REVIEW'].includes(loan.status) ? <>
                  <label className="admin-interest-rate">APR %
                    <input
                      type="number"
                      min={platformSettings?.minimumInterestRate ?? 5}
                      max={platformSettings?.maximumInterestRate ?? 30}
                      step="0.01"
                      value={interestRates[loan._id] ?? ''}
                      onChange={(event) => setInterestRates((current) => ({ ...current, [loan._id]: event.target.value }))}
                      aria-label={`Approved annual interest rate for ${loan.purpose}`}
                    />
                  </label>
                  <label className="admin-loan-review-reason">Decision reason / borrower instructions
                    <textarea
                      rows="2"
                      maxLength="1000"
                      value={loanReviewReasons[loan._id] || ''}
                      onChange={(event) => setLoanReviewReasons((current) => ({ ...current, [loan._id]: event.target.value }))}
                      aria-label={`Decision reason for ${loan.purpose}`}
                    />
                  </label>
                  <button
                    disabled={interestRates[loan._id] === undefined || interestRates[loan._id] === '' || !Number.isFinite(Number(interestRates[loan._id])) || Number(interestRates[loan._id]) < (platformSettings?.minimumInterestRate ?? 5) || Number(interestRates[loan._id]) > (platformSettings?.maximumInterestRate ?? 30)}
                    onClick={() => runAction(() => adminApi.reviewLoan(loan._id, 'approve', { interestRate: Number(interestRates[loan._id]) }), 'Loan approved.')}
                  >Approve</button>
                  <button disabled={(loanReviewReasons[loan._id] || '').trim().length < 10} onClick={() => runAction(() => adminApi.reviewLoan(loan._id, 'reject', { reason: loanReviewReasons[loan._id].trim() }), 'Loan rejected.')}>Reject</button>
                  <button disabled={(loanReviewReasons[loan._id] || '').trim().length < 10} onClick={() => runAction(() => adminApi.reviewLoan(loan._id, 'more-info', { reason: loanReviewReasons[loan._id].trim() }), 'More information requested.')}>Return for correction</button>
                </> : loan.status === 'SUBMITTED' ? <span>Awaiting lender review</span> : '—'}</td>
              </tr><tr><td colSpan="12" className="admin-loan-details-cell">
                  <details>
                    <summary>Review details · {loan.lenderReview?.items?.length || 0} lender checklist items · {loan.statusHistory?.length || 0} history entries</summary>
                    <div className="admin-loan-review-details">
                      <section>
                        <h3>Lender verification</h3>
                        {loan.lenderReview?.reviewedBy && <p>Reviewed by {loan.lenderReview.reviewedBy.name || loan.lenderReview.reviewedBy.email || 'Lender'} on {loan.lenderReview.reviewedAt ? new Date(loan.lenderReview.reviewedAt).toLocaleString() : '—'}</p>}
                        {loan.lenderReview?.remark && <p>{loan.lenderReview.remark}</p>}
                        {loan.lenderReview?.items?.length ? <ul>{loan.lenderReview.items.map((item, index) => (
                          <li key={`${loan._id}-${item.section}-${index}`}>
                            <strong>{item.section.replaceAll('_', ' ')}: {item.decision.replaceAll('_', ' ')}</strong>
                            {item.remark && <span> — {item.remark}</span>}
                            {item.documentIds?.length > 0 && <small> · Documents: {item.documentIds.map((document) => document.type || document.originalName || 'KYC document').join(', ')}</small>}
                          </li>
                        ))}</ul> : <p>No lender checklist has been submitted.</p>}
                      </section>
                      <section>
                        <h3>Status history</h3>
                        {loan.statusHistory?.length ? <ol>{[...loan.statusHistory].reverse().map((entry, index) => (
                          <li key={`${loan._id}-history-${index}`}>
                            <strong>{entry.fromStatus || 'Created'} → {entry.toStatus}</strong>
                            <span> · {entry.actor?.name || entry.actor?.email || entry.actorRole || 'SYSTEM'} · {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : '—'}</span>
                            {entry.remark && <p>{entry.remark}</p>}
                          </li>
                        ))}</ol> : <p>No status changes recorded.</p>}
                      </section>
                      <button type="button" disabled={!loan.kycApplication} onClick={() => {
                        setKycApplicationToReview(String(loan.kycApplication))
                        setSection('KYC Review')
                      }}>Open linked KYC application</button>
                    </div>
                  </details>
                </td></tr></Fragment>)}
              {!visibleLoans.length && <tr><td colSpan="12">No loan requests match this status.</td></tr>}
            </tbody></table></div>
            </>
          )}
          {!loading && section === 'Settings' && (
            <form className="admin-settings-form" onSubmit={savePlatformSettings}>
              <p>These database-backed limits apply to new borrower applications. Interest settings are enforced by both the borrower API and the admin approval endpoint.</p>
              {settingsLoading || !platformSettings ? <div className="admin-loading">Loading platform settings…</div> : (
                <>
                  <label>Minimum loan amount<input type="number" min="1" step="1" value={platformSettings.minimumLoanAmount} onChange={(event) => setPlatformSettings({ ...platformSettings, minimumLoanAmount: event.target.value })} /></label>
                  <label>Maximum loan amount<input type="number" min="1" step="1" value={platformSettings.maximumLoanAmount} onChange={(event) => setPlatformSettings({ ...platformSettings, maximumLoanAmount: event.target.value })} /></label>
                  <label>Minimum interest rate (%)<input type="number" min="0" max="60" step="0.01" value={platformSettings.minimumInterestRate} onChange={(event) => setPlatformSettings({ ...platformSettings, minimumInterestRate: event.target.value })} /></label>
                  <label>Maximum interest rate (%)<input type="number" min="0" max="60" step="0.01" value={platformSettings.maximumInterestRate} onChange={(event) => setPlatformSettings({ ...platformSettings, maximumInterestRate: event.target.value })} /></label>
                  <label>Maximum EMI / income (%)<input type="number" min="10" max="60" step="1" value={platformSettings.maximumDebtToIncomePercent} onChange={(event) => setPlatformSettings({ ...platformSettings, maximumDebtToIncomePercent: event.target.value })} /></label>
                  <label>Platform fee (%)<input type="number" min="0" max="20" step="0.01" value={platformSettings.platformFeePercent} onChange={(event) => setPlatformSettings({ ...platformSettings, platformFeePercent: event.target.value })} /></label>
                  <label>Funding window (days)<input type="number" min="1" max="180" step="1" value={platformSettings.fundingWindowDays} onChange={(event) => setPlatformSettings({ ...platformSettings, fundingWindowDays: event.target.value })} /></label>
                  <button type="submit">Save settings</button>
                </>
              )}
            </form>
          )}
          {!loading && section === 'Transactions' && (
            <>
              <div className="admin-transaction-filters">
                <select aria-label="Filter transaction type" value={transactionFilters.type} onChange={(event) => { setTransactionFilters({ ...transactionFilters, type: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }}>
                  <option value="ALL">All types</option><option value="FUNDING">Funding</option><option value="REPAYMENT">Repayment</option><option value="REPAYMENT_RECEIVED">Repayment received</option><option value="INTEREST">Interest</option><option value="DEPOSIT">Deposit</option><option value="WITHDRAWAL">Withdrawal</option><option value="REFUND">Refund</option><option value="PLATFORM_FEE">Platform fee</option>
                </select>
                <select aria-label="Filter transaction status" value={transactionFilters.status} onChange={(event) => { setTransactionFilters({ ...transactionFilters, status: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }}>
                  <option value="ALL">All statuses</option><option value="PENDING">Pending</option><option value="COMPLETED">Completed</option><option value="FAILED">Failed</option>
                </select>
                <label>From <input type="date" value={transactionFilters.from} onChange={(event) => { setTransactionFilters({ ...transactionFilters, from: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }} /></label>
                <label>To <input type="date" value={transactionFilters.to} onChange={(event) => { setTransactionFilters({ ...transactionFilters, to: event.target.value }); setTransactionPagination((current) => ({ ...current, page: 1 })) }} /></label>
                <input aria-label="Search transaction reference or user" placeholder="Reference, name, or email" value={transactionSearch} onChange={(event) => { setTransactionSearch(event.target.value); setTransactionPagination((current) => ({ ...current, page: 1 })) }} />
                <input aria-label="Filter by transaction user" placeholder="Filter user" value={transactionUserSearch} onChange={(event) => { setTransactionUserSearch(event.target.value); setTransactionPagination((current) => ({ ...current, page: 1 })) }} />
                <button type="button" className="admin-export" onClick={exportTransactions}>Export current page CSV ({visibleTransactions.length})</button>
              </div>
              <div className="admin-table-wrap"><table><thead><tr><th>Reference</th><th>Account</th><th>Type</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>
                {visibleTransactions.map((transaction) => <tr key={transaction._id}><td>{transaction.reference}</td><td>{transaction.user?.email || '—'}</td><td>{transaction.type}</td><td>{money(transaction.amount)}</td><td>{transaction.status}</td><td>{new Date(transaction.createdAt).toLocaleString()}</td></tr>)}
                {!visibleTransactions.length && <tr><td colSpan="6">No transactions match these filters.</td></tr>}
              </tbody></table></div>
              <div className="admin-pagination">
                <span>{transactionPagination.total} transactions · page {transactionPagination.page} of {Math.max(1, transactionPagination.totalPages)}</span>
                <button type="button" disabled={transactionPagination.page <= 1} onClick={() => setTransactionPagination((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
                <button type="button" disabled={transactionPagination.page >= transactionPagination.totalPages} onClick={() => setTransactionPagination((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
              </div>
            </>
          )}
          {!loading && section === 'Disputes' && (
            <>
              <div className="admin-list-filters">
                <label>Complaint status
                  <select value={disputeStatus} onChange={(event) => setDisputeStatus(event.target.value)}>
                    <option value="OPEN">Open</option>
                    <option value="IN_REVIEW">In review</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="DISMISSED">Dismissed</option>
                    <option value="ALL">All statuses</option>
                  </select>
                </label>
              </div>
              <div className="admin-table-wrap"><table><thead><tr><th>Submitted</th><th>Borrower</th><th>Category / subject</th><th>Loan</th><th>Status</th><th>Details / resolution</th><th>Actions</th></tr></thead><tbody>
                {disputes.map((dispute) => <tr key={dispute._id}>
                  <td>{new Date(dispute.createdAt).toLocaleDateString()}</td>
                  <td>{dispute.borrower?.name || '—'}<br />{dispute.borrower?.email}</td>
                  <td>{dispute.category}<br /><strong>{dispute.subject}</strong></td>
                  <td>{dispute.loan?.applicationNumber || dispute.loan?.purpose || '—'}</td>
                  <td>{dispute.status}</td>
                  <td>{dispute.adminResolution || dispute.description}</td>
                  <td className="admin-row-actions">
                    {['OPEN', 'IN_REVIEW'].includes(dispute.status) && <>
                      {dispute.status === 'OPEN' && <button type="button" onClick={async () => {
                        const result = await runAction(() => adminApi.updateDispute(dispute._id, 'review'), 'Complaint moved to review.')
                        if (result) {
                          const { data } = await adminApi.getDisputes({ status: disputeStatus })
                          setDisputes(data.data.disputes)
                        }
                      }}>Review</button>}
                      <button type="button" onClick={async () => {
                        const resolution = window.prompt('Resolution to share with the borrower:')
                        if (!resolution?.trim()) return
                        const result = await runAction(() => adminApi.updateDispute(dispute._id, 'resolve', { resolution }), 'Complaint resolved.')
                        if (result) {
                          const { data } = await adminApi.getDisputes({ status: disputeStatus })
                          setDisputes(data.data.disputes)
                        }
                      }}>Resolve</button>
                      <button type="button" onClick={async () => {
                        const resolution = window.prompt('Reason for dismissing this complaint:')
                        if (!resolution?.trim()) return
                        const result = await runAction(() => adminApi.updateDispute(dispute._id, 'dismiss', { resolution }), 'Complaint dismissed.')
                        if (result) {
                          const { data } = await adminApi.getDisputes({ status: disputeStatus })
                          setDisputes(data.data.disputes)
                        }
                      }}>Dismiss</button>
                    </>}
                  </td>
                </tr>)}
                {!disputes.length && <tr><td colSpan="7">No complaints or disputes match this status.</td></tr>}
              </tbody></table></div>
            </>
          )}
          {!loading && section === 'Withdrawals' && (
            <div className="admin-table-wrap"><table><thead><tr><th>Requested</th><th>Lender</th><th>Lender ID</th><th>Amount</th><th>Reference</th><th>Review</th></tr></thead><tbody>
              {withdrawals.map((withdrawal) => <tr key={withdrawal._id}>
                <td>{new Date(withdrawal.createdAt).toLocaleString()}</td>
                <td>{withdrawal.user?.name || withdrawal.user?.email || '—'}</td>
                <td>{withdrawal.user?.lenderId || '—'}</td>
                <td>{money(withdrawal.amount)}</td>
                <td>{withdrawal.reference}</td>
                <td className="admin-row-actions">
                  <button onClick={() => runAction(() => adminApi.reviewWithdrawal(withdrawal._id, 'approve'), 'Withdrawal approved.')}>Approve</button>
                  <button onClick={() => runAction(() => adminApi.reviewWithdrawal(withdrawal._id, 'reject'), 'Withdrawal rejected; wallet balance restored.')}>Reject</button>
                </td>
              </tr>)}
              {!withdrawals.length && <tr><td colSpan="6">No withdrawal requests are awaiting review.</td></tr>}
            </tbody></table></div>
          )}
          {!loading && section === 'Audit log' && (
            <div className="admin-table-wrap"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>IP</th></tr></thead><tbody>
              {auditLogs.map((entry) => <tr key={entry._id}><td>{new Date(entry.createdAt).toLocaleString()}</td><td>{entry.actor?.email || '—'}</td><td>{entry.action}</td><td>{entry.targetType} {entry.targetId}</td><td>{entry.ip}</td></tr>)}
              {!auditLogs.length && <tr><td colSpan="5">No admin audit events recorded.</td></tr>}
            </tbody></table></div>
          )}
        </section>
      </div>
    </main>
  )
}

export default AdminDashboardPage
