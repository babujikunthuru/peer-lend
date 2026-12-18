import bcrypt from 'bcrypt'
import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required.'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: [254, 'Email cannot exceed 254 characters.'],
    },
    phone: {
      type: String,
      required: [true, 'Phone is required.'],
      trim: true,
      unique: true,
      match: [/^\d{10}$/, 'Phone number must contain exactly 10 digits.'],
    },
    password: {
      type: String,
      required: [true, 'Password is required.'],
      minlength: [8, 'Password must be at least 8 characters long.'],
      select: false,
    },
    role: {
      type: String,
      required: [true, 'Role is required.'],
      enum: {
        values: ['ADMIN', 'LENDER', 'BORROWER', 'admin', 'lender', 'borrower', 'both'],
        message: 'Role must be ADMIN, LENDER, or BORROWER.',
      },
    },
    lenderId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      uppercase: true,
    },
    provisionedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isActive: { type: Boolean, default: true, index: true },
    walletBalance: {
      type: Number,
      min: [0, 'Wallet balance cannot be negative.'],
      default: 0,
    },
    bankDetails: {
      bankName: { type: String, trim: true, maxlength: 100, default: '' },
      accountHolder: { type: String, trim: true, maxlength: 100, default: '' },
      accountNumberLast4: { type: String, match: [/^(?:\d{4})?$/, 'Enter the last four account digits.'], default: '' },
    },
    notificationPreferences: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: false },
    },
    passwordChangeRequired: { type: Boolean, default: false },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    kycStatus: {
      type: String,
      enum: [
        'NOT_SUBMITTED',
        'PENDING',
        'NOT_STARTED',
        'DRAFT',
        'SUBMITTED',
        'UNDER_REVIEW',
        'VERIFIED',
        'REJECTED',
        'RESUBMISSION_REQUIRED',
      ],
      default: 'NOT_STARTED',
    },
    contactVerification: {
      emailVerified: { type: Boolean, default: true },
      phoneVerified: { type: Boolean, default: true },
      mobileVerified: { type: Boolean, default: false },
      emailCodeHash: { type: String, select: false, default: '' },
      emailCodeExpiresAt: { type: Date, select: false, default: null },
      emailCodeSentAt: { type: Date, select: false, default: null },
      emailCodeAttempts: { type: Number, select: false, default: 0 },
      phoneCodeHash: { type: String, select: false, default: '' },
      phoneCodeExpiresAt: { type: Date, select: false, default: null },
      phoneCodeSentAt: { type: Date, select: false, default: null },
      phoneCodeAttempts: { type: Number, select: false, default: 0 },
      loginOtpHash: { type: String, select: false, default: '' },
      loginOtpExpiresAt: { type: Date, select: false, default: null },
      loginOtpSentAt: { type: Date, select: false, default: null },
      loginOtpAttempts: { type: Number, select: false, default: 0 },
    },
    profileImage: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_document, result) {
        delete result.password
        delete result.failedLoginAttempts
        delete result.lockUntil
        if (result.contactVerification) {
          delete result.contactVerification.emailCodeHash
          delete result.contactVerification.emailCodeExpiresAt
          delete result.contactVerification.emailCodeSentAt
          delete result.contactVerification.emailCodeAttempts
          delete result.contactVerification.phoneCodeHash
          delete result.contactVerification.phoneCodeExpiresAt
          delete result.contactVerification.phoneCodeSentAt
          delete result.contactVerification.phoneCodeAttempts
          delete result.contactVerification.loginOtpHash
          delete result.contactVerification.loginOtpExpiresAt
          delete result.contactVerification.loginOtpSentAt
          delete result.contactVerification.loginOtpAttempts
        }
        delete result.__v
        return result
      },
    },
  },
)

userSchema.index({ role: 1, createdAt: -1 })

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return

  this.password = await bcrypt.hash(this.password, 12)
})

const User = mongoose.model('User', userSchema)

export default User
