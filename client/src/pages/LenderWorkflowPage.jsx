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
  const { investmentId } = useParams()
  const [data, setData] = useState(null)
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [amount, setAmount] = useState('')
  const [page, setPage] = useState(1)
  const requestKey = `${location.pathname}:${investmentId || ''}:${page}`
  const loading = loadedKey !== requestKey

  const loadData = useCallback(async () => {
    try {
      let response
      if (investmentId) response = await lenderApi.getInvestment(investmentId)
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
  }, [investmentId, location.pathname, page, requestKey])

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
  })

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
