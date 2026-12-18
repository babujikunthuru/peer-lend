import { useNavigate } from 'react-router-dom'
import { Logo } from './Brand.jsx'
import AppBottomNav from './AppBottomNav.jsx'
import LenderNavigation from './LenderNavigation.jsx'
import useAuth from '../hooks/useAuth.js'

function MarketplaceLayout({ children }) {
  const { logout, user } = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/login', { replace: true, state: { notice: 'మీరు సైన్ అవుట్ అయ్యారు.' } })
  }

  return (
    <main className="marketplace-page">
      <header className="dashboard-nav lender-dashboard-nav">
        <Logo home />
        <LenderNavigation />
        <div className="lender-workflow-user">
          <strong>{user?.name}</strong>
          <button className="button dashboard-logout" type="button" onClick={handleLogout}>లాగ్ అవుట్</button>
        </div>
      </header>
      {children}
      <AppBottomNav />
    </main>
  )
}

export default MarketplaceLayout
