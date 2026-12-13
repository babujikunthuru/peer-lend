function authorize(...allowedRoles) {
  const allowed = new Set(allowedRoles.map((role) => role.toUpperCase()))

  return function authorizeRole(request, response, next) {
    const role = request.user?.role?.toUpperCase()
    if (!role || !allowed.has(role)) {
      return response.status(403).json({
        success: false,
        message: 'You do not have permission to perform this action.',
      })
    }

    return next()
  }
}

export default authorize
