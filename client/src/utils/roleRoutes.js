export function getRoleHomePath(role, preferredRole) {
  switch (role?.toUpperCase()) {
    case 'ADMIN': return '/admin'
    case 'LENDER': return '/lender'
    case 'BORROWER': return '/borrower'
    case 'BOTH':
      return preferredRole?.toUpperCase() === 'LENDER' ? '/lender' : '/borrower'
    default: return '/login'
  }
}

export function isBorrowerDashboardPath(role, pathname) {
  return ['BORROWER', 'BOTH'].includes(role?.toUpperCase())
    && ['/dashboard', '/borrower', '/borrower/dashboard'].includes(pathname)
}

export function getPostLoginPath(user, preferredRole) {
  if (user.passwordChangeRequired) return '/change-password'

  const role = user.role?.toUpperCase()
  const verification = user.contactVerification || {}
  const contactVerified = Boolean(verification.emailVerified)
    && Boolean(verification.mobileVerified || verification.phoneVerified)
  const borrowerWorkspace = role === 'BORROWER'
    || (role === 'BOTH' && preferredRole?.toUpperCase() === 'BORROWER')

  if (!contactVerified && !borrowerWorkspace) return '/verify-contact'
  return getRoleHomePath(user.role, preferredRole)
}
