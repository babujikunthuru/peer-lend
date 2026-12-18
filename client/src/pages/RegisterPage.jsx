import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import PasswordField from '../components/PasswordField.jsx'
import useAuth from '../hooks/useAuth.js'
import { getApiErrorMessage } from '../services/api.js'
import translateApiMessage from '../utils/translateApiMessage.js'

const initialValues = {
  name: '',
  email: '',
  phone: '',
  accountType: 'BORROWER',
  password: '',
  confirmPassword: '',
}

function RegisterPage() {
  const { register, user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [values, setValues] = useState(initialValues)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  if (loading) {
    return (
      <main className="auth-loading">
        <span className="loading-spinner" aria-label="మీ ఖాతాను తనిఖీ చేస్తోంది" />
        <p>మీ ఖాతాను తనిఖీ చేస్తోంది…</p>
      </main>
    )
  }

  if (user) return <Navigate to="/dashboard" replace />

  function updateField(event) {
    const { name, value } = event.target
    const nextValue = name === 'phone' ? value.replace(/\D/g, '').slice(0, 10) : value
    setValues((current) => ({ ...current, [name]: nextValue }))
    setFieldErrors((current) => {
      const next = { ...current }
      delete next[name]
      if (name === 'password') delete next.confirmPassword
      return next
    })
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setFieldErrors({})

    if (values.password.length < 8) {
      setFieldErrors({ password: 'పాస్‌వర్డ్ కనీసం 8 అక్షరాలు ఉండాలి.' })
      return
    }

    if (values.password !== values.confirmPassword) {
      setFieldErrors({ confirmPassword: 'పాస్‌వర్డ్‌లు సరిపోలడం లేదు.' })
      return
    }

    setSubmitting(true)

    try {
      const { accountType } = values
      await register(values)
      navigate(`/login?role=${accountType.toLowerCase()}`, {
        replace: true,
        state: {
          notice: 'నమోదు విజయవంతమైంది. కొనసాగించడానికి మీ కొత్త ఖాతాతో లాగిన్ అవ్వండి.',
          from: location.state?.from,
        },
      })
    } catch (requestError) {
      const responseErrors = requestError.response?.data?.errors
      if (responseErrors && typeof responseErrors === 'object') {
        setFieldErrors(Object.fromEntries(
          Object.entries(responseErrors).map(([field, message]) => [field, translateApiMessage(message)]),
        ))
      }
      setError(getApiErrorMessage(
        requestError,
        'మీ ఖాతాను సృష్టించలేకపోయాం. మీ వివరాలను తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.',
      ))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="మంచి ఆరంభానికి సరైన చోటు"
      title="మీ గురించి తెలుసుకుందాం."
      description="మీ ఇమెయిల్ చిరునామా, మొబైల్ నంబర్‌తో PeerLend ఖాతాను సృష్టించండి."
    >
      <AuthMessage>{error}</AuthMessage>
      <form className="auth-form register-form" onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="register-account-type">ఖాతా రకం</label>
          <select
            id="register-account-type"
            name="accountType"
            value={values.accountType}
            onChange={updateField}
            aria-invalid={Boolean(fieldErrors.accountType)}
            aria-describedby={fieldErrors.accountType ? 'register-account-type-error' : undefined}
            required
          >
            <option value="BORROWER">రుణగ్రహీత</option>
            <option value="LENDER">రుణదాత</option>
          </select>
          {fieldErrors.accountType && <span className="field-error" id="register-account-type-error">{fieldErrors.accountType}</span>}
        </div>
        <div className="auth-field">
          <label htmlFor="register-name">పూర్తి పేరు</label>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="మీ పేరు"
            maxLength={100}
            value={values.name}
            onChange={updateField}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? 'register-name-error' : undefined}
            required
          />
          {fieldErrors.name && <span className="field-error" id="register-name-error">{fieldErrors.name}</span>}
        </div>
        <div className="auth-field">
          <label htmlFor="register-email">ఇమెయిల్ చిరునామా</label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            value={values.email}
            onChange={updateField}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
            required
          />
          {fieldErrors.email && <span className="field-error" id="register-email-error">{fieldErrors.email}</span>}
        </div>
        <div className="auth-field">
          <label htmlFor="register-phone">ఫోన్ నంబర్</label>
          <input
            id="register-phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="10 అంకెల ఫోన్ నంబర్"
            pattern="[0-9]{10}"
            value={values.phone}
            onChange={updateField}
            aria-invalid={Boolean(fieldErrors.phone)}
            aria-describedby={fieldErrors.phone ? 'register-phone-error' : undefined}
            required
          />
          {fieldErrors.phone && <span className="field-error" id="register-phone-error">{fieldErrors.phone}</span>}
        </div>
        <PasswordField
          id="register-password"
          name="password"
          label="పాస్‌వర్డ్"
          autoComplete="new-password"
          placeholder="కనీసం 8 అక్షరాలు"
          minLength={8}
          value={values.password}
          onChange={updateField}
          error={fieldErrors.password}
        />
        <PasswordField
          id="register-confirm-password"
          name="confirmPassword"
          label="పాస్‌వర్డ్‌ను నిర్ధారించండి"
          autoComplete="new-password"
          placeholder="మీ పాస్‌వర్డ్‌ను మళ్లీ నమోదు చేయండి"
          value={values.confirmPassword}
          onChange={updateField}
          error={fieldErrors.confirmPassword}
        />
        <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
          {submitting && <span className="button-spinner" aria-hidden="true" />}
          {submitting ? 'ఖాతా సృష్టిస్తోంది…' : 'ఖాతా సృష్టించండి'}
          {!submitting && <span aria-hidden="true">→</span>}
        </button>
      </form>
      <p className="auth-switch">
        ఇప్పటికే ఖాతా ఉందా? <Link to="/login" state={{ from: location.state?.from }}>లాగిన్</Link>
      </p>
      <p className="auth-disclaimer">లాగిన్ అయిన తర్వాత మీ ఇమెయిల్, మొబైల్ నంబర్‌ను ధృవీకరించండి. ఈ ప్రివ్యూలో రుణ నిధుల విడుదల, తిరిగి చెల్లింపులు అనుకరణ మాత్రమే.</p>
    </AuthLayout>
  )
}

export default RegisterPage
