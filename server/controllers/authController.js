import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import Counter from '../models/Counter.js'
import User from '../models/User.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phonePattern = /^\d{10}$/
const MAX_FAILED_ATTEMPTS = 5
const LOCK_DURATION_MS = 15 * 60 * 1000

function issueTokens(user) {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured.')
  const sub = user._id.toString()
  return {
    token: jwt.sign({ sub, typ: 'access' }, secret, { expiresIn: '15m' }),
    refreshToken: jwt.sign({ sub, typ: 'refresh' }, secret, { expiresIn: '7d' }),
  }
}

function sendAuthResponse(response, user, message, statusCode) {
  const { token, refreshToken } = issueTokens(user)
  return response.status(statusCode).json({
    success: true,
    message,
    data: { user: user.toJSON(), token, refreshToken },
  })
}

async function allocateLenderId() {
  let lenderId
  do {
    const counter = await Counter.findOneAndUpdate(
      { _id: 'lenderId' },
      { $inc: { sequence: 1 } },
      { upsert: true, returnDocument: 'after' },
    )
    lenderId = `LND-${String(counter.sequence).padStart(4, '0')}`
  } while (await User.exists({ lenderId }))
  return lenderId
}

export async function register(request, response, next) {
  const body = request.body ?? {}
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : ''
  const accountType = typeof body.accountType === 'string' ? body.accountType.trim().toUpperCase() : ''
  const errors = {}
  if (!name || name.length > 100) errors.name = 'Enter a name of at most 100 characters.'
  if (!emailPattern.test(email) || email.length > 254) errors.email = 'Enter a valid email address.'
  if (!phonePattern.test(phone)) errors.phone = 'Enter a phone number with exactly 10 digits.'
  if (!['BORROWER', 'LENDER'].includes(accountType)) errors.accountType = 'Choose Borrower or Lender.'
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    errors.password = 'Password must be 8-72 UTF-8 bytes long.'
  }
  if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.'

  if (Object.keys(errors).length) {
    return response.status(400).json({ success: false, message: 'Please correct the registration details.', errors })
  }

  try {
    if (await User.exists({ $or: [{ email }, { phone }] })) {
      return response.status(409).json({
        success: false,
        message: 'An account with this email or mobile number already exists.',
      })
    }

    const user = await User.create({
      name,
      email,
      phone,
      password,
      role: accountType,
      ...(accountType === 'LENDER' ? { lenderId: await allocateLenderId() } : {}),
      contactVerification: { emailVerified: false, phoneVerified: false, mobileVerified: false },
    })
    return response.status(201).json({
      success: true,
      message: `${accountType === 'LENDER' ? 'Lender' : 'Borrower'} registration successful. Sign in to continue.`,
      data: { user: user.toJSON() },
    })
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) {
      return response.status(409).json({ success: false, message: 'An account with this email already exists.' })
    }
    if (error.code === 11000 && error.keyPattern?.phone) {
      return response.status(409).json({ success: false, message: 'An account with this mobile number already exists.' })
    }
    return next(error)
  }
}

export async function login(request, response, next) {
  const requestedRole = typeof request.body?.role === 'string'
    ? request.body.role.trim().toUpperCase()
    : ''
  const identifier = typeof request.body?.identifier === 'string'
    ? request.body.identifier.trim()
    : typeof request.body?.email === 'string' ? request.body.email.trim() : ''
  const password = typeof request.body?.password === 'string' ? request.body.password : ''
  if (!['ADMIN', 'LENDER', 'BORROWER'].includes(requestedRole)) {
    return response.status(400).json({ success: false, message: 'Select Borrower, Lender, or Admin login first.' })
  }
  if (!identifier || !password) {
    return response.status(400).json({ success: false, message: 'Enter your sign-in ID and password.' })
  }

  try {
    const isEmail = emailPattern.test(identifier)
    const isPhone = phonePattern.test(identifier)
    const isLenderId = requestedRole === 'LENDER' && /^LND-\d+$/i.test(identifier)
    if (!isEmail && !isPhone && !isLenderId) {
      return response.status(400).json({
        success: false,
        message: 'Enter the registered email address or 10-digit mobile number.',
      })
    }
    const user = await User.findOne(isEmail
      ? { email: identifier.toLowerCase() }
      : isPhone ? { phone: identifier } : { lenderId: identifier.toUpperCase() },
    ).select('+password +failedLoginAttempts +lockUntil')

    if (!user) {
      return response.status(404).json({
        success: false,
        message: `No ${requestedRole.toLowerCase()} account was found for that email or mobile number.`,
      })
    }
    if (!user.isActive) {
      return response.status(403).json({ success: false, message: 'This account has been suspended. Contact an administrator.' })
    }
    const accountRole = user.role.toUpperCase() === 'BOTH'
      ? (user.lenderId ? 'LENDER' : 'BORROWER')
      : user.role.toUpperCase()
    if (accountRole !== requestedRole) {
      return response.status(403).json({
        success: false,
        code: 'ROLE_MISMATCH',
        message: `This is a ${accountRole.toLowerCase()} account. Choose the ${accountRole.toLowerCase()} login tab.`,
      })
    }
    if (user.lockUntil && user.lockUntil > new Date()) {
      return response.status(423).json({
        success: false,
        message: 'This account is temporarily locked after too many failed attempts. Try again in 15 minutes.',
      })
    }
    if (user.lockUntil && user.lockUntil <= new Date()) {
      user.lockUntil = null
      user.failedLoginAttempts = 0
    }

    const passwordMatches = await bcrypt.compare(password, user.password)
    if (!passwordMatches) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1
      if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS)
      }
      await user.save()
      return response.status(user.lockUntil ? 423 : 401).json({
        success: false,
        message: user.lockUntil
          ? 'This account is temporarily locked after too many failed attempts. Try again in 15 minutes.'
            : `Incorrect password. ${MAX_FAILED_ATTEMPTS - user.failedLoginAttempts} attempts remaining.`,
      })
    }

    if (user.role.toUpperCase() === 'LENDER' && !user.lenderId) {
      return response.status(403).json({
        success: false,
        message: 'This lender account has not been provisioned by an administrator. Contact PeerLend support.',
      })
    }

    user.failedLoginAttempts = 0
    user.lockUntil = null
    await user.save()
    return sendAuthResponse(response, user, 'Login successful.', 200)
  } catch (error) {
    return next(error)
  }
}

export async function refresh(request, response, next) {
  const token = request.body?.refreshToken
  if (typeof token !== 'string' || !token) {
    return response.status(401).json({ success: false, message: 'A refresh token is required.' })
  }
  let payload
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET)
  } catch {
    return response.status(401).json({ success: false, message: 'Invalid or expired refresh token.' })
  }
  if (typeof payload === 'string' || payload.typ !== 'refresh' || typeof payload.sub !== 'string') {
    return response.status(401).json({ success: false, message: 'Invalid refresh token.' })
  }
  try {
    const user = await User.findById(payload.sub)
    if (!user || !user.isActive) {
      return response.status(401).json({ success: false, message: 'This account is unavailable.' })
    }
    const accessToken = jwt.sign(
      { sub: user._id.toString(), typ: 'access' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' },
    )
    return response.json({ success: true, data: { token: accessToken } })
  } catch (error) {
    return next(error)
  }
}

export async function changePassword(request, response, next) {
  const currentPassword = typeof request.body?.currentPassword === 'string' ? request.body.currentPassword : ''
  const newPassword = typeof request.body?.newPassword === 'string' ? request.body.newPassword : ''
  if (newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return response.status(400).json({ success: false, message: 'New password must be 8-72 UTF-8 bytes long.' })
  }
  try {
    const user = await User.findById(request.user._id).select('+password')
    if (!user) return response.status(404).json({ success: false, message: 'Account not found.' })
    if (!user.passwordChangeRequired && !await bcrypt.compare(currentPassword, user.password)) {
      return response.status(400).json({ success: false, message: 'Current password is incorrect.' })
    }
    user.password = newPassword
    user.passwordChangeRequired = false
    await user.save()
    const tokens = issueTokens(user)
    return response.json({ success: true, message: 'Password changed successfully.', data: tokens })
  } catch (error) {
    return next(error)
  }
}

export function getCurrentUser(request, response) {
  return response.json({
    success: true,
    message: 'User retrieved successfully.',
    data: { user: request.user.toJSON() },
  })
}
