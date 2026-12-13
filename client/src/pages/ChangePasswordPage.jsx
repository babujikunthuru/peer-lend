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
      setError('New passwords do not match.')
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
      setError(getApiErrorMessage(requestError, 'Could not change your password. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Secure your account"
      title="Choose a new password."
      description={`Set a private password for ${user?.email}.`}
    >
      <AuthMessage>{error}</AuthMessage>
      <form className="auth-form" onSubmit={submit}>
        {!user?.passwordChangeRequired && (
          <PasswordField
            id="current-password"
            name="currentPassword"
            label="Current password"
            autoComplete="current-password"
            value={values.currentPassword}
            onChange={(event) => setValues({ ...values, currentPassword: event.target.value })}
          />
        )}
        <PasswordField
          id="new-password"
          name="newPassword"
          label="New password"
          autoComplete="new-password"
          minLength={8}
          value={values.newPassword}
          onChange={(event) => setValues({ ...values, newPassword: event.target.value })}
        />
        <PasswordField
          id="confirm-new-password"
          name="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          minLength={8}
          value={values.confirmPassword}
          onChange={(event) => setValues({ ...values, confirmPassword: event.target.value })}
        />
        <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
          {submitting ? 'Updating password…' : 'Update password'}
        </button>
      </form>
    </AuthLayout>
  )
}

export default ChangePasswordPage
