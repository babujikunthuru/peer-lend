import { Link, useLocation, useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth.js'
import useDashboardPointerEffects from '../hooks/useDashboardPointerEffects.js'
import { getRoleHomePath } from '../utils/roleRoutes.js'

const borrowerLinks = [
  { label: 'Dashboard', to: '/borrower' },
  { label: 'Marketplace', to: '/marketplace' },
  { label: 'Portfolio', to: '/borrower?section=applications' },
  { label: 'Repayments', to: '/borrower?section=repayments' },
  { label: 'KYC', to: '/borrower/onboarding' },
  { label: 'Settings', to: '/borrower?section=profile' },
]

const lenderLinks = [
  { label: 'Dashboard', to: '/lender' },
  { label: 'Marketplace', to: '/marketplace' },
  { label: 'Portfolio', to: '/lender/investments' },
  { label: 'Repayments', to: '/lender/repayments' },
  { label: 'KYC', to: '/lender/kyc' },
  { label: 'Settings', to: '/lender/profile' },
]

const extraLinks = {
  BORROWER: [
    { label: 'Apply for a loan', to: '/loans/new' },
    { label: 'Documents', to: '/borrower?section=documents' },
    { label: 'Notifications', to: '/borrower?section=notifications' },
    { label: 'Transactions', to: '/borrower?section=transactions' },
  ],
  LENDER: [
    { label: 'Requests', to: '/lender/requests' },
    { label: 'Wallet', to: '/lender/wallet' },
    { label: 'Transactions', to: '/transactions' },
  ],
}

const pageDetails = [
  { match: (path) => path.startsWith('/admin'), title: 'Admin workspace', subtitle: 'Manage platform operations and account activity.' },
  { match: (path) => path.startsWith('/marketplace'), title: 'Marketplace', subtitle: 'Explore approved borrower loan requests.' },
  { match: (path) => path.startsWith('/lender/requests'), title: 'Loan requests', subtitle: 'Review borrower loan applications.' },
  { match: (path) => path.startsWith('/lender/investments'), title: 'Portfolio', subtitle: 'Track your investments and returns.' },
  { match: (path) => path.startsWith('/lender/repayments'), title: 'Repayments', subtitle: 'Follow repayments across your investments.' },
  { match: (path) => path.startsWith('/lender/wallet'), title: 'Wallet', subtitle: 'Manage your available lender balance.' },
  { match: (path) => path.startsWith('/lender/kyc'), title: 'KYC verification', subtitle: 'Complete your lender identity verification.' },
  { match: (path) => path.startsWith('/lender/profile'), title: 'Settings', subtitle: 'Manage your lender profile.' },
  { match: (path) => path.startsWith('/lender'), title: 'Lender dashboard', subtitle: 'Your lending activity at a glance.' },
  { match: (path) => path.startsWith('/borrower/onboarding'), title: 'KYC verification', subtitle: 'Review your identity verification details.' },
  { match: (path) => path.startsWith('/loans/new'), title: 'Loan application', subtitle: 'Complete your borrower application.' },
  { match: (path) => path.startsWith('/loans/'), title: 'Repayment schedule', subtitle: 'Review your loan repayment details.' },
  { match: (path) => path.startsWith('/transactions'), title: 'Transactions', subtitle: 'Review your account transaction history.' },
  { match: (path) => path.startsWith('/borrower'), title: 'Borrower dashboard', subtitle: 'Manage your loan and account activity.' },
  { match: (path) => path.startsWith('/my-loans'), title: 'My loans', subtitle: 'Review your loan applications.' },
]

function getActiveRole(pathname, role, preferredRole) {
  if (pathname.startsWith('/admin')) return 'ADMIN'
  if (pathname.startsWith('/lender') || pathname.startsWith('/marketplace')) return 'LENDER'
  if (pathname.startsWith('/borrower') || pathname.startsWith('/loans') || pathname.startsWith('/my-loans')) return 'BORROWER'
  return role === 'BOTH' ? preferredRole?.toUpperCase() || 'BORROWER' : role
}

function isActiveLink(to, location) {
  const [pathname, search = ''] = to.split('?')
  const exactPath = pathname === location.pathname
  const nestedWorkspacePage = ['/marketplace', '/lender/requests', '/lender/investments']
    .some((basePath) => pathname === basePath && location.pathname.startsWith(`${basePath}/`))
  if (!exactPath && !nestedWorkspacePage) return false
  if (!search) {
    if (pathname !== '/borrower') return true
    const section = new URLSearchParams(location.search).get('section')
    return !section || section === 'overview'
  }
  return new URLSearchParams(search).get('section') === new URLSearchParams(location.search).get('section')
}

function ApplicationShell({ children }) {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const pathname = location.pathname
  useDashboardPointerEffects()

  const workspaceRoute = [
    '/dashboard',
    '/transactions',
    '/admin',
    '/borrower',
    '/lender',
    '/marketplace',
    '/loans',
    '/my-loans',
  ].some((basePath) => pathname === basePath || pathname.startsWith(`${basePath}/`))

  if (!user || !workspaceRoute) return children

  const role = user.role?.toUpperCase()
  const activeRole = getActiveRole(pathname, role, user.preferredRole)
  const allowedRoles = role === 'BOTH' ? ['LENDER', 'BORROWER'] : role ? [role] : []
  const activePage = pageDetails.find(({ match }) => match(pathname))
  const showPrimarySidebar = role !== 'ADMIN' && pathname !== '/borrower'
  const primaryLinks = activeRole === 'LENDER' ? lenderLinks : borrowerLinks
  const secondaryLinks = extraLinks[activeRole] || []

  function switchRole(nextRole) {
    navigate(getRoleHomePath(role, nextRole), { replace: false })
  }

  const roleSwitcher = allowedRoles.length > 1 && (
    <div className="royal-app-controls">
      <div className="royal-role-switcher" role="group" aria-label={`Switch workspace role from ${activePage?.title || 'current workspace'}`}>
        {allowedRoles.map((item) => {
          const label = item.charAt(0) + item.slice(1).toLowerCase()
          return (
            <button
              className={activeRole === item ? 'is-active' : ''}
              type="button"
              key={item}
              aria-pressed={activeRole === item}
              onClick={() => switchRole(item)}
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <div className={`royal-app-shell${showPrimarySidebar ? ' has-primary-sidebar' : ''}`}>
      {showPrimarySidebar && (
        <aside className="royal-app-sidebar" aria-label="Main navigation">
          <Link className="royal-app-brand" to={getRoleHomePath(role, user.preferredRole)}>
            <span className="royal-app-brand-mark" aria-hidden="true" />
            <span>PeerLend</span>
          </Link>
          <nav className="royal-app-nav" aria-label="Workspace pages">
            {primaryLinks.map((item) => (item.unavailable || (item.label === 'Marketplace' && role === 'BORROWER'))
              ? <span className="royal-app-nav-link is-unavailable" key={item.label} aria-disabled="true">{item.label}</span>
              : (
                <Link
                  className={`royal-app-nav-link${isActiveLink(item.to, location) ? ' is-active' : ''}`}
                  key={item.label}
                  to={item.to}
                  aria-current={isActiveLink(item.to, location) ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              ))}
          </nav>
          {secondaryLinks.length > 0 && (
            <details className="royal-app-more">
              <summary>More workspace links</summary>
              <nav aria-label="More workspace pages">
                {secondaryLinks.map(({ label, to }) => (
                  <Link className="royal-app-nav-link" key={label} to={to}>{label}</Link>
                ))}
              </nav>
            </details>
          )}
          {roleSwitcher}
        </aside>
      )}
      <div className="royal-app-main">
        {!showPrimarySidebar && roleSwitcher && (
          <header className="royal-app-topbar royal-app-role-bar">{roleSwitcher}</header>
        )}
        <div className="royal-app-content">{children}</div>
      </div>
    </div>
  )
}

export default ApplicationShell
