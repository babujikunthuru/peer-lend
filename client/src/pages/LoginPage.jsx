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
  { role: 'BORROWER', label: 'రుణగ్రహీత లాగిన్', helper: 'రుణం కోసం దరఖాస్తు చేసి, దాని స్థితిని తెలుసుకోండి' },
  { role: 'LENDER', label: 'రుణదాత లాగిన్', helper: 'ఆమోదించిన రుణ అభ్యర్థనలకు నిధులు అందించండి' },
  { role: 'ADMIN', label: 'నిర్వాహక లాగిన్', helper: 'PeerLend కార్యకలాపాలను నిర్వహించండి' },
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
        <span className="loading-spinner" aria-label="మీ ఖాతాను తనిఖీ చేస్తోంది" />
        <p>మీ ఖాతాను తనిఖీ చేస్తోంది…</p>
      </main>
    )
  }

  if (user) return <Navigate to={getRoleHomePath(user.role)} replace />

  const notice = location.state?.notice
    ?? (location.state?.from ? 'కొనసాగించడానికి దయచేసి లాగిన్ అవ్వండి.' : '')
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
      setFeedback('ఈ నంబర్ క్రియాశీల రుణగ్రహీత ఖాతాకు చెందినదైతే, ఒకసారి ఉపయోగించే కోడ్ పంపబడింది.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'OTP పంపలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.'))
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
      setError(getApiErrorMessage(requestError, 'ఆ OTPని ధృవీకరించలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.'))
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
        'లాగిన్ చేయలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.',
      ))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="PeerLend సభ్యుల ప్రవేశం"
      title={selectedOption.label}
      description={selectedRole === 'BORROWER'
        ? 'మీ రుణగ్రహీత ఖాతాకు నమోదు చేసిన మొబైల్ నంబర్‌ను నమోదు చేయండి. లాగిన్ కోసం ఒకసారి ఉపయోగించే కోడ్‌ను పంపిస్తాం.'
        : selectedRole === 'LENDER'
          ? 'నమోదు చేసిన ఇమెయిల్ చిరునామా లేదా మొబైల్ నంబర్‌తో లాగిన్ అవ్వండి. ఇప్పటికే ఉన్న Lender ID కూడా పనిచేస్తుంది.'
          : 'మీ నిర్వాహక ఖాతాకు నమోదు చేసిన ఇమెయిల్ చిరునామా లేదా మొబైల్ నంబర్‌తో లాగిన్ అవ్వండి.'}
    >
      <AuthMessage type="notice">{feedback || notice}</AuthMessage>
      {demoOtpMode && demoOtpCode && <AuthMessage type="notice">డెమో మోడ్ — పరీక్ష కోసం మాత్రమే. లాగిన్ OTP: <strong>{demoOtpCode}</strong></AuthMessage>}
      <AuthMessage>{error}</AuthMessage>
      <div className="role-login-tabs" role="tablist" aria-label="ఖాతా రకాన్ని ఎంచుకోండి">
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
                <label htmlFor="login-phone">నమోదు చేసిన మొబైల్ నంబర్</label>
                <input
                  id="login-phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={10}
                  placeholder="మీ 10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))}
                  required
                />
              </div>
              {otpRequested && (
                <div className="auth-field">
                  <label htmlFor="login-otp">ఒకసారి ఉపయోగించే పాస్‌వర్డ్ (OTP)</label>
                  <input
                    id="login-otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="6 అంకెల OTP నమోదు చేయండి"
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
                <label htmlFor="login-identifier">{selectedRole === 'LENDER' ? 'ఇమెయిల్, మొబైల్ నంబర్ లేదా Lender ID' : 'ఇమెయిల్ చిరునామా లేదా మొబైల్ నంబర్'}</label>
                <input
                  id="login-identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  placeholder={selectedRole === 'LENDER' ? 'ఇమెయిల్, 10 అంకెల మొబైల్ లేదా LND-0001' : 'ఇమెయిల్ లేదా 10 అంకెల మొబైల్ నంబర్'}
                  value={values.identifier}
                  onChange={(event) => setValues({ ...values, identifier: event.target.value })}
                  required
                />
              </div>
              <PasswordField
                id="login-password"
                name="password"
                label="పాస్‌వర్డ్"
                autoComplete="current-password"
                placeholder="మీ పాస్‌వర్డ్ నమోదు చేయండి"
                value={values.password}
                onChange={(event) => setValues({ ...values, password: event.target.value })}
              />
            </>
          )}
          <label className="remember-me">
            <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
            <span>ఈ పరికరంలో నన్ను గుర్తుంచుకోండి</span>
          </label>
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
            {submitting && <span className="button-spinner" aria-hidden="true" />}
            {submitting
              ? selectedRole === 'BORROWER' && !otpRequested ? 'OTP పంపుతోంది…' : 'లాగిన్ అవుతోంది…'
              : selectedRole === 'BORROWER' && !otpRequested ? 'OTP పంపండి' : selectedRole === 'BORROWER' ? 'ధృవీకరించి లాగిన్ అవ్వండి' : 'లాగిన్'}
            {!submitting && <span aria-hidden="true">→</span>}
          </button>
          {selectedRole === 'BORROWER' && otpRequested && (
            <div className="auth-otp-actions">
              <button className="button button-outline" type="button" onClick={requestOtp} disabled={submitting || otpCooldown > 0}>
                {otpCooldown > 0 ? `${otpCooldown} సెకన్లలో OTP మళ్లీ పంపండి` : 'OTP మళ్లీ పంపండి'}
              </button>
              <button className="button button-outline" type="button" onClick={() => {
                setOtpRequested(false)
                setOtpCode('')
                setFeedback('')
                setDemoOtpCode('')
                setDemoOtpMode(false)
              }} disabled={submitting}>
                నంబర్ మార్చండి
              </button>
            </div>
          )}
        </form>
      </section>
      {selectedRole === 'BORROWER'
        ? <p className="auth-switch">PeerLend‌కు కొత్తగా వచ్చారా? <Link to="/register">ఖాతా సృష్టించండి</Link></p>
        : <p className="auth-role-note">{selectedRole === 'LENDER'
          ? 'నమోదు సమయంలో రుణదాత ఖాతాలను సృష్టించవచ్చు లేదా PeerLend నిర్వాహకుడు అందించవచ్చు.'
          : 'నిర్వాహక ఖాతాలు సురక్షితంగా అందించబడతాయి; అందరికీ అందుబాటులో ఉన్న సైన్-అప్ నిలిపివేయబడింది.'}</p>}
      <p className="auth-disclaimer">
        {selectedRole === 'BORROWER'
          ? 'రుణగ్రహీత లాగిన్‌కు మీ నమోదిత మొబైల్ నంబర్‌కు పంపిన ఒకసారి ఉపయోగించే కోడ్‌ను ఉపయోగించండి.'
          : 'పాస్‌వర్డ్‌లు సురక్షితంగా హ్యాష్ చేయబడతాయి. “నన్ను గుర్తుంచుకోండి” ఎంచుకుంటే ఈ పరికరంలో లాగిన్ కొనసాగుతుంది; లేకపోతే బ్రౌజర్ సెషన్ ముగిసినప్పుడు లాగ్ అవుట్ అవుతారు.'}
      </p>
    </AuthLayout>
  )
}

export default LoginPage
