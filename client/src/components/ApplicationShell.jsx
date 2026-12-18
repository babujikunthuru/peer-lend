import { Link, useLocation, useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth.js'
import useDashboardPointerEffects from '../hooks/useDashboardPointerEffects.js'
import { getRoleHomePath } from '../utils/roleRoutes.js'

const borrowerLinks = [
  { label: 'డాష్‌బోర్డ్', to: '/borrower' },
  { label: 'మార్కెట్‌ప్లేస్', to: '/marketplace' },
  { label: 'పోర్ట్‌ఫోలియో', to: '/borrower?section=applications' },
  { label: 'చెల్లింపులు', to: '/borrower?section=repayments' },
  { label: 'KYC', to: '/borrower/onboarding' },
  { label: 'సెట్టింగ్‌లు', to: '/borrower?section=profile' },
]

const lenderLinks = [
  { label: 'డాష్‌బోర్డ్', to: '/lender' },
  { label: 'మార్కెట్‌ప్లేస్', to: '/marketplace' },
  { label: 'పోర్ట్‌ఫోలియో', to: '/lender/investments' },
  { label: 'చెల్లింపులు', to: '/lender/repayments' },
  { label: 'KYC', to: '/lender/kyc' },
  { label: 'సెట్టింగ్‌లు', to: '/lender/profile' },
]

const extraLinks = {
  BORROWER: [
    { label: 'రుణం కోసం దరఖాస్తు', to: '/loans/new' },
    { label: 'పత్రాలు', to: '/borrower?section=documents' },
    { label: 'నోటిఫికేషన్లు', to: '/borrower?section=notifications' },
    { label: 'లావాదేవీలు', to: '/borrower?section=transactions' },
  ],
  LENDER: [
    { label: 'అభ్యర్థనలు', to: '/lender/requests' },
    { label: 'వాలెట్', to: '/lender/wallet' },
    { label: 'లావాదేవీలు', to: '/transactions' },
  ],
}

const pageDetails = [
  { match: (path) => path.startsWith('/admin'), title: 'అడ్మిన్ వర్క్‌స్పేస్', subtitle: 'ప్లాట్‌ఫారమ్ కార్యకలాపాలు, ఖాతా వివరాలను నిర్వహించండి.' },
  { match: (path) => path.startsWith('/marketplace'), title: 'మార్కెట్‌ప్లేస్', subtitle: 'ఆమోదించిన రుణగ్రహీతల అభ్యర్థనలను పరిశీలించండి.' },
  { match: (path) => path.startsWith('/lender/requests'), title: 'రుణ అభ్యర్థనలు', subtitle: 'రుణగ్రహీతల దరఖాస్తులను పరిశీలించండి.' },
  { match: (path) => path.startsWith('/lender/investments'), title: 'పోర్ట్‌ఫోలియో', subtitle: 'మీ పెట్టుబడులు, రాబడులను గమనించండి.' },
  { match: (path) => path.startsWith('/lender/repayments'), title: 'తిరిగి చెల్లింపులు', subtitle: 'మీ పెట్టుబడులపై వచ్చే చెల్లింపులను గమనించండి.' },
  { match: (path) => path.startsWith('/lender/wallet'), title: 'వాలెట్', subtitle: 'రుణదాతగా మీ అందుబాటులో ఉన్న నిల్వను నిర్వహించండి.' },
  { match: (path) => path.startsWith('/lender/kyc'), title: 'KYC ధృవీకరణ', subtitle: 'మీ గుర్తింపు ధృవీకరణను పూర్తి చేయండి.' },
  { match: (path) => path.startsWith('/lender/profile'), title: 'సెట్టింగ్‌లు', subtitle: 'మీ రుణదాత ప్రొఫైల్‌ను నిర్వహించండి.' },
  { match: (path) => path.startsWith('/lender'), title: 'రుణదాత డాష్‌బోర్డ్', subtitle: 'మీ రుణ కార్యకలాపాలను ఒకే చోట చూడండి.' },
  { match: (path) => path.startsWith('/borrower/onboarding'), title: 'KYC ధృవీకరణ', subtitle: 'మీ గుర్తింపు ధృవీకరణ వివరాలను పరిశీలించండి.' },
  { match: (path) => path.startsWith('/loans/new'), title: 'రుణ దరఖాస్తు', subtitle: 'మీ రుణగ్రహీత దరఖాస్తును పూర్తి చేయండి.' },
  { match: (path) => path.startsWith('/loans/'), title: 'తిరిగి చెల్లింపు షెడ్యూల్', subtitle: 'మీ రుణ చెల్లింపు వివరాలను పరిశీలించండి.' },
  { match: (path) => path.startsWith('/transactions'), title: 'లావాదేవీలు', subtitle: 'మీ ఖాతా లావాదేవీల చరిత్రను పరిశీలించండి.' },
  { match: (path) => path.startsWith('/borrower'), title: 'రుణగ్రహీత డాష్‌బోర్డ్', subtitle: 'మీ రుణం, ఖాతా కార్యకలాపాలను నిర్వహించండి.' },
  { match: (path) => path.startsWith('/my-loans'), title: 'నా రుణాలు', subtitle: 'మీ రుణ దరఖాస్తులను పరిశీలించండి.' },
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
      <div className="royal-role-switcher" role="group" aria-label={`${activePage?.title || 'ప్రస్తుత వర్క్‌స్పేస్'} పాత్రను మార్చండి`}>
        {allowedRoles.map((item) => {
          const label = item === 'BORROWER' ? 'రుణగ్రహీత' : 'రుణదాత'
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
        <aside className="royal-app-sidebar" aria-label="ప్రధాన నావిగేషన్">
          <Link className="royal-app-brand" to={getRoleHomePath(role, user.preferredRole)}>
            <span className="royal-app-brand-mark" aria-hidden="true" />
            <span>PeerLend</span>
          </Link>
          <nav className="royal-app-nav" aria-label="వర్క్‌స్పేస్ పేజీలు">
            {primaryLinks.map((item) => (item.unavailable || (item.label === 'మార్కెట్‌ప్లేస్' && role === 'BORROWER'))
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
              <summary>మరిన్ని వర్క్‌స్పేస్ లింకులు</summary>
              <nav aria-label="మరిన్ని వర్క్‌స్పేస్ పేజీలు">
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
