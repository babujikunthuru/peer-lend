import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import AppBottomNav from '../components/AppBottomNav.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import LenderNavigation from '../components/LenderNavigation.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, transactionApi } from '../services/api.js'
import './TransactionsPage.css'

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

const filters = [
  { label: 'అన్నీ', value: 'ALL' },
  { label: 'నిధుల సమీకరణ', value: 'FUNDING' },
  { label: 'రుణ పంపిణీ', value: 'DISBURSEMENT' },
  { label: 'తిరిగి చెల్లింపు', value: 'REPAYMENT' },
  { label: 'వడ్డీ', value: 'INTEREST' },
  { label: 'డిపాజిట్', value: 'DEPOSIT' },
  { label: 'విత్‌డ్రా', value: 'WITHDRAWAL' },
  { label: 'వాపసు', value: 'REFUND' },
]

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'తేదీ అందుబాటులో లేదు' : dateFormatter.format(date)
}

function displayType(type) {
  const labels = {
    SIMULATED_FUNDING: 'నిధుల సమీకరణ',
    FUNDING: 'నిధుల సమీకరణ',
    DISBURSEMENT: 'రుణ పంపిణీ',
    REPAYMENT: 'తిరిగి చెల్లింపు',
    REPAYMENT_RECEIVED: 'అందిన తిరిగి చెల్లింపు',
    INTEREST: 'వడ్డీ',
    DEPOSIT: 'డిపాజిట్',
    WITHDRAWAL: 'విత్‌డ్రా',
    REFUND: 'వాపసు',
    PLATFORM_FEE: 'ప్లాట్‌ఫారమ్ రుసుము',
  }
  return labels[type] || 'ఇతర లావాదేవీ'
}

function displayStatus(status) {
  const labels = { PENDING: 'పెండింగ్‌లో ఉంది', COMPLETED: 'పూర్తయింది', FAILED: 'విఫలమైంది', APPROVED: 'ఆమోదించబడింది', REJECTED: 'తిరస్కరించబడింది' }
  return labels[status] || (status ? 'ఇతర స్థితి' : '')
}

function TransactionsPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [transactions, setTransactions] = useState([])
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 })
  const [type, setType] = useState('ALL')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('date')
  const [sortOrder, setSortOrder] = useState('desc')
  const [status, setStatus] = useState('ALL')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [requestVersion, setRequestVersion] = useState(0)

  usePeerLendSocket({
    loanFunded: ({ transaction }) => {
      if (transaction?.type === 'FUNDING') setRequestVersion((version) => version + 1)
    },
    paymentReceived: ({ transaction }) => {
      if (transaction?.type === 'REPAYMENT') setRequestVersion((version) => version + 1)
    },
    repaymentMade: ({ transaction }) => {
      if (transaction?.type === 'REPAYMENT') setRequestVersion((version) => version + 1)
    },
    paymentCompleted: ({ transaction }) => {
      if (transaction?.type === 'REPAYMENT') setRequestVersion((version) => version + 1)
    },
    walletUpdated: () => setRequestVersion((version) => version + 1),
  })

  useEffect(() => {
    let active = true
    const debounce = window.setTimeout(() => {
      setLoading(true)
      setError('')

      transactionApi.getAll({
        type,
        status,
        from,
        to,
        search,
        sortBy,
        sortOrder,
        page: pagination.page,
        limit: 10,
      })
        .then(({ data }) => {
          if (!active) return
          setTransactions(data.data.transactions)
          setPagination(data.data.pagination)
        })
        .catch((requestError) => {
          if (active) {
            setError(getApiErrorMessage(
              requestError,
              'మీ లావాదేవీలను లోడ్ చేయలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.',
            ))
          }
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, search ? 250 : 0)

    return () => {
      active = false
      window.clearTimeout(debounce)
    }
  }, [type, status, from, to, search, sortBy, sortOrder, pagination.page, requestVersion])

  function handleFilter(nextType) {
    setType(nextType)
    setPagination((current) => ({ ...current, page: 1 }))
  }

  function handleSearch(event) {
    setSearch(event.target.value)
    setPagination((current) => ({ ...current, page: 1 }))
  }

  function handleLogout() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'మీరు సైన్ అవుట్ అయ్యారు.' } })
  }

  function exportTransactions() {
    const fields = ['reference', 'type', 'amount', 'status', 'createdAt']
    const csv = [
      fields.join(','),
      ...transactions.map((transaction) => fields.map((field) => {
        const value = String(transaction[field] ?? '')
        return `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`
      }).join(',')),
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'peerlend-transactions.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="transaction-page">
      <header className={`dashboard-nav transaction-nav${['LENDER', 'BOTH'].includes(user.role?.toUpperCase()) ? ' lender-dashboard-nav' : ''}`}>
        <Logo home />
        {['LENDER', 'BOTH'].includes(user.role?.toUpperCase())
          ? <LenderNavigation />
          : <nav className="loan-nav-links" aria-label="ఖాతా నావిగేషన్">
            <Link to="/dashboard">డాష్‌బోర్డ్</Link>
            <Link to="/my-loans">నా రుణాలు</Link>
            <Link className="loan-nav-active" to="/transactions">లావాదేవీలు</Link>
            <NotificationBell />
            <button className="button dashboard-logout" type="button" onClick={handleLogout}>లాగ్ అవుట్</button>
          </nav>}
        {['LENDER', 'BOTH'].includes(user.role?.toUpperCase()) && (
          <div className="lender-workflow-user">
            <strong>{user.name}</strong>
            <button className="button dashboard-logout" type="button" onClick={handleLogout}>లాగ్ అవుట్</button>
          </div>
        )}
      </header>

      <div className="transaction-shell">
        <div className="transaction-page-heading">
          <div>
            <p className="section-eyebrow">మీ ఖాతా కార్యకలాపాలు</p>
            <h1>లావాదేవీలు</h1>
            <p>మీ PeerLend ఖాతాకు సంబంధించిన నిధుల సమీకరణ, తిరిగి చెల్లింపులు, వాపసులను పరిశీలించండి.</p>
          </div>
          {!loading && !error && (
            <span className="transaction-total-count">
              {pagination.total} {pagination.total === 1 ? 'లావాదేవీ' : 'లావాదేవీలు'}
            </span>
          )}
        </div>

        <section className="transaction-toolbar" aria-label="లావాదేవీ వడపోతలు">
          <div className="transaction-filters" role="group" aria-label="లావాదేవీ రకాన్ని వడపోసండి">
            {filters.map((filter) => (
              <button
                className={`transaction-filter${type === filter.value ? ' transaction-filter-active' : ''}`}
                type="button"
                key={filter.value}
                aria-pressed={type === filter.value}
                onClick={() => handleFilter(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <div className="transaction-controls">
            <label className="transaction-search">
              <span className="sr-only">లావాదేవీలను వెతకండి</span>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.5" stroke="currentColor" strokeWidth="1.7" />
                <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={handleSearch}
                placeholder="ID లేదా రుణాన్ని వెతకండి"
                maxLength={100}
              />
            </label>
            <label className="transaction-sort">
              <span className="sr-only">లావాదేవీలను క్రమబద్ధీకరించండి</span>
              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(event) => {
                  const [nextSortBy, nextSortOrder] = event.target.value.split(':')
                  setSortBy(nextSortBy)
                  setSortOrder(nextSortOrder)
                  setPagination((current) => ({ ...current, page: 1 }))
                }}
              >
                <option value="date:desc">కొత్తవి ముందు</option>
                <option value="date:asc">పాతవి ముందు</option>
                <option value="amount:desc">మొత్తం: ఎక్కువ నుంచి తక్కువకు</option>
                <option value="amount:asc">మొత్తం: తక్కువ నుంచి ఎక్కువకు</option>
              </select>
            </label>
            <label className="transaction-sort">
              <span className="sr-only">లావాదేవీ స్థితిని వడపోసండి</span>
              <select value={status} onChange={(event) => { setStatus(event.target.value); setPagination((current) => ({ ...current, page: 1 })) }}>
                <option value="ALL">అన్ని స్థితులు</option>
                <option value="PENDING">పెండింగ్‌లో ఉంది</option>
                <option value="COMPLETED">పూర్తయింది</option>
                <option value="FAILED">విఫలమైంది</option>
              </select>
            </label>
            <label className="transaction-date-filter">నుండి <input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPagination((current) => ({ ...current, page: 1 })) }} /></label>
            <label className="transaction-date-filter">వరకు <input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPagination((current) => ({ ...current, page: 1 })) }} /></label>
            <button className="button button-outline" type="button" onClick={exportTransactions} disabled={!transactions.length}>ఈ పేజీ CSV ఎగుమతి</button>
          </div>
        </section>

        {error && (
          <div className="transaction-state transaction-error" role="alert">
            <span className="transaction-state-icon" aria-hidden="true">!</span>
            <h2>లావాదేవీలు అందుబాటులో లేవు</h2>
            <p>{error}</p>
            <button className="button button-outline" type="button" onClick={() => setRequestVersion((v) => v + 1)}>
              మళ్లీ ప్రయత్నించండి
            </button>
          </div>
        )}

        {!error && loading ? (
          <div className="transaction-state" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>మీ లావాదేవీలను లోడ్ చేస్తున్నాం…</p>
          </div>
        ) : !error && transactions.length === 0 ? (
          <div className="transaction-state transaction-empty">
            <span className="transaction-state-icon" aria-hidden="true">↗</span>
            <h2>{search || type !== 'ALL' || status !== 'ALL' || from || to ? 'సరిపోలే లావాదేవీలు లేవు' : 'ఇంకా లావాదేవీలు లేవు'}</h2>
            <p>
              {search || type !== 'ALL' || status !== 'ALL' || from || to
                ? 'లావాదేవీ రకాన్ని లేదా శోధన పదాలను మార్చి చూడండి.'
                : 'నిధుల సమీకరణ, తిరిగి చెల్లింపు కార్యకలాపాలు అందుబాటులోకి వచ్చినప్పుడు ఇక్కడ కనిపిస్తాయి.'}
            </p>
            {(search || type !== 'ALL' || status !== 'ALL' || from || to) && (
              <button
                className="button button-outline"
                type="button"
                onClick={() => {
                  setSearch('')
                  handleFilter('ALL')
                  setStatus('ALL')
                  setFrom('')
                  setTo('')
                }}
              >
                వడపోతలను తొలగించండి
              </button>
            )}
          </div>
        ) : !error && (
          <>
            <div className="transaction-table-wrap">
              <table className="transaction-table">
                <thead>
                  <tr>
                    <th scope="col">లావాదేవీ ID</th>
                    <th scope="col">తేదీ</th>
                    <th scope="col">రకం</th>
                    <th scope="col">రుణం</th>
                    <th scope="col">మొత్తం</th>
                    <th scope="col">స్థితి</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => (
                    <tr key={transaction._id}>
                      <td>
                        <span className="transaction-reference" title={transaction._id}>
                          {transaction.reference || transaction._id}
                        </span>
                      </td>
                      <td>{formatDate(transaction.createdAt)}</td>
                      <td>
                        <span className={`transaction-type-badge transaction-type-${transaction.type.toLowerCase().replace('simulated_', '')}`}>
                          {displayType(transaction.type)}
                        </span>
                      </td>
                      <td>
                        <span className="transaction-loan-title">
                          {transaction.loan?.purpose || 'రుణ అభ్యర్థన'}
                        </span>
                        {transaction.loan?._id && (
                          <span className="transaction-loan-id">రుణం {transaction.loan._id.slice(-8)}</span>
                        )}
                      </td>
                      <td className="transaction-amount">{currencyFormatter.format(transaction.amount)}</td>
                      <td>
                        <span className={`transaction-status transaction-status-${transaction.status.toLowerCase()}`}>
                          {displayStatus(transaction.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pagination.totalPages > 1 && (
              <nav className="transaction-pagination" aria-label="లావాదేవీ పేజీలు">
                <span>పేజీ {pagination.page} / {pagination.totalPages}</span>
                <div>
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={pagination.page <= 1 || loading}
                    onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}
                  >
                    మునుపటి
                  </button>
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={pagination.page >= pagination.totalPages || loading}
                    onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))}
                  >
                    తదుపరి
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
        <p className="transaction-demo-note">PeerLend డెమో కార్యకలాపాల కోసం లావాదేవీ చరిత్ర అందించబడింది. నిజమైన చెల్లింపులు ప్రాసెస్ చేయబడవు.</p>
      </div>
      <AppBottomNav />
    </main>
  )
}

export default TransactionsPage
