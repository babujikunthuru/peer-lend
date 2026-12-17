import mongoose from 'mongoose'

export const loanStatuses = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'MORE_INFO_REQUIRED',
  'PENDING',
  'APPROVED',
  'FUNDING',
  'FUNDED',
  'ACTIVE',
  'COMPLETED',
  'REPAID',
  'OVERDUE',
  'DEFAULTED',
  'REJECTED',
]

export const repaymentFrequencies = ['WEEKLY', 'BIWEEKLY', 'MONTHLY']
export const lenderReviewSections = ['IDENTITY', 'ADDRESS', 'INCOME', 'BANK', 'REFERENCES']

function requiredForSubmission() {
  const root = typeof this.ownerDocument === 'function' ? this.ownerDocument() : this
  return root.status !== 'DRAFT'
}

const loanAddressSchema = new mongoose.Schema(
  {
    houseStreet: {
      type: String,
      required: [requiredForSubmission, 'House, flat, or street address is required.'],
      trim: true,
      maxlength: [150, 'House or street address cannot exceed 150 characters.'],
    },
    villageTown: {
      type: String,
      required: [requiredForSubmission, 'Village or town is required.'],
      trim: true,
      maxlength: [100, 'Village or town cannot exceed 100 characters.'],
    },
    mandal: {
      type: String,
      required: [requiredForSubmission, 'Mandal or taluk is required.'],
      trim: true,
      maxlength: [100, 'Mandal or taluk cannot exceed 100 characters.'],
    },
    postOffice: {
      type: String,
      required: [requiredForSubmission, 'Post office is required.'],
      trim: true,
      maxlength: [100, 'Post office cannot exceed 100 characters.'],
    },
    pinCode: {
      type: String,
      required: [requiredForSubmission, 'PIN code is required.'],
      trim: true,
      validate: {
        validator(value) {
          return requiredForSubmission.call(this) ? /^\d{6}$/.test(value) : !value || /^\d{6}$/.test(value)
        },
        message: 'Enter a valid 6-digit Indian PIN code.',
      },
    },
    district: {
      type: String,
      required: [requiredForSubmission, 'District is required.'],
      trim: true,
      maxlength: [100, 'District cannot exceed 100 characters.'],
    },
    state: {
      type: String,
      required: [requiredForSubmission, 'State is required.'],
      trim: true,
      maxlength: [100, 'State cannot exceed 100 characters.'],
    },
    country: {
      type: String,
      required: [requiredForSubmission, 'Country is required.'],
      trim: true,
      maxlength: [100, 'Country cannot exceed 100 characters.'],
    },
  },
  { _id: false },
)

const loanSchema = new mongoose.Schema(
  {
    seedKey: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      select: false,
    },
    borrower: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Borrower is required.'],
      index: true,
    },
    kycApplication: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'KycApplication',
      default: null,
      index: true,
    },
    applicationNumber: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      index: true,
    },
    purposeCategory: {
      type: String,
      enum: ['', 'EDUCATION', 'MEDICAL', 'BUSINESS', 'HOME_IMPROVEMENT', 'PERSONAL', 'OTHER'],
      default: '',
    },
    address: {
      type: loanAddressSchema,
      required: [requiredForSubmission, 'A complete address is required.'],
    },
    amount: {
      type: Number,
      default: 0,
      validate: {
        validator(value) {
          return Number.isFinite(value) && (this.status === 'DRAFT' || value >= 1)
        },
        message: 'Loan amount must be a valid number greater than zero.',
      },
    },
    purpose: {
      type: String,
      required: [function requiredForSubmission() { return this.status !== 'DRAFT' }, 'Loan purpose is required.'],
      default: '',
      trim: true,
      validate: {
        validator(value) {
          return this.status === 'DRAFT' || value.trim().length >= 2
        },
        message: 'Purpose must be at least 2 characters long.',
      },
      maxlength: [100, 'Purpose cannot exceed 100 characters.'],
    },
    description: {
      type: String,
      required: [function requiredForSubmission() { return this.status !== 'DRAFT' }, 'Loan description is required.'],
      default: '',
      trim: true,
      validate: {
        validator(value) {
          return this.status === 'DRAFT' || value.trim().length >= 20
        },
        message: 'Description must be at least 20 characters long.',
      },
      maxlength: [2000, 'Description cannot exceed 2000 characters.'],
    },
    duration: {
      type: Number,
      default: 1,
      validate: {
        validator(value) {
          return this.status === 'DRAFT' || (Number.isInteger(value) && value >= 1 && value <= 60)
        },
        message: 'Duration must be between 1 and 60 months.',
      },
    },
    interestRate: {
      type: Number,
      min: [0, 'Interest rate cannot be negative.'],
      max: [60, 'Interest rate cannot exceed 60%.'],
      default: null,
    },
    riskGrade: {
      type: String,
      enum: ['A', 'B', 'C', 'D', 'UNRATED'],
      default: 'UNRATED',
      index: true,
    },
    riskScore: { type: Number, min: 300, max: 900, default: null },
    preferredInterestRate: { type: Number, min: 0, max: 60, default: null },
    debtToIncomePercent: { type: Number, min: 0, max: 1000, default: null },
    monthlyIncomeAtApplication: { type: Number, min: 0, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 1000, default: '' },
    borrowerConsentAt: { type: Date, default: null },
    borrowerConsentIp: { type: String, default: '' },
    supportingDocuments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'KycDocument' }],
    repaymentFrequency: {
      type: String,
      required: [function requiredForSubmission() { return this.status !== 'DRAFT' }, 'Repayment frequency is required.'],
      default: 'MONTHLY',
      enum: {
        values: repaymentFrequencies,
        message: 'Repayment frequency must be weekly, biweekly, or monthly.',
      },
    },
    fundedAmount: {
      type: Number,
      default: 0,
      min: [0, 'Funded amount cannot be negative.'],
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: [0, 'Paid amount cannot be negative.'],
    },
    interestPaidAmount: {
      type: Number,
      default: 0,
      min: [0, 'Paid interest cannot be negative.'],
    },
    totalRepaidAmount: {
      type: Number,
      default: 0,
      min: [0, 'Total repaid amount cannot be negative.'],
    },
    totalRepayable: {
      type: Number,
      default: 0,
      min: [0, 'Total repayable amount cannot be negative.'],
    },
    remainingAmount: {
      type: Number,
      default: 0,
      required: [true, 'Remaining amount is required.'],
      min: [0, 'Remaining amount cannot be negative.'],
    },
    status: {
      type: String,
      enum: {
        values: loanStatuses,
        message: 'Invalid loan status.',
      },
      default: 'PENDING',
      required: true,
    },
    statusHistory: {
      type: [{
        fromStatus: { type: String, default: '' },
        toStatus: { type: String, required: true, enum: loanStatuses },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        actorRole: { type: String, trim: true, default: 'SYSTEM' },
        remark: { type: String, trim: true, maxlength: 1000, default: '' },
        createdAt: { type: Date, default: Date.now },
      }],
      default: [],
    },
    lenderReview: {
      items: {
        type: [{
          section: { type: String, required: true, enum: lenderReviewSections },
          decision: { type: String, required: true, enum: ['VERIFIED', 'NOT_VERIFIED', 'NEEDS_CORRECTION'] },
          remark: { type: String, trim: true, maxlength: 1000, default: '' },
          documentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'KycDocument' }],
          reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
          reviewedAt: { type: Date, default: Date.now },
        }],
        default: [],
      },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      remark: { type: String, trim: true, maxlength: 1000, default: '' },
    },
    dueDate: {
      type: Date,
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    fundingDeadline: {
      type: Date,
      default: null,
    },
    repaymentStartDate: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
)

const Loan = mongoose.model('Loan', loanSchema)

export default Loan
