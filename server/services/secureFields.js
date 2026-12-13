import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'

function encryptionKey() {
  const configured = process.env.KYC_ENCRYPTION_KEY
  if (configured && configured.length >= 32) return createHash('sha256').update(configured).digest()
  if (process.env.NODE_ENV === 'production') {
    throw new Error('KYC_ENCRYPTION_KEY must be configured with at least 32 characters in production.')
  }
  const developmentSecret = process.env.JWT_SECRET
  if (!developmentSecret || developmentSecret.length < 32) {
    throw new Error('Configure KYC_ENCRYPTION_KEY or a 32-character JWT_SECRET before saving sensitive fields.')
  }
  return createHash('sha256').update(`PeerLend development key:${developmentSecret}`).digest()
}

export function encryptSensitiveValue(value) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.')
}

export function fingerprintSensitiveValue(value) {
  const secret = process.env.KYC_ENCRYPTION_KEY || process.env.JWT_SECRET
  if (!secret || secret.length < 32) throw new Error('Configure a 32-character encryption secret before saving sensitive fields.')
  return createHmac('sha256', secret).update(value).digest('hex')
}

export function decryptSensitiveValue(value) {
  const [iv, authTag, encrypted] = String(value).split('.')
  if (!iv || !authTag || !encrypted) throw new Error('Encrypted value is malformed.')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(authTag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8')
}

export function maskPan(pan) {
  return `${pan.slice(0, 2)}XXXXXXX${pan.slice(-1)}`
}

export function maskAadhaar(last4) {
  return `XXXX-XXXX-${last4}`
}

export function maskAccountNumber(last4) {
  return `XXXX${last4}`
}
