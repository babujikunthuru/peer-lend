import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import useAuth from '../hooks/useAuth.js'
import { authApi, getApiErrorMessage } from '../services/api.js'
import { getRoleHomePath } from '../utils/roleRoutes.js'

const channels = [
  { key: 'email', label: 'Email address' },
  { key: 'phone', label: 'Mobile number' },
]

function ContactVerificationPage() {
  const { user, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [verified, setVerified] = useState({
    email: Boolean(user.contactVerification?.emailVerified),
    phone: Boolean(user.contactVerification?.mobileVerified || user.contactVerification?.phoneVerified),
  })
  const [codes, setCodes] = useState({ email: '', phone: '' })
  const [sent, setSent] = useState({ email: false, phone: false })
  const [busy, setBusy] = useState({ email: false, phone: false })
  const [cooldowns, setCooldowns] = useState({ email: 0, phone: 0 })
  const [demoMode, setDemoMode] = useState(false)
  const [demoCode, setDemoCode] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!cooldowns.email && !cooldowns.phone) return undefined
    const timer = window.setInterval(() => {
      setCooldowns((current) => ({
        email: Math.max(0, current.email - 1),
        phone: Math.max(0, current.phone - 1),
      }))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldowns.email, cooldowns.phone])

  async function sendCode(channel) {
    setError('')
    setNotice('')
    setBusy((current) => ({ ...current, [channel]: true }))
    try {
      const { data } = await authApi.sendContactOtp(channel)
      setSent((current) => ({ ...current, [channel]: true }))
      setDemoMode(Boolean(data.demoMode))
      setDemoCode(data.demoCode || '')
      setCooldowns((current) => ({ ...current, [channel]: data.demoMode ? 0 : 60 }))
      setNotice(data.message)
    } catch (requestError) {
      const message = getApiErrorMessage(requestError, 'Could not send the verification code.')
      const cooldown = message.match(/Wait (\d+) seconds/)
      if (cooldown) {
        setSent((current) => ({ ...current, [channel]: true }))
        setCooldowns((current) => ({ ...current, [channel]: Number(cooldown[1]) }))
      }
      setError(message)
    } finally {
      setBusy((current) => ({ ...current, [channel]: false }))
    }
  }

  async function verifyCode(channel) {
    setError('')
    setNotice('')
    setBusy((current) => ({ ...current, [channel]: true }))
    try {
      const { data } = await authApi.verifyContactOtp(channel, codes[channel])
      const nextVerified = { ...verified, [channel]: true }
      setVerified(nextVerified)
      setNotice(data.message)
      if (nextVerified.email && nextVerified.phone) {
        const currentUser = await refreshUser()
        const destination = currentUser.role?.toUpperCase() === 'BORROWER'
          ? '/borrower/onboarding'
          : getRoleHomePath(currentUser.role)
        navigate(destination, { replace: true })
      }
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'The verification code could not be checked.'))
    } finally {
      setBusy((current) => ({ ...current, [channel]: false }))
    }
  }

  return (
    <AuthLayout
      eyebrow="Account verification"
      title="Verify your contact details."
      description="Use a one-time code to confirm the email address and mobile number registered to your PeerLend account."
    >
      {demoMode && demoCode && <AuthMessage type="notice">DEMO MODE: Use OTP {demoCode} for email and mobile verification.</AuthMessage>}
      <AuthMessage type="notice">{notice}</AuthMessage>
      <AuthMessage>{error}</AuthMessage>
      <div className="auth-form">
        {channels.map(({ key, label }) => {
          const destination = key === 'email' ? user.email : user.phone
          return (
            <section className="auth-field" key={key} aria-label={`${label} verification`}>
              <strong>{label}</strong>
              <span>{destination}</span>
              {verified[key] ? (
                <AuthMessage type="success">{label} verified.</AuthMessage>
              ) : (
                <>
                  {sent[key] && (
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      aria-label={`${label} verification code`}
                      placeholder="Enter 6-digit code"
                      value={codes[key]}
                      onChange={(event) => setCodes((current) => ({
                        ...current,
                        [key]: event.target.value.replace(/\D/g, '').slice(0, 6),
                      }))}
                    />
                  )}
                  <div className="auth-verification-actions">
                    {sent[key] && (
                      <button
                        className="button button-outline"
                        type="button"
                        disabled={busy[key] || codes[key].length !== 6}
                        onClick={() => verifyCode(key)}
                      >
                        {busy[key] ? 'Verifying…' : 'Verify'}
                      </button>
                    )}
                    <button
                      className="button button-primary"
                      type="button"
                      disabled={busy[key] || cooldowns[key] > 0}
                      onClick={() => sendCode(key)}
                    >
                      {busy[key]
                        ? 'Sending…'
                        : cooldowns[key] > 0
                          ? `Resend in ${cooldowns[key]}s`
                          : sent[key] ? 'Resend code' : 'Send code'}
                    </button>
                  </div>
                </>
              )}
            </section>
          )
        })}
      </div>
      <p className="auth-switch"><Link to={getRoleHomePath(user.role)}>Return to your dashboard</Link></p>
    </AuthLayout>
  )
}

export default ContactVerificationPage
