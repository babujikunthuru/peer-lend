import nodemailer from 'nodemailer'
import {
  isDemoOtpMode,
  isMsg91OtpConfigured,
  mobileOtpUnavailableMessage,
} from '../config/otpMode.js'

let emailTransport

function getEmailTransport() {
  if (emailTransport) return emailTransport
  const { SMTP_HOST, SMTP_PORT, SMTP_USER } = process.env
  const SMTP_PASS = process.env.SMTP_PASS || process.env.SMTP_PASSWORD
  if (SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS) {
    emailTransport = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
  } else if (process.env.NODE_ENV !== 'production') {
    emailTransport = nodemailer.createTransport({ jsonTransport: true })
  } else {
    throw new Error('SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS are required for email OTP delivery.')
  }
  return emailTransport
}

export async function sendEmailOtp(email, code) {
  const result = await getEmailTransport().sendMail({
    from: process.env.SMTP_FROM || 'PeerLend <no-reply@peerlend.local>',
    to: email,
    subject: 'Your PeerLend verification code',
    text: `Your PeerLend verification code is ${code}. It expires in five minutes.`,
  })
  if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST && !result.message) {
    throw new Error('The development email transport did not return a message.')
  }
}

export async function sendStatusEmail(email, subject, message) {
  const result = await getEmailTransport().sendMail({
    from: process.env.SMTP_FROM || 'PeerLend <no-reply@peerlend.local>',
    to: email,
    subject,
    text: message,
  })
  if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST && !result.message) {
    throw new Error('The development email transport did not return a message.')
  }
}

export async function sendPhoneOtp(phone, code) {
  if (isDemoOtpMode()) {
    const error = new Error('Real SMS delivery is disabled while DEMO_OTP_MODE=true.')
    error.code = 'MOBILE_OTP_UNAVAILABLE'
    error.statusCode = 503
    throw error
  }
  if (!isMsg91OtpConfigured()) {
    const error = new Error(mobileOtpUnavailableMessage)
    error.code = 'MOBILE_OTP_UNAVAILABLE'
    error.statusCode = 503
    throw error
  }
  const response = await fetch('https://control.msg91.com/api/v5/flow', {
    method: 'POST',
    headers: {
      authkey: process.env.SMS_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      template_id: process.env.SMS_TEMPLATE_ID,
      recipients: [{ mobiles: `91${phone}`, OTP: code }],
    }),
  })
  if (!response.ok) {
    throw new Error(`MSG91 mobile OTP delivery failed with status ${response.status}.`)
  }
}
