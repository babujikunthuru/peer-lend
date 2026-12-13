function requireLender(request, response, next) {
  const role = request.user.role.toUpperCase()
  if (!['LENDER', 'BOTH'].includes(role) || !request.user.lenderId) {
    return response.status(403).json({
      success: false,
      message: 'A lender account is required to browse the loan marketplace.',
    })
  }

  return next()
}

export default requireLender
