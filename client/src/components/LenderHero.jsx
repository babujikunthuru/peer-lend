import { Link } from 'react-router-dom'
import { CountUp } from './DashboardPrimitives.jsx'
import formatINR from '../utils/formatCurrency.js'

function LenderHero({ user, portfolioValue }) {
  const accountLast4 = String(user.bankDetails?.accountNumberLast4 || '').replace(/\D/g, '').slice(-4)
  const maskedAccount = accountLast4 ? `•••• ${accountLast4}` : '•••• ••••'
  const accountName = String(user.name || 'Lender').trim().toLocaleUpperCase() || 'LENDER'
  const coinLayers = Array.from({ length: 11 }, (_, index) => index - 5)

  return (
    <section className="role-dashboard-hero lender-dashboard-hero">
      <div className="role-dashboard-hero-copy">
        <p className="section-eyebrow">Your money, working for you</p>
        <h2>Total portfolio value</h2>
        <strong className="role-dashboard-hero-value">
          <CountUp value={portfolioValue} formatValue={formatINR} duration={1700} />
        </strong>
        <p className="role-dashboard-hero-return">▲ 12.4% XIRR · your money keeps earning</p>
        <small>Invested capital plus recorded interest. XIRR is illustrative; your account API does not calculate an individual XIRR.</small>
        <Link className="ui-button ui-button--primary" to="/marketplace">Invest now →</Link>
      </div>
      <div className="scene" aria-hidden="true">
        <div className="scene-shadow" />
        <div className="scene-coin">
          {coinLayers.map((depth) => (
            <span
              className="scene-coin-layer"
              key={depth}
              style={{
                transform: depth === -5
                  ? 'rotateY(180deg) translateZ(5px)'
                  : `translateZ(${depth}px)`,
              }}
            >
              {Math.abs(depth) === 5 ? '₹' : ''}
            </span>
          ))}
        </div>
        <div className="scene-credit-card">
          <span className="scene-card-brand">LendLoop</span>
          <span className="scene-card-account">{maskedAccount}</span>
          <span className="scene-card-name">{accountName} · LENDER</span>
        </div>
      </div>
    </section>
  )
}

export default LenderHero
