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
