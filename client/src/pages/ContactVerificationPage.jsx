import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import useAuth from '../hooks/useAuth.js'
import { authApi, getApiErrorMessage } from '../services/api.js'
import { getRoleHomePath } from '../utils/roleRoutes.js'

const channels = [
  { key: 'email', label: 'ఇమెయిల్ చిరునామా' },
  { key: 'phone', label: 'మొబైల్ నంబర్' },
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
      setNotice(`${channel === 'email' ? 'ఇమెయిల్ చిరునామాకు' : 'మొబైల్ నంబర్‌కు'} ధృవీకరణ కోడ్ పంపించాం.`)
    } catch (requestError) {
      const message = getApiErrorMessage(requestError, 'ధృవీకరణ కోడ్‌ను పంపలేకపోయాం.')
      const cooldown = message.match(/Wait (\d+) seconds/)
      if (cooldown) {
        setSent((current) => ({ ...current, [channel]: true }))
        setCooldowns((current) => ({ ...current, [channel]: Number(cooldown[1]) }))
      }
      setError(cooldown
        ? `ఈ కోడ్‌ను మళ్లీ పంపడానికి ${cooldown[1]} సెకన్లు వేచి ఉండండి.`
        : message)
    } finally {
      setBusy((current) => ({ ...current, [channel]: false }))
    }
  }

  async function verifyCode(channel) {
    setError('')
    setNotice('')
    setBusy((current) => ({ ...current, [channel]: true }))
    try {
      await authApi.verifyContactOtp(channel, codes[channel])
      const nextVerified = { ...verified, [channel]: true }
      setVerified(nextVerified)
      setNotice(`${channel === 'email' ? 'ఇమెయిల్ చిరునామా' : 'మొబైల్ నంబర్'} ధృవీకరించబడింది.`)
      if (nextVerified.email && nextVerified.phone) {
        const currentUser = await refreshUser()
        const destination = currentUser.role?.toUpperCase() === 'BORROWER'
          ? '/borrower/onboarding'
          : getRoleHomePath(currentUser.role)
        navigate(destination, { replace: true })
      }
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'ధృవీకరణ కోడ్‌ను తనిఖీ చేయలేకపోయాం.'))
    } finally {
      setBusy((current) => ({ ...current, [channel]: false }))
    }
  }

  return (
    <AuthLayout
      eyebrow="ఖాతా ధృవీకరణ"
      title="మీ సంప్రదింపు వివరాలను ధృవీకరించండి."
      description="మీ PeerLend ఖాతాకు నమోదు చేసిన ఇమెయిల్ చిరునామా, మొబైల్ నంబర్‌ను నిర్ధారించడానికి ఒకసారి ఉపయోగించే కోడ్‌ను ఉపయోగించండి."
    >
      {demoMode && demoCode && <AuthMessage type="notice">డెమో మోడ్: ఇమెయిల్, మొబైల్ ధృవీకరణకు OTP {demoCode} ఉపయోగించండి.</AuthMessage>}
      <AuthMessage type="notice">{notice}</AuthMessage>
      <AuthMessage>{error}</AuthMessage>
      <div className="auth-form">
        {channels.map(({ key, label }) => {
          const destination = key === 'email' ? user.email : user.phone
          return (
            <section className="auth-field" key={key} aria-label={`${label} ధృవీకరణ`}>
              <strong>{label}</strong>
              <span>{destination}</span>
              {verified[key] ? (
                <AuthMessage type="success">{label} ధృవీకరించబడింది.</AuthMessage>
              ) : (
                <>
                  {sent[key] && (
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      aria-label={`${label} ధృవీకరణ కోడ్`}
                      placeholder="6 అంకెల కోడ్ నమోదు చేయండి"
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
                        {busy[key] ? 'ధృవీకరిస్తోంది…' : 'ధృవీకరించండి'}
                      </button>
                    )}
                    <button
                      className="button button-primary"
                      type="button"
                      disabled={busy[key] || cooldowns[key] > 0}
                      onClick={() => sendCode(key)}
                    >
                      {busy[key]
                        ? 'పంపుతోంది…'
                        : cooldowns[key] > 0
                          ? `${cooldowns[key]} సెకన్లలో మళ్లీ పంపండి`
                          : sent[key] ? 'కోడ్ మళ్లీ పంపండి' : 'కోడ్ పంపండి'}
                    </button>
                  </div>
                </>
              )}
            </section>
          )
        })}
      </div>
      <p className="auth-switch"><Link to={getRoleHomePath(user.role)}>మీ డ్యాష్‌బోర్డ్‌కు తిరిగి వెళ్లండి</Link></p>
    </AuthLayout>
  )
}

export default ContactVerificationPage
