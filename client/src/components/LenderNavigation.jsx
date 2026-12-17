import { NavLink } from 'react-router-dom'
import NotificationBell from './NotificationBell.jsx'
import './LenderNavigation.css'

const links = [
  { to: '/lender/dashboard', label: 'Dashboard', end: true },
  { to: '/lender/requests', label: 'Requests' },
  { to: '/marketplace', label: 'Marketplace', end: true },
  { to: '/lender/investments', label: 'My Investments' },
  { to: '/lender/repayments', label: 'Repayments' },
  { to: '/lender/wallet', label: 'Wallet' },
  { to: '/transactions', label: 'Transactions', end: true },
  { to: '/lender/profile', label: 'Profile' },
]

function LenderNavigation({ className = '' }) {
  return (
    <nav className={`lender-workflow-nav ${className}`.trim()} aria-label="Lender workspace">
      {links.map(({ to, label, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) => (isActive ? 'is-active' : undefined)}
        >
          {label}
        </NavLink>
      ))}
      <NotificationBell />
    </nav>
  )
}

export default LenderNavigation
