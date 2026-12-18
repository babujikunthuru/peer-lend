import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import AuthMessage from '../components/AuthMessage.jsx'
import PasswordField from '../components/PasswordField.jsx'
import useAuth from '../hooks/useAuth.js'
import { getApiErrorMessage } from '../services/api.js'

function ChangePasswordPage() {
  const { user, changePassword } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (values.newPassword !== values.confirmPassword) {
      setError('కొత్త పాస్‌వర్డ్‌లు సరిపోలడం లేదు.')
      return
    }
    setSubmitting(true)
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'మీ పాస్‌వర్డ్‌ను మార్చలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="మీ ఖాతాను సురక్షితం చేసుకోండి"
      title="కొత్త పాస్‌వర్డ్‌ను ఎంచుకోండి."
      description={`${user?.email} కోసం ప్రైవేట్ పాస్‌వర్డ్‌ను సెట్ చేయండి.`}
    >
      <AuthMessage>{error}</AuthMessage>
      <form className="auth-form" onSubmit={submit}>
        {!user?.passwordChangeRequired && (
          <PasswordField
            id="current-password"
            name="currentPassword"
            label="ప్రస్తుత పాస్‌వర్డ్"
            autoComplete="current-password"
            value={values.currentPassword}
            onChange={(event) => setValues({ ...values, currentPassword: event.target.value })}
          />
        )}
        <PasswordField
          id="new-password"
          name="newPassword"
          label="కొత్త పాస్‌వర్డ్"
          autoComplete="new-password"
          minLength={8}
          value={values.newPassword}
          onChange={(event) => setValues({ ...values, newPassword: event.target.value })}
        />
        <PasswordField
          id="confirm-new-password"
          name="confirmPassword"
          label="కొత్త పాస్‌వర్డ్‌ను నిర్ధారించండి"
          autoComplete="new-password"
          minLength={8}
          value={values.confirmPassword}
          onChange={(event) => setValues({ ...values, confirmPassword: event.target.value })}
        />
        <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
          {submitting ? 'పాస్‌వర్డ్‌ను నవీకరిస్తోంది…' : 'పాస్‌వర్డ్‌ను నవీకరించండి'}
        </button>
      </form>
    </AuthLayout>
  )
}

export default ChangePasswordPage
