import cors from 'cors'
import 'dotenv/config'
import express from 'express'
import helmet from 'helmet'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import connectDB from './config/db.js'
import adminRoutes from './routes/adminRoutes.js'
import authRoutes from './routes/authRoutes.js'
import loanRoutes from './routes/loanRoutes.js'
import kycRoutes from './routes/kycRoutes.js'
import lenderRoutes from './routes/lenderRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import transactionRoutes from './routes/transactionRoutes.js'
import { configureSockets } from './sockets/index.js'
import { startLoanMaintenance } from './jobs/loanMaintenance.js'

const app = express()
const httpServer = createServer(app)
const port = Number(process.env.PORT) || 5000
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
    return callback(new Error('Origin is not allowed by CORS.'))
  },
}))
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_request, response) => {
  response.json({
    success: true,
    message: 'PeerLend API is running',
  })
})
app.get('/api/docs/openapi.json', (_request, response) => {
  response.sendFile(fileURLToPath(new URL('./docs/openapi.json', import.meta.url)))
})

app.use('/api/auth', authRoutes)
app.use('/api/kyc', kycRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/loans', loanRoutes)
app.use('/api/lender', lenderRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/transactions', transactionRoutes)

const io = configureSockets(httpServer, allowedOrigins)
app.set('io', io)

app.use((_request, response) => {
  response.status(404).json({
    success: false,
    message: 'Route not found.',
  })
})

app.use((error, _request, response, _next) => {
  console.error(`API request failed: ${error.message}`)

  if (error.code === 11000) {
    return response.status(409).json({
      success: false,
      message: 'A record with these details already exists.',
    })
  }

  if (error instanceof SyntaxError && 'body' in error) {
    return response.status(400).json({
      success: false,
      message: 'Request body must contain valid JSON.',
    })
  }

  if (error.name === 'ValidationError') {
    const errors = Object.fromEntries(
      Object.entries(error.errors).map(([field, detail]) => [field, detail.message]),
    )

    return response.status(400).json({
      success: false,
      message: 'Please correct the submitted details.',
      errors,
    })
  }

  if (error.name === 'MulterError') {
    const statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    return response.status(statusCode).json({
      success: false,
      message: error.code === 'LIMIT_FILE_SIZE'
        ? 'Documents must be 5 MB or smaller.'
        : 'The document upload could not be accepted.',
    })
  }
  if (error.message === 'Upload a JPG, PNG, or PDF file only.') {
    return response.status(400).json({ success: false, message: error.message })
  }

  return response.status(500).json({
    success: false,
    message: 'An unexpected server error occurred.',
  })
})

async function startServer() {
  try {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be configured with at least 32 characters in server/.env.')
    }
    if (
      process.env.DEMO_OTP_MODE?.toLowerCase() === 'true'
      && !/^\d{6}$/.test(process.env.DEMO_OTP_CODE || '')
    ) {
      throw new Error('DEMO_OTP_CODE must be configured as a six-digit code when DEMO_OTP_MODE=true.')
    }
    if (process.env.NODE_ENV === 'production' && process.env.DEMO_OTP_MODE?.toLowerCase() === 'true') {
      throw new Error('DEMO_OTP_MODE must be disabled in production. Configure real email and SMS OTP delivery instead.')
    }
    if (
      process.env.NODE_ENV === 'production'
      && (
        process.env.SMS_PROVIDER?.trim().toUpperCase() !== 'MSG91'
        || !process.env.SMS_API_KEY
        || !process.env.SMS_TEMPLATE_ID
      )
    ) {
      throw new Error('SMS_PROVIDER=MSG91, SMS_API_KEY, and SMS_TEMPLATE_ID are required for borrower mobile OTP login in production.')
    }
    if (process.env.NODE_ENV === 'production' && (!process.env.KYC_ENCRYPTION_KEY || process.env.KYC_ENCRYPTION_KEY.length < 32)) {
      throw new Error('KYC_ENCRYPTION_KEY must be configured with at least 32 characters in production.')
    }

    await connectDB()
    httpServer.listen(port, () => {
      console.log(`Server running on port ${port}`)
      console.log(`PeerLend API available at http://localhost:${port}`)
      startLoanMaintenance(app.get('io'))
    })
  } catch (error) {
    console.error(`PeerLend API startup failed: ${error.message}`)
    console.error('PeerLend API startup aborted.')
    process.exitCode = 1
  }
}

httpServer.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Set a different PORT in server/.env.`)
  } else {
    console.error(`PeerLend API server error: ${error.message}`)
  }
  await mongoose.disconnect()
  process.exitCode = 1
})

startServer()
