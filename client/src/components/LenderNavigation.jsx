import { NavLink } from 'react-router-dom'
import NotificationBell from './NotificationBell.jsx'
import './LenderNavigation.css'

const links = [
  { to: '/lender/dashboard', label: 'డాష్‌బోర్డ్', end: true },
  { to: '/lender/requests', label: 'అభ్యర్థనలు' },
  { to: '/marketplace', label: 'మార్కెట్‌ప్లేస్', end: true },
  { to: '/lender/investments', label: 'నా పెట్టుబడులు' },
  { to: '/lender/repayments', label: 'తిరిగి చెల్లింపులు' },
  { to: '/lender/wallet', label: 'వాలెట్' },
  { to: '/transactions', label: 'లావాదేవీలు', end: true },
  { to: '/lender/profile', label: 'ప్రొఫైల్' },
]

function LenderNavigation({ className = '' }) {
  return (
    <nav className={`lender-workflow-nav ${className}`.trim()} aria-label="రుణదాత కార్యస్థలం">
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
