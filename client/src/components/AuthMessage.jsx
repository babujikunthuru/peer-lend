function AuthMessage({ children, type = 'error' }) {
  if (!children) return null

  return (
    <div className={`auth-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <span className="auth-message-icon" aria-hidden="true">{type === 'error' ? '!' : type === 'notice' ? 'i' : '✓'}</span>
      {children}
    </div>
  )
}

export default AuthMessage
