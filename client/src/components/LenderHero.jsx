import { Link } from 'react-router-dom'
import { CountUp } from './DashboardPrimitives.jsx'
import formatINR from '../utils/formatCurrency.js'

function LenderHero({ user, portfolioValue }) {
  const accountLast4 = String(user.bankDetails?.accountNumberLast4 || '').replace(/\D/g, '').slice(-4)
  const maskedAccount = accountLast4 ? `•••• ${accountLast4}` : '•••• ••••'
  const accountName = String(user.name || 'రుణదాత').trim().toLocaleUpperCase() || 'రుణదాత'
  const coinLayers = Array.from({ length: 11 }, (_, index) => index - 5)

  return (
    <section className="role-dashboard-hero lender-dashboard-hero">
      <div className="role-dashboard-hero-copy">
        <p className="section-eyebrow">మీ డబ్బు మీ కోసం పనిచేస్తోంది</p>
        <h2>మొత్తం పెట్టుబడుల విలువ</h2>
        <strong className="role-dashboard-hero-value">
          <CountUp value={portfolioValue} formatValue={formatINR} duration={1700} />
        </strong>
        <p className="role-dashboard-hero-return">▲ 12.4% XIRR · మీ డబ్బు వృద్ధి చెందుతూనే ఉంటుంది</p>
        <small>పెట్టుబడి పెట్టిన అసలు మొత్తం మరియు నమోదైన వడ్డీ. XIRR సూచనాత్మకం మాత్రమే; మీ ఖాతా API వ్యక్తిగత XIRRను లెక్కించదు.</small>
        <Link className="ui-button ui-button--primary" to="/marketplace">ఇప్పుడే పెట్టుబడి పెట్టండి →</Link>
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
          <span className="scene-card-brand">PeerLend</span>
          <span className="scene-card-account">{maskedAccount}</span>
          <span className="scene-card-name">{accountName} · రుణదాత</span>
        </div>
      </div>
    </section>
  )
}

export default LenderHero
