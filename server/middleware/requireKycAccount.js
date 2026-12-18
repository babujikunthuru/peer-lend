function requireKycAccount(request, response, next) {
  if (!['BORROWER', 'LENDER', 'BOTH'].includes(request.user.role.toUpperCase())) {
    return response.status(403).json({
      success: false,
      message: 'A borrower or lender account is required for identity verification.',
    })
  }

  return next()
}

export default requireKycAccount
