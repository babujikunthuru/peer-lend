import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AppBottomNav from '../components/AppBottomNav.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, loanApi } from '../services/api.js'
import translateApiMessage from '../utils/translateApiMessage.js'
import './LoanPages.css'
import './RepaymentPage.css'

const currencyFormatter = new Intl.NumberFormat('te-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('te-IN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const statusLabels = {
  PENDING: 'పెండింగ్‌లో ఉంది',
  PAID: 'చెల్లించబడింది',
  OVERDUE: 'గడువు దాటింది',
  COMPLETED: 'పూర్తయింది',
  DEFAULTED: 'ఎగవేత',
  FAILED: 'విఫలమైంది',
  PROCESSING: 'ప్రాసెస్ అవుతోంది',
  ACTIVE: 'క్రియాశీలం',
  FUNDED: 'నిధులు సమకూరాయి',
}

function formatDate(value) {
  if (!value) return 'షెడ్యూల్ చేయలేదు'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'షెడ్యూల్ చేయలేదు' : dateFormatter.format(date)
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
            'ఈ రుణం తిరిగి చెల్లింపు వివరాలను లోడ్ చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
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
    navigate('/login', { replace: true, state: { notice: 'మీరు లాగ్ అవుట్ అయ్యారు.' } })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const repaymentAmount = Number(amount)
    if (!Number.isFinite(repaymentAmount) || repaymentAmount < 0.01) {
      setError('కనీసం ₹0.01 తిరిగి చెల్లింపు మొత్తాన్ని నమోదు చేయండి.')
      return
    }
    if (Math.round(repaymentAmount * 100) !== repaymentAmount * 100) {
      setError('రెండు దశాంశ స్థానాలకు మించని మొత్తాన్ని నమోదు చేయండి.')
      return
    }
    if (repaymentAmount > remainingAmount) {
      setError(`మీరు తిరిగి చెల్లించే మొత్తం మిగిలిన బాకీ ${currencyFormatter.format(remainingAmount)} కంటే ఎక్కువ ఉండకూడదు.`)
      return
    }
    if (repaymentAmount > walletBalance) {
      setError(`మీ పరీక్ష వాలెట్‌లో ${currencyFormatter.format(walletBalance)} అందుబాటులో ఉంది. పరీక్ష నిధులు జోడించండి లేదా తక్కువ మొత్తం నమోదు చేయండి.`)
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
      setNotice(data.message ? translateApiMessage(data.message) : 'నమూనా తిరిగి చెల్లింపు విజయవంతమైంది.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'ఈ తిరిగి చెల్లింపును ప్రాసెస్ చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.'))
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
      setError('కనీసం ₹0.01, రెండు దశాంశ స్థానాలకు మించని మొత్తాన్ని నమోదు చేయండి.')
      return
    }

    setAddingFunds(true)
    try {
      const { data } = await loanApi.addBorrowerWalletFunds(value)
      setWalletBalance(Number(data.data.availableBalance) || 0)
      setNotice(data.message ? translateApiMessage(data.message) : 'పరీక్ష మోడ్ నిధులు మీ వాలెట్‌కు జోడించబడ్డాయి.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'పరీక్ష నిధులు జోడించలేకపోయాం. మళ్లీ ప్రయత్నించండి.'))
    } finally {
      setAddingFunds(false)
    }
  }

  return (
    <main className="loan-app-page">
      <header className="dashboard-nav">
        <Logo home />
        <nav className="loan-nav-links" aria-label="ఖాతా నావిగేషన్">
          <Link to="/dashboard">డాష్‌బోర్డ్</Link>
          <Link className="loan-nav-active" to="/my-loans">నా రుణాలు</Link>
          <Link to="/transactions">లావాదేవీలు</Link>
          <NotificationBell />
          <button className="button dashboard-logout" type="button" onClick={handleLogout}>లాగ్ అవుట్</button>
        </nav>
      </header>

      <div className="loan-page-shell repayment-shell">
        <Link className="loan-back-link" to="/my-loans">← నా రుణాలకు తిరిగి వెళ్లండి</Link>

        {loading ? (
          <div className="loan-list-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>మీ తిరిగి చెల్లింపు వివరాలు లోడ్ అవుతున్నాయి…</p>
          </div>
        ) : error && !loan ? (
          <div className="loan-empty-state">
            <AuthMessage>{error}</AuthMessage>
            <h1>తిరిగి చెల్లింపు వివరాలు అందుబాటులో లేవు</h1>
            <p>ఈ రుణాన్ని లోడ్ చేయలేకపోయాం. నా రుణాలకు తిరిగి వెళ్లి మళ్లీ ప్రయత్నించండి.</p>
            <Link className="button button-outline" to="/my-loans">నా రుణాలకు తిరిగి వెళ్లండి</Link>
          </div>
        ) : loan && (
          <>
            <div className="repayment-heading">
              <div className="loan-page-heading">
                <p className="section-eyebrow">రుణగ్రహీత ఖాతా</p>
                <h1>రుణ చెల్లింపు</h1>
                <p>{loan.purpose} · నమస్కారం {user.name.split(' ')[0]}, మీ పురోగతి, చెల్లింపు చరిత్రను చూడండి.</p>
              </div>
              <span className={`loan-status status-${loan.status.toLowerCase()}`}>{statusLabels[loan.status] || 'తెలియని స్థితి'}</span>
            </div>

            <AuthMessage type="notice">{notice}</AuthMessage>
            <AuthMessage>{error}</AuthMessage>

            <section className="repayment-summary" aria-label="రుణ తిరిగి చెల్లింపు సారాంశం">
              <div className="repayment-total">
                <span>మొత్తం తిరిగి చెల్లించాల్సినది</span>
                <strong>{currencyFormatter.format(totalAmount)}</strong>
                <div className="repayment-progress" role="progressbar" aria-label="తిరిగి చెల్లింపు పురోగతి" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
                  <span style={{ width: `${progress}%` }} />
                </div>
                <small>{progress}% చెల్లించబడింది</small>
              </div>
              <div className="repayment-summary-item">
                <span>చెల్లించిన మొత్తం</span>
                <strong>{currencyFormatter.format(paidAmount)}</strong>
              </div>
              <div className="repayment-summary-item">
                <span>మిగిలిన మొత్తం</span>
                <strong>{currencyFormatter.format(remainingAmount)}</strong>
              </div>
              <div className="repayment-summary-item">
                <span>తదుపరి చెల్లింపు</span>
                <strong>{formatDate(nextPaymentDate)}</strong>
              </div>
              <div className="repayment-summary-item">
                <span>గడువు తేదీ</span>
                <strong>{formatDate(dueDate)}</strong>
              </div>
            </section>

            <div className="repayment-content-grid">
              <section className="repayment-history-card">
                <div className="repayment-section-heading">
                  <div>
                    <p className="section-eyebrow">మీ లావాదేవీలు</p>
                    <h2>తిరిగి చెల్లింపు చరిత్ర</h2>
                  </div>
                  <section className="repayment-history-card repayment-schedule-card">
                    <div className="repayment-section-heading">
                      <div><p className="section-eyebrow">షెడ్యూల్ చేసిన వాయిదాలు</p><h2>EMI షెడ్యూల్</h2></div>
                    </div>
                    {repayments.length ? (
                      <div className="lender-workflow-table-wrap">
                        <table className="lender-workflow-table">
                          <thead><tr><th>వాయిదా</th><th>గడువు తేదీ</th><th>అసలు</th><th>వడ్డీ</th><th>మొత్తం</th><th>చెల్లించినది</th><th>స్థితి</th></tr></thead>
                          <tbody>{repayments.map((repayment) => <tr key={repayment._id}>
                            <td>EMI {repayment.installmentNumber}</td>
                            <td>{formatDate(repayment.dueDate)}</td>
                            <td>{currencyFormatter.format(repayment.principalAmount)}</td>
                            <td>{currencyFormatter.format(repayment.interestAmount)}</td>
                            <td>{currencyFormatter.format(repayment.amount)}</td>
                            <td>{currencyFormatter.format(repayment.paidAmount)}</td>
                            <td>{statusLabels[repayment.status] || 'తెలియని స్థితి'}</td>
                          </tr>)}</tbody>
                        </table>
                      </div>
                    ) : <p>రుణానికి పూర్తిగా నిధులు సమకూరే వరకు EMI షెడ్యూల్ అందుబాటులో ఉండదు.</p>}
                  </section>
                  <span>{transactions.length} {transactions.length === 1 ? 'చెల్లింపు' : 'చెల్లింపులు'}</span>
                </div>
                {transactions.length === 0 ? (
                  <div className="repayment-history-empty">
                    <span aria-hidden="true">↗</span>
                    <p>మీరు చేసిన EMI చెల్లింపులు ఇక్కడ కనిపిస్తాయి.</p>
                  </div>
                ) : (
                  <div className="repayment-history-list">
                    {transactions.map((transaction) => (
                      <article className="repayment-history-row" key={transaction._id}>
                        <span className="repayment-history-icon" aria-hidden="true">✓</span>
                        <div className="repayment-history-copy">
                          <strong>రుణ తిరిగి చెల్లింపు</strong>
                          <span>{formatDate(transaction.createdAt)} · సూచన {transaction.reference}</span>
                        </div>
                        <div className="repayment-history-amount">
                          <strong>−{currencyFormatter.format(transaction.amount)}</strong>
                          <span className={`repayment-transaction-status transaction-${transaction.status.toLowerCase()}`}>
                            {statusLabels[transaction.status] || 'తెలియని స్థితి'}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <aside className="repayment-form-card">
                <p className="section-eyebrow">పరీక్ష మోడ్ వాలెట్</p>
                <h2>{canRepay ? 'చెల్లింపు చేయండి' : loan.status === 'DEFAULTED' ? 'చెల్లింపు అందుబాటులో లేదు' : 'తిరిగి చెల్లింపు పూర్తయింది'}</h2>
                <div className="repayment-wallet-balance">
                  <span>అందుబాటులో ఉన్న నిల్వ</span>
                  <strong>{currencyFormatter.format(walletBalance)}</strong>
                </div>
                {canRepay && (
                  <form className="repayment-wallet-deposit" onSubmit={handleAddFunds}>
                    <label className="auth-field" htmlFor="test-wallet-deposit">
                      <span>పరీక్ష నిధులు జోడించండి</span>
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
                      {addingFunds ? 'జోడిస్తోంది…' : 'పరీక్ష నిధులు జోడించండి'}
                    </button>
                  </form>
                )}
                {canRepay ? (
                  <form onSubmit={handleSubmit}>
                    <label className="auth-field" htmlFor="repayment-amount">
                      <span>తిరిగి చెల్లింపు మొత్తం</span>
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
                      <small>మిగిలిన మొత్తం {currencyFormatter.format(remainingAmount)} వరకు</small>
                    </label>
                    <button className="button button-primary repayment-submit" type="submit" disabled={submitting}>
                      {submitting ? (
                        <><span className="loading-spinner" aria-hidden="true" /> ప్రాసెస్ అవుతోంది…</>
                      ) : (
                        <>చెల్లించండి <span aria-hidden="true">→</span></>
                      )}
                    </button>
                  </form>
                ) : loan.status === 'DEFAULTED' ? (
                  <p className="repayment-complete-copy">ఈ రుణం ఎగవేతగా గుర్తించబడింది. తదుపరి చర్యల కోసం నిర్వాహకుడిని సంప్రదించండి.</p>
                ) : (
                  <p className="repayment-complete-copy">
                    ఈ రుణం పూర్తిగా చెల్లించబడింది. దీని లావాదేవీ చరిత్రను చూడవచ్చు.
                  </p>
                )}
                <p className="repayment-demo-note">
                  పరీక్ష మోడ్: చెల్లింపులు ఈ వాలెట్ నుంచి తగ్గించి, అసలు, వడ్డీని కేటాయించి, రుణదాతల వాలెట్‌లకు జమ చేస్తాయి. నిజమైన డబ్బు బదిలీ కాదు.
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
