import nodemailer from 'nodemailer'

let emailTransport

function getEmailTransport() {
  if (emailTransport) return emailTransport
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env
  if (SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASSWORD) {
    emailTransport = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    })
  } else if (process.env.NODE_ENV !== 'production') {
    emailTransport = nodemailer.createTransport({ jsonTransport: true })
  } else {
    throw new Error('SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASSWORD are required in production.')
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
  if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST) {
    console.info(`PeerLend development email OTP for ${email}: ${code}`)
    if (!result.message) throw new Error('The development email transport did not return a message.')
  }
}

export async function sendStatusEmail(email, subject, message) {
  const result = await getEmailTransport().sendMail({
    from: process.env.SMTP_FROM || 'PeerLend <no-reply@peerlend.local>',
    to: email,
    subject,
    text: message,
  })
  if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST) {
    console.info(`PeerLend development status email queued for ${email}: ${subject}`)
    if (!result.message) throw new Error('The development email transport did not return a message.')
  }
}

export async function sendPhoneOtp(phone, code) {
  console.info(`PeerLend TEST SMS OTP for ${phone}: ${code}`)
}
