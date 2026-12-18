import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import PasswordField from '../components/PasswordField.jsx'
import useAuth from '../hooks/useAuth.js'
import { authApi, getApiErrorMessage } from '../services/api.js'
import { getPostLoginPath, getRoleHomePath } from '../utils/roleRoutes.js'
import '../components/RoleLoginOptions.css'

const roleOptions = [
  { role: 'BORROWER', label: 'Borrower Login', helper: 'Apply for and track a loan' },
  { role: 'LENDER', label: 'Lender Login', helper: 'Fund approved loan requests' },
  { role: 'ADMIN', label: 'Admin Login', helper: 'Manage PeerLend operations' },
]

function LoginPage() {
  const { login, loginWithOtp, user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const requestedRole = new URLSearchParams(location.search).get('role')?.toUpperCase()
  const selectedRole = roleOptions.some((option) => option.role === requestedRole) ? requestedRole : 'BORROWER'
  const [values, setValues] = useState({ identifier: '', password: '' })
  const [phone, setPhone] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpRequested, setOtpRequested] = useState(false)
  const [otpCooldown, setOtpCooldown] = useState(0)
  const [demoOtpCode, setDemoOtpCode] = useState('')
  const [demoOtpMode, setDemoOtpMode] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!otpCooldown) return undefined
    const timer = window.setTimeout(() => setOtpCooldown((current) => Math.max(0, current - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [otpCooldown])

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

  function navigateAfterLogin(currentUser) {
    const destination = getPostLoginPath(currentUser, selectedRole)
    navigate(destination, {
      replace: true,
      state: { from: { pathname: getRoleHomePath(currentUser.role, selectedRole) } },
    })
  }

  async function requestOtp(event) {
    event?.preventDefault()
    if (submitting) return
    setError('')
    setFeedback('')
    setSubmitting(true)

    try {
      const { data } = await authApi.sendBorrowerLoginOtp(phone)
      setOtpRequested(true)
      setOtpCooldown(data.data?.cooldownSeconds ?? 60)
      setDemoOtpCode(data.data?.demoCode || '')
      setDemoOtpMode(Boolean(data.data?.demoMode))
      setFeedback(data.message || 'If this number belongs to an active borrower account, a one-time code has been sent.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'We couldn’t send an OTP. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function verifyOtp(event) {
    event.preventDefault()
    if (submitting) return
    setError('')
    setFeedback('')
    setSubmitting(true)

    try {
      const currentUser = await loginWithOtp({ phone, code: otpCode, rememberMe })
      navigateAfterLogin(currentUser)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'We couldn’t verify that OTP. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSubmit(event) {
    if (selectedRole === 'BORROWER') {
      if (otpRequested) return verifyOtp(event)
      return requestOtp(event)
    }
    event.preventDefault()
    if (submitting) return
    setError('')
    setSubmitting(true)

    try {
      const currentUser = await login({ ...values, role: selectedRole, rememberMe })
      navigateAfterLogin(currentUser)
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
        ? 'Enter the mobile number registered to your borrower account. We’ll send you a one-time login code.'
        : selectedRole === 'LENDER'
          ? 'Sign in using your registered email address or mobile number. Existing Lender IDs also work.'
          : 'Sign in using the email address or mobile number registered to your administrator account.'}
    >
      <AuthMessage type="notice">{feedback || notice}</AuthMessage>
      {demoOtpMode && demoOtpCode && <AuthMessage type="notice">DEMO MODE — TESTING ONLY. Login OTP: <strong>{demoOtpCode}</strong></AuthMessage>}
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
              setFeedback('')
              setPhone('')
              setOtpCode('')
              setOtpRequested(false)
              setOtpCooldown(0)
              setDemoOtpCode('')
              setDemoOtpMode(false)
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
          {selectedRole === 'BORROWER' ? (
            <>
              <div className="auth-field">
                <label htmlFor="login-phone">Registered mobile number</label>
                <input
                  id="login-phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={10}
                  placeholder="Enter your 10-digit mobile number"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))}
                  required
                />
              </div>
              {otpRequested && (
                <div className="auth-field">
                  <label htmlFor="login-otp">One-time password (OTP)</label>
                  <input
                    id="login-otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="Enter the 6-digit OTP"
                    value={otpCode}
                    onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                  />
                </div>
              )}
            </>
          ) : (
            <>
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
            </>
          )}
          <label className="remember-me">
            <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
            <span>Remember me on this device</span>
          </label>
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
            {submitting && <span className="button-spinner" aria-hidden="true" />}
            {submitting
              ? selectedRole === 'BORROWER' && !otpRequested ? 'Sending OTP…' : 'Signing in…'
              : selectedRole === 'BORROWER' && !otpRequested ? 'Send OTP' : selectedRole === 'BORROWER' ? 'Verify & Login' : 'Login'}
            {!submitting && <span aria-hidden="true">→</span>}
          </button>
          {selectedRole === 'BORROWER' && otpRequested && (
            <div className="auth-otp-actions">
              <button className="button button-outline" type="button" onClick={requestOtp} disabled={submitting || otpCooldown > 0}>
                {otpCooldown > 0 ? `Resend OTP in ${otpCooldown}s` : 'Resend OTP'}
              </button>
              <button className="button button-outline" type="button" onClick={() => {
                setOtpRequested(false)
                setOtpCode('')
                setFeedback('')
                setDemoOtpCode('')
                setDemoOtpMode(false)
              }} disabled={submitting}>
                Change number
              </button>
            </div>
          )}
        </form>
      </section>
      {selectedRole === 'BORROWER'
        ? <p className="auth-switch">New to PeerLend? <Link to="/register">Create an account</Link></p>
        : <p className="auth-role-note">{selectedRole === 'LENDER'
          ? 'Lender accounts can be created during registration or provisioned by the PeerLend admin.'
          : 'Admin accounts are provisioned securely; public signup is disabled.'}</p>}
      <p className="auth-disclaimer">
        {selectedRole === 'BORROWER'
          ? 'Borrower sign-in uses a one-time code sent to your registered mobile number.'
          : 'Passwords are securely hashed. Remember me keeps your sign-in on this device; otherwise it ends with this browser session.'}
      </p>
    </AuthLayout>
  )
}

export default LoginPage
