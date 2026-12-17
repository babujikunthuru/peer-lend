function requireContactVerification(request, response, next) {
  const verification = request.user?.contactVerification
  const emailVerified = Boolean(verification?.emailVerified)
  const mobileVerified = Boolean(verification?.mobileVerified || verification?.phoneVerified)

  if (!emailVerified || !mobileVerified) {
    return response.status(403).json({
      success: false,
      code: 'CONTACT_VERIFICATION_REQUIRED',
      message: 'Verify both your email address and mobile number before continuing.',
    })
  }

  return next()
}

export default requireContactVerification
