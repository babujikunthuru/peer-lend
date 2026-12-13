import dotenv from 'dotenv'
import connectDB from '../config/db.js'
import User from '../models/User.js'

dotenv.config()

async function seedAdmin() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD } = process.env
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PHONE || !ADMIN_PASSWORD) {
    throw new Error('Set ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, and ADMIN_PASSWORD in server/.env.')
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL) || !/^\d{10}$/.test(ADMIN_PHONE)) {
    throw new Error('ADMIN_EMAIL or ADMIN_PHONE is invalid.')
  }
  if (ADMIN_PASSWORD.length < 12 || Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD must be at least 12 and no more than 72 UTF-8 bytes.')
  }

  await connectDB()
  let admin = await User.findOne({ email: ADMIN_EMAIL.toLowerCase() }).select('+password')
  if (!admin) {
    admin = new User({
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      phone: ADMIN_PHONE,
      password: ADMIN_PASSWORD,
      role: 'ADMIN',
      isActive: true,
    })
  } else {
    admin.name = ADMIN_NAME
    admin.phone = ADMIN_PHONE
    admin.password = ADMIN_PASSWORD
    admin.role = 'ADMIN'
    admin.isActive = true
    admin.passwordChangeRequired = false
  }
  await admin.save()
  console.log(`Administrator account is ready for ${admin.email}.`)
}

seedAdmin()
  .catch((error) => {
    console.error(`Admin seed failed: ${error.message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    const mongoose = await import('mongoose')
    await mongoose.default.disconnect()
  })
