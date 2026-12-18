import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Logo } from '../components/Brand.jsx'
import useAuth from '../hooks/useAuth.js'
import { isBorrowerDashboardPath } from '../utils/roleRoutes.js'
import '../pages/AuthPages.css'

function ProtectedRoute({ allowedRoles }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <main className="auth-loading">
        <Logo />
        <span className="loading-spinner" aria-label="మీ ఖాతా లోడ్ అవుతోంది" />
        <p>మీ ఖాతాను సిద్ధం చేస్తున్నాం…</p>
      </main>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  const role = user.role?.toUpperCase()
  if (user.passwordChangeRequired && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace state={{ from: location }} />
  }

  const emailVerified = Boolean(user.contactVerification?.emailVerified)
  const mobileVerified = Boolean(user.contactVerification?.mobileVerified || user.contactVerification?.phoneVerified)
  const verificationAllowedPaths = ['/verify-contact', '/borrower/onboarding']
  const canOpenBorrowerDashboard = isBorrowerDashboardPath(role, location.pathname)
  if ((!emailVerified || !mobileVerified)
    && !verificationAllowedPaths.includes(location.pathname)
    && !canOpenBorrowerDashboard) {
    const destination = role === 'BORROWER' || role === 'BOTH' ? '/borrower/onboarding' : '/verify-contact'
    return <Navigate to={destination} replace state={{ from: location }} />
  }

  if (allowedRoles && !allowedRoles.map((item) => item.toUpperCase()).includes(role)) {
    return <Navigate to="/dashboard" replace />
  }

  return <Outlet />
}

export default ProtectedRoute
