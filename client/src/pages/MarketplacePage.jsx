import { useCallback, useEffect, useState } from 'react'
import AuthMessage from '../components/AuthMessage.jsx'
import { Button } from '../components/DashboardPrimitives.jsx'
import FundingModal from '../components/FundingModal.jsx'
import LoanCard from '../components/LoanCard.jsx'
import MarketplaceLayout from '../components/MarketplaceLayout.jsx'
import useAuth from '../hooks/useAuth.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import { getApiErrorMessage, lenderApi } from '../services/api.js'
import './Marketplace.css'

function MarketplacePage() {
  const { user } = useAuth()
  const [loans, setLoans] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fundingLoan, setFundingLoan] = useState(null)
  const [notification, setNotification] = useState('')
  const [paymentActivity, setPaymentActivity] = useState([])
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({
    sort: 'newest',
    minAmount: '',
    maxAmount: '',
    minRate: '',
    maxRate: '',
    tenure: '',
    riskGrade: '',
  })
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 })
  const [availableBalance, setAvailableBalance] = useState(0)

  const loadMarketplace = useCallback(async () => {
    const params = {
      ...filters,
      search,
      page: pagination.page,
      limit: 9,
    }
    Object.keys(params).forEach((key) => {
      if (params[key] === '') delete params[key]
    })
    const { data } = await lenderApi.getMarketplace(params)
    setLoans(data.data.loans)
    setPagination(data.data.pagination)
    setAvailableBalance(data.data.availableBalance)
  }, [filters, pagination.page, search])

  const applyLoanUpdate = useCallback((updatedLoan) => {
    if (updatedLoan.borrower?._id === user.id || updatedLoan.borrower?._id === user._id) {
      return
    }

    setLoans((currentLoans) => {
      if (!['APPROVED', 'FUNDING'].includes(updatedLoan.status)) {
        return currentLoans.filter((loan) => loan._id !== updatedLoan._id)
      }

      const alreadyListed = currentLoans.some((loan) => loan._id === updatedLoan._id)
      if (!alreadyListed) return [updatedLoan, ...currentLoans]

      return currentLoans.map((loan) => (
        loan._id === updatedLoan._id ? updatedLoan : loan
      ))
    })
    setFundingLoan((currentLoan) => (
      currentLoan?._id === updatedLoan._id ? updatedLoan : currentLoan
    ))
  }, [user.id, user._id])

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      loadMarketplace()
      .then(() => { if (active) setError('') })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(
            requestError,
            'We couldn’t load the marketplace. Please try again.',
          ))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    }, search ? 250 : 0)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [loadMarketplace, search])

  const { connectionError } = usePeerLendSocket({
    loanApproved: () => {
      loadMarketplace().catch((requestError) => {
        setError(getApiErrorMessage(requestError, 'Marketplace updates could not be loaded.'))
      })
    },
    loanUpdated: ({ loan }) => {
      if (loan?._id) applyLoanUpdate(loan)
    },
    loanFunded: ({ loan }) => {
      if (loan?._id) applyLoanUpdate(loan)
    },
    walletUpdated: () => {
      loadMarketplace().catch((requestError) => {
        setError(getApiErrorMessage(requestError, 'Wallet and marketplace updates could not be loaded.'))
      })
    },
    paymentReceived: (event) => {
      if (event?.loan && event?.transaction) {
        setPaymentActivity((current) => [
          event,
          ...current.filter((item) => item.transaction?._id !== event.transaction._id),
        ].slice(0, 4))
      }
    },
    notificationCreated: (event) => {
      if (event?.message) setNotification(event.message)
    },
  })

  async function handleRetry() {
    setError('')
    setLoading(true)
    try {
      await loadMarketplace()
    } catch (requestError) {
      setError(getApiErrorMessage(
        requestError,
        'We couldn’t load the marketplace. Please try again.',
      ))
    } finally {
      setLoading(false)
    }
  }

  return (
    <MarketplaceLayout>
      <section className="marketplace-hero">
        <div className="marketplace-shell marketplace-hero-inner">
          <div>
            <p className="section-eyebrow">The PeerLend community</p>
            <h1>A little support.<br /><span>A lot of possibility.</span></h1>
            <p>Explore requests from real people taking their next step. Every listing here comes from the PeerLend community.</p>
          </div>
          <div className="marketplace-hero-art" aria-hidden="true">
            <span className="marketplace-art-orbit" />
            <span className="marketplace-art-orbit marketplace-art-orbit-inner" />
            <span className="marketplace-art-leaf">✳</span>
            <span className="marketplace-art-label">Good grows<br />together.</span>
          </div>
        </div>
      </section>

      <section className="marketplace-shell marketplace-content" aria-labelledby="marketplace-title">
        <div className="marketplace-heading">
          <div>
            <p className="section-eyebrow">Admin-approved loans</p>
            <h2 id="marketplace-title">Loan Marketplace</h2>
            <p>Only administrator-approved borrower loans appear here. Choose Fund Loan to contribute.</p>
          </div>
          {!loading && !error && (
            <div className="marketplace-count-wrap">
              <span className="marketplace-count">{pagination.total} {pagination.total === 1 ? 'loan' : 'loans'}</span>
              <span className="marketplace-balance">Available test balance: ${Number(availableBalance).toFixed(2)}</span>
            </div>
          )}
        </div>
        <div className="marketplace-data-filters">
          <label>
            <span>Search approved loans</span>
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPagination({ ...pagination, page: 1 }) }} placeholder="Search loan purpose or description" />
          </label>
          <label>
            <span>Sort approved loans</span>
            <select value={filters.sort} onChange={(event) => { setFilters({ ...filters, sort: event.target.value }); setPagination({ ...pagination, page: 1 }) }}>
              <option value="newest">Recently submitted</option>
              <option value="highest-interest">Highest interest</option>
              <option value="lowest-risk">Lowest risk</option>
            </select>
          </label>
          <label><span>Min amount</span><input type="number" min="0" value={filters.minAmount} onChange={(event) => { setFilters({ ...filters, minAmount: event.target.value }); setPagination({ ...pagination, page: 1 }) }} /></label>
          <label><span>Max amount</span><input type="number" min="0" value={filters.maxAmount} onChange={(event) => { setFilters({ ...filters, maxAmount: event.target.value }); setPagination({ ...pagination, page: 1 }) }} /></label>
          <label><span>Min APR %</span><input type="number" min="0" max="60" step="0.01" value={filters.minRate} onChange={(event) => { setFilters({ ...filters, minRate: event.target.value }); setPagination({ ...pagination, page: 1 }) }} /></label>
          <label><span>Max APR %</span><input type="number" min="0" max="60" step="0.01" value={filters.maxRate} onChange={(event) => { setFilters({ ...filters, maxRate: event.target.value }); setPagination({ ...pagination, page: 1 }) }} /></label>
          <label><span>Tenure</span><select value={filters.tenure} onChange={(event) => { setFilters({ ...filters, tenure: event.target.value }); setPagination({ ...pagination, page: 1 }) }}>
            <option value="">All tenures</option>{[3, 6, 9, 12, 18, 24, 36, 48, 60].map((months) => <option value={months} key={months}>{months} months</option>)}
          </select></label>
          <label><span>Risk grade</span><select value={filters.riskGrade} onChange={(event) => { setFilters({ ...filters, riskGrade: event.target.value }); setPagination({ ...pagination, page: 1 }) }}>
            <option value="">All grades</option><option value="A">A · lowest risk</option><option value="B">B</option><option value="C">C</option><option value="D">D · highest risk</option><option value="UNRATED">Unrated</option>
          </select></label>
        </div>
        <div className="ui-chip-group" role="group" aria-label="Filter marketplace by risk grade">
          {[
            { value: '', label: 'All grades' },
            { value: 'A', label: 'Grade A' },
            { value: 'B', label: 'Grade B' },
            { value: 'C', label: 'Grade C' },
            { value: 'D', label: 'Grade D' },
            { value: 'UNRATED', label: 'Unrated' },
          ].map(({ value, label }) => (
            <Button
              active={filters.riskGrade === value}
              aria-pressed={filters.riskGrade === value}
              className="ui-risk-filter"
              key={value || 'all'}
              onClick={() => {
                setFilters({ ...filters, riskGrade: value })
                setPagination({ ...pagination, page: 1 })
              }}
              variant="chip"
            >
              {label}
            </Button>
          ))}
        </div>

        {error && <AuthMessage>{error}</AuthMessage>}
        {notification && <AuthMessage type="notice">{notification}</AuthMessage>}
        {connectionError && <AuthMessage>{connectionError}</AuthMessage>}
        {paymentActivity.length > 0 && (
          <section className="market-live-activity" aria-label="Recent simulated repayment activity">
            <div>
              <p className="section-eyebrow">Live lender activity</p>
              <h3>Recent repayments</h3>
            </div>
            <div className="market-live-activity-list">
              {paymentActivity.map(({ loan, transaction }) => (
                <article key={transaction._id}>
                  <span>Simulated repayment · {loan.purpose}</span>
                  <strong>${Number(transaction.amount).toFixed(2)}</strong>
                </article>
              ))}
            </div>
          </section>
        )}
        {loading ? (
          <div className="marketplace-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <p>Finding available requests…</p>
          </div>
        ) : error ? (
          <div className="marketplace-empty">
            <span className="marketplace-empty-mark" aria-hidden="true">↻</span>
            <h3>We couldn’t load the marketplace.</h3>
            <p>Please check your connection and try again.</p>
            <button className="button button-outline" type="button" onClick={handleRetry}>Try again</button>
          </div>
        ) : loans.length === 0 ? (
          <div className="marketplace-empty">
            <span className="marketplace-empty-mark" aria-hidden="true">✳</span>
            <h3>{search || Object.values(filters).some((value, index) => index > 0 && value) ? 'No loans match these filters.' : 'No administrator-approved loans are available.'}</h3>
            <p>{search || Object.values(filters).some((value, index) => index > 0 && value) ? 'Adjust the filters or clear your search to see more loans.' : 'Approved borrower loans will appear here when the administrator approves them.'}</p>
          </div>
        ) : (
          <div className="marketplace-grid">
            {loans.map((loan) => (
              <LoanCard loan={loan} key={loan._id} onFund={setFundingLoan} />
            ))}
          </div>
        )}
        {pagination.totalPages > 1 && (
          <nav className="marketplace-pagination" aria-label="Marketplace pages">
            <span>Page {pagination.page} of {pagination.totalPages}</span>
            <button type="button" className="button button-outline" disabled={pagination.page <= 1 || loading} onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}>Previous</button>
            <button type="button" className="button button-outline" disabled={pagination.page >= pagination.totalPages || loading} onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}>Next</button>
          </nav>
        )}

        <p className="marketplace-disclaimer">
          Test-mode funding updates the wallet ledger and investment records; no real payment gateway is connected.
        </p>
      </section>
      {fundingLoan && (
        <FundingModal
          loan={fundingLoan}
          onClose={() => setFundingLoan(null)}
          onFunded={applyLoanUpdate}
        />
      )}
    </MarketplaceLayout>
  )
}

export default MarketplacePage
