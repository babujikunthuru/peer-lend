import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import PasswordField from '../components/PasswordField.jsx'
import useAuth from '../hooks/useAuth.js'
import { getApiErrorMessage } from '../services/api.js'
import { getRoleHomePath } from '../utils/roleRoutes.js'
import '../components/RoleLoginOptions.css'

const roleOptions = [
  { role: 'BORROWER', label: 'Borrower Login', helper: 'Apply for and track a loan' },
  { role: 'LENDER', label: 'Lender Login', helper: 'Fund approved loan requests' },
  { role: 'ADMIN', label: 'Admin Login', helper: 'Manage PeerLend operations' },
]

function LoginPage() {
  const { login, user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const requestedRole = new URLSearchParams(location.search).get('role')?.toUpperCase()
  const selectedRole = roleOptions.some((option) => option.role === requestedRole) ? requestedRole : 'BORROWER'
  const [values, setValues] = useState({ identifier: '', password: '' })
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (loading) {
    return (
      <main className="auth-loading">
        <span className="loading-spinner" aria-label="Checking your account" />
        <p>Checking your account…</p>
      </main>
    )
  }

  if (user) return <Navigate to={getRoleHomePath(user.role)} replace />

  const notice = location.state?.notice
    ?? (location.state?.from ? 'Please sign in to continue.' : '')
  const selectedOption = roleOptions.find((option) => option.role === selectedRole)

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return
    setError('')
    setSubmitting(true)

    try {
      const currentUser = await login({ ...values, role: selectedRole, rememberMe })
      const needsContactVerification = !currentUser.contactVerification?.emailVerified
        || !(currentUser.contactVerification?.mobileVerified || currentUser.contactVerification?.phoneVerified)
      const destination = currentUser.passwordChangeRequired
        ? '/change-password'
        : needsContactVerification && currentUser.role?.toUpperCase() === 'BORROWER'
          ? '/borrower/onboarding'
          : needsContactVerification
            ? '/verify-contact'
        : getRoleHomePath(currentUser.role, selectedRole)
      navigate(destination, {
        replace: true,
        state: { from: { pathname: getRoleHomePath(currentUser.role, selectedRole) } },
      })
    } catch (requestError) {
      setError(getApiErrorMessage(
        requestError,
        requestError.message || 'We couldn’t sign you in. Please try again.',
      ))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="PeerLend member access"
      title={selectedOption.label}
      description={selectedRole === 'BORROWER'
        ? 'Sign in using the email address or mobile number registered to your borrower account.'
        : selectedRole === 'LENDER'
          ? 'Sign in using your registered email address or mobile number. Existing Lender IDs also work.'
          : 'Sign in using the email address or mobile number registered to your administrator account.'}
    >
      <AuthMessage type="notice">{notice}</AuthMessage>
      <AuthMessage>{error}</AuthMessage>
      <div className="role-login-tabs" role="tablist" aria-label="Choose account role">
        {roleOptions.map((option) => (
          <button
            type="button"
            role="tab"
            id={`login-tab-${option.role.toLowerCase()}`}
            aria-selected={selectedRole === option.role}
            aria-controls="role-login-panel"
            className={selectedRole === option.role ? 'is-selected' : ''}
            key={option.role}
            onClick={() => {
              setError('')
              setValues((current) => ({ ...current, password: '' }))
              navigate(`/login?role=${option.role.toLowerCase()}`, { replace: true, state: location.state })
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      <section id="role-login-panel" role="tabpanel" aria-labelledby={`login-tab-${selectedRole.toLowerCase()}`}>
        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="login-identifier">{selectedRole === 'LENDER' ? 'Email, mobile number or Lender ID' : 'Email address or mobile number'}</label>
            <input
              id="login-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              placeholder={selectedRole === 'LENDER' ? 'Email, 10-digit mobile or LND-0001' : 'Email or 10-digit mobile number'}
              value={values.identifier}
              onChange={(event) => setValues({ ...values, identifier: event.target.value })}
              required
            />
          </div>
          <PasswordField
            id="login-password"
            name="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={values.password}
            onChange={(event) => setValues({ ...values, password: event.target.value })}
          />
          <label className="remember-me">
            <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
            <span>Remember me on this device</span>
          </label>
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
            {submitting && <span className="button-spinner" aria-hidden="true" />}
            {submitting ? 'Signing in…' : 'Login'}
            {!submitting && <span aria-hidden="true">→</span>}
          </button>
        </form>
      </section>
      {selectedRole === 'BORROWER'
        ? <p className="auth-switch">New to PeerLend? <Link to="/register">Create an account</Link></p>
        : <p className="auth-role-note">{selectedRole === 'LENDER'
          ? 'Lender accounts can be created during registration or provisioned by the PeerLend admin.'
          : 'Admin accounts are provisioned securely; public signup is disabled.'}</p>}
      <p className="auth-disclaimer">
        Passwords are securely hashed. Remember me keeps your sign-in on this device; otherwise it ends with this browser session.
      </p>
    </AuthLayout>
  )
}

export default LoginPage
