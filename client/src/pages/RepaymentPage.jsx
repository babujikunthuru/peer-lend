import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, loanApi } from '../services/api.js'
import './LoanPages.css'
import './RepaymentPage.css'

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

function formatDate(value) {
  if (!value) return 'Not scheduled'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not scheduled' : dateFormatter.format(date)
}

function getSuggestedAmount(repayments) {
  const next = repayments.find((repayment) => repayment.status !== 'PAID')
  if (!next) return ''
  return Math.max(0, Number(next.amount) - Number(next.paidAmount)).toFixed(2)
}

function RepaymentPage() {
  const { loanId } = useParams()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [loan, setLoan] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [repayments, setRepayments] = useState([])
  const [amount, setAmount] = useState('')
  const [walletBalance, setWalletBalance] = useState(0)
  const [depositAmount, setDepositAmount] = useState('100')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [addingFunds, setAddingFunds] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function applyLoanEvent({ loan: updatedLoan }) {
    if (updatedLoan?._id === loanId) setLoan(updatedLoan)
  }

  usePeerLendSocket({
    loanUpdated: applyLoanEvent,
    loanFunded: applyLoanEvent,
    repaymentMade: ({ loan: updatedLoan, transaction }) => {
      applyLoanEvent({ loan: updatedLoan })
      if (updatedLoan?._id !== loanId || !transaction?._id) return
      setTransactions((current) => (
        current.some((item) => item._id === transaction._id)
          ? current
          : [transaction, ...current]
      ))
    },
    notificationCreated: (event) => {
      if (event?.loanId === loanId && event.message) setNotice(event.message)
    },
    walletUpdated: (event) => {
      if (Number.isFinite(Number(event?.availableBalance))) setWalletBalance(Number(event.availableBalance))
    },
  })

  useEffect(() => {
    let active = true

    loanApi.getRepayments(loanId)
      .then(({ data }) => {
        if (!active) return
        setLoan(data.data.loan)
        setTransactions(data.data.transactions)
        setRepayments(data.data.repayments || [])
        setWalletBalance(Number(data.data.walletBalance) || 0)
        setAmount(getSuggestedAmount(data.data.repayments || []))
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(
            requestError,
            'We couldn’t load this loan’s repayment details. Please try again.',
          ))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [loanId])

  const totalAmount = repayments.length
    ? repayments.reduce((total, item) => total + Number(item.amount), 0)
    : Number(loan?.totalRepayable || loan?.amount) || 0
  const remainingAmount = repayments.length
    ? repayments.reduce((total, item) => total + Math.max(0, Number(item.amount) - Number(item.paidAmount)), 0)
    : Math.max(0, totalAmount - (Number(loan?.totalRepaidAmount) || 0))
  const paidAmount = Math.max(0, totalAmount - remainingAmount)
  const progress = totalAmount > 0
    ? Math.min(100, Math.round((paidAmount / totalAmount) * 100))
    : 0
  const nextPayment = repayments.find((item) => item.status !== 'PAID')
  const nextPaymentDate = nextPayment?.dueDate || loan?.dueDate
  const dueDate = loan?.dueDate
  const canRepay = ['FUNDED', 'ACTIVE', 'OVERDUE'].includes(loan?.status) && remainingAmount > 0 && repayments.length > 0

  function handleLogout() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'You have been signed out.' } })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const repaymentAmount = Number(amount)
    if (!Number.isFinite(repaymentAmount) || repaymentAmount < 0.01) {
      setError('Enter a repayment amount of at least $0.01.')
      return
    }
    if (Math.round(repaymentAmount * 100) !== repaymentAmount * 100) {
      setError('Enter an amount with no more than two decimal places.')
      return
    }
    if (repaymentAmount > remainingAmount) {
      setError(`Your repayment cannot exceed the remaining balance of ${currencyFormatter.format(remainingAmount)}.`)
      return
    }
    if (repaymentAmount > walletBalance) {
      setError(`Your test wallet has ${currencyFormatter.format(walletBalance)} available. Add test funds or enter a smaller payment.`)
      return
    }

    setSubmitting(true)
    try {
      const { data } = await loanApi.repay(loanId, repaymentAmount)
      setLoan(data.data.loan)
      setTransactions((previous) => (
        previous.some((item) => item._id === data.data.transaction._id)
          ? previous
          : [data.data.transaction, ...previous]
      ))
      setRepayments(data.data.repayments || [])
      setWalletBalance(Number(data.data.availableBalance) || 0)
      setAmount(getSuggestedAmount(data.data.repayments || []))
      setNotice(data.message || 'Simulated repayment successful.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'We couldn’t process this repayment. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAddFunds(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    const value = Number(depositAmount)
    if (!Number.isFinite(value) || value < 0.01 || Math.round(value * 100) !== value * 100) {
      setError('Enter an amount of at least $0.01 with no more than two decimal places.')
      return
    }

    setAddingFunds(true)
    try {
      const { data } = await loanApi.addBorrowerWalletFunds(value)
      setWalletBalance(Number(data.data.availableBalance) || 0)
      setNotice(data.message || 'Test-mode funds added to your wallet.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'We couldn’t add test funds. Please try again.'))
    } finally {
      setAddingFunds(false)
    }
  }

  return (
    <main className="loan-app-page">
      <header className="dashboard-nav">
        <Logo home />
        <nav className="loan-nav-links" aria-label="Account navigation">
          <Link to="/dashboard">Dashboard</Link>
          <Link className="loan-nav-active" to="/my-loans">My Loans</Link>
          <Link to="/transactions">Transactions</Link>
          <NotificationBell />
          <button className="button dashboard-logout" type="button" onClick={handleLogout}>Log out</button>
        </nav>
      </header>

      <div className="loan-page-shell repayment-shell">
        <Link className="loan-back-link" to="/my-loans">← Back to my loans</Link>

        {loading ? (
          <div className="loan-list-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>Loading your repayment details…</p>
          </div>
        ) : error && !loan ? (
          <div className="loan-empty-state">
            <AuthMessage>{error}</AuthMessage>
            <h1>Repayment details unavailable</h1>
            <p>We couldn’t load this loan. Return to My Loans and try again.</p>
            <Link className="button button-outline" to="/my-loans">Return to My Loans</Link>
          </div>
        ) : loan && (
          <>
            <div className="repayment-heading">
              <div className="loan-page-heading">
                <p className="section-eyebrow">Borrower account</p>
                <h1>Loan repayment</h1>
                <p>{loan.purpose} · Hi {user.name.split(' ')[0]}, track your progress and payment history.</p>
              </div>
              <span className={`loan-status status-${loan.status.toLowerCase()}`}>{loan.status.toLowerCase()}</span>
            </div>

            <AuthMessage type="notice">{notice}</AuthMessage>
            <AuthMessage>{error}</AuthMessage>

            <section className="repayment-summary" aria-label="Loan repayment summary">
              <div className="repayment-total">
                <span>Total repayable</span>
                <strong>{currencyFormatter.format(totalAmount)}</strong>
                <div className="repayment-progress" role="progressbar" aria-label="Repayment progress" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
                  <span style={{ width: `${progress}%` }} />
                </div>
                <small>{progress}% repaid</small>
              </div>
              <div className="repayment-summary-item">
                <span>Paid amount</span>
                <strong>{currencyFormatter.format(paidAmount)}</strong>
              </div>
              <div className="repayment-summary-item">
                <span>Remaining amount</span>
                <strong>{currencyFormatter.format(remainingAmount)}</strong>
              </div>
              <div className="repayment-summary-item">
                <span>Next payment</span>
                <strong>{formatDate(nextPaymentDate)}</strong>
              </div>
              <div className="repayment-summary-item">
                <span>Due date</span>
                <strong>{formatDate(dueDate)}</strong>
              </div>
            </section>

            <div className="repayment-content-grid">
              <section className="repayment-history-card">
                <div className="repayment-section-heading">
                  <div>
                    <p className="section-eyebrow">Your activity</p>
                    <h2>Repayment history</h2>
                  </div>
                  <section className="repayment-history-card repayment-schedule-card">
                    <div className="repayment-section-heading">
                      <div><p className="section-eyebrow">Scheduled installments</p><h2>EMI schedule</h2></div>
                    </div>
                    {repayments.length ? (
                      <div className="lender-workflow-table-wrap">
                        <table className="lender-workflow-table">
                          <thead><tr><th>Installment</th><th>Due date</th><th>Principal</th><th>Interest</th><th>Total</th><th>Paid</th><th>Status</th></tr></thead>
                          <tbody>{repayments.map((repayment) => <tr key={repayment._id}>
                            <td>EMI {repayment.installmentNumber}</td>
                            <td>{formatDate(repayment.dueDate)}</td>
                            <td>{currencyFormatter.format(repayment.principalAmount)}</td>
                            <td>{currencyFormatter.format(repayment.interestAmount)}</td>
                            <td>{currencyFormatter.format(repayment.amount)}</td>
                            <td>{currencyFormatter.format(repayment.paidAmount)}</td>
                            <td>{repayment.status}</td>
                          </tr>)}</tbody>
                        </table>
                      </div>
                    ) : <p>No EMI schedule is available until the loan is fully funded.</p>}
                  </section>
                  <span>{transactions.length} {transactions.length === 1 ? 'payment' : 'payments'}</span>
                </div>
                {transactions.length === 0 ? (
                  <div className="repayment-history-empty">
                    <span aria-hidden="true">↗</span>
                    <p>Your completed EMI payments will appear here.</p>
                  </div>
                ) : (
                  <div className="repayment-history-list">
                    {transactions.map((transaction) => (
                      <article className="repayment-history-row" key={transaction._id}>
                        <span className="repayment-history-icon" aria-hidden="true">✓</span>
                        <div className="repayment-history-copy">
                          <strong>Loan repayment</strong>
                          <span>{formatDate(transaction.createdAt)} · Ref {transaction.reference}</span>
                        </div>
                        <div className="repayment-history-amount">
                          <strong>−{currencyFormatter.format(transaction.amount)}</strong>
                          <span className={`repayment-transaction-status transaction-${transaction.status.toLowerCase()}`}>
                            {transaction.status.toLowerCase()}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <aside className="repayment-form-card">
                <p className="section-eyebrow">Test-mode wallet</p>
                <h2>{canRepay ? 'Make a repayment' : loan.status === 'DEFAULTED' ? 'Payment unavailable' : 'Repayment complete'}</h2>
                <div className="repayment-wallet-balance">
                  <span>Available balance</span>
                  <strong>{currencyFormatter.format(walletBalance)}</strong>
                </div>
                {canRepay && (
                  <form className="repayment-wallet-deposit" onSubmit={handleAddFunds}>
                    <label className="auth-field" htmlFor="test-wallet-deposit">
                      <span>Add test funds</span>
                      <div className="amount-input-wrap repayment-amount-wrap">
                        <span aria-hidden="true">$</span>
                        <input
                          id="test-wallet-deposit"
                          type="number"
                          min="0.01"
                          step="0.01"
                          inputMode="decimal"
                          value={depositAmount}
                          onChange={(event) => setDepositAmount(event.target.value)}
                          required
                        />
                      </div>
                    </label>
                    <button className="button button-outline" type="submit" disabled={addingFunds}>
                      {addingFunds ? 'Adding…' : 'Add test funds'}
                    </button>
                  </form>
                )}
                {canRepay ? (
                  <form onSubmit={handleSubmit}>
                    <label className="auth-field" htmlFor="repayment-amount">
                      <span>Repayment amount</span>
                      <div className="amount-input-wrap repayment-amount-wrap">
                        <span aria-hidden="true">$</span>
                        <input
                          id="repayment-amount"
                          type="number"
                          min="0.01"
                          max={remainingAmount}
                          step="0.01"
                          inputMode="decimal"
                          value={amount}
                          onChange={(event) => setAmount(event.target.value)}
                          required
                        />
                      </div>
                      <small>Up to {currencyFormatter.format(remainingAmount)} remaining</small>
                    </label>
                    <button className="button button-primary repayment-submit" type="submit" disabled={submitting}>
                      {submitting ? (
                        <><span className="loading-spinner" aria-hidden="true" /> Processing…</>
                      ) : (
                        <>Make Repayment <span aria-hidden="true">→</span></>
                      )}
                    </button>
                  </form>
                ) : loan.status === 'DEFAULTED' ? (
                  <p className="repayment-complete-copy">This loan is marked defaulted. Contact the administrator for next steps.</p>
                ) : (
                  <p className="repayment-complete-copy">
                    This loan is fully repaid. You can still review its transaction history.
                  </p>
                )}
                <p className="repayment-demo-note">
                  Test mode: payments debit this wallet, allocate principal and interest, and credit lender wallets. No real money moves.
                </p>
              </aside>
            </div>
          </>
        )}
      </div>
      <AppBottomNav />
    </main>
  )
}

export default RepaymentPage
