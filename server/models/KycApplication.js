import mongoose from 'mongoose'

const addressSchema = new mongoose.Schema({
  line1: { type: String, trim: true, maxlength: 150, default: '' },
  line2: { type: String, trim: true, maxlength: 150, default: '' },
  city: { type: String, trim: true, maxlength: 100, default: '' },
  state: { type: String, trim: true, maxlength: 100, default: '' },
  pincode: { type: String, trim: true, match: [/^\d{6}$|^$/, 'Enter a valid 6-digit PIN code.'], default: '' },
  country: { type: String, trim: true, maxlength: 100, default: 'India' },
}, { _id: false })

const referenceSchema = new mongoose.Schema({
  name: { type: String, trim: true, maxlength: 100, default: '' },
  relationship: { type: String, trim: true, maxlength: 50, default: '' },
  phone: { type: String, trim: true, match: [/^\d{10}$|^$/, 'Enter a valid 10-digit phone number.'], default: '' },
}, { _id: false })

const kycApplicationSchema = new mongoose.Schema({
  seedKey: { type: String, trim: true, unique: true, sparse: true, select: false },
  borrower: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true,
  },
  status: {
    type: String,
    enum: ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMISSION_REQUIRED'],
    default: 'DRAFT',
    index: true,
  },
  currentStep: { type: Number, min: 1, max: 7, default: 1 },
  personal: {
    dateOfBirth: { type: Date, default: null },
    gender: { type: String, enum: ['', 'FEMALE', 'MALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY'], default: '' },
    fatherOrSpouseName: { type: String, trim: true, maxlength: 100, default: '' },
    maritalStatus: { type: String, enum: ['', 'SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'], default: '' },
    nationality: { type: String, trim: true, maxlength: 60, default: 'Indian' },
    currentAddress: { type: addressSchema, default: () => ({}) },
    permanentAddress: { type: addressSchema, default: () => ({}) },
    permanentSameAsCurrent: { type: Boolean, default: false },
    yearsAtResidence: { type: Number, min: 0, max: 100, default: null },
  },
  identity: {
    panEncrypted: { type: String, select: false, default: '' },
    panFingerprint: { type: String, select: false, default: undefined },
    panMasked: { type: String, default: '' },
    aadhaarLast4: { type: String, match: [/^\d{4}$|^$/, 'Aadhaar may only be stored as its last four digits.'], default: '' },
    aadhaarMasked: { type: String, default: '' },
    verificationMode: { type: String, enum: ['SANDBOX'], default: 'SANDBOX' },
  },
  employment: {
    type: { type: String, enum: ['', 'SALARIED', 'SELF_EMPLOYED', 'BUSINESS', 'STUDENT', 'OTHER'], default: '' },
    employerName: { type: String, trim: true, maxlength: 120, default: '' },
    designation: { type: String, trim: true, maxlength: 100, default: '' },
    experienceYears: { type: Number, min: 0, max: 80, default: null },
    monthlyIncome: { type: Number, min: 0, max: 100000000, default: null },
    otherMonthlyIncome: { type: Number, min: 0, max: 100000000, default: 0 },
    monthlyObligations: { type: Number, min: 0, max: 100000000, default: 0 },
    workAddress: { type: String, trim: true, maxlength: 300, default: '' },
  },
  bank: {
    accountHolderName: { type: String, trim: true, maxlength: 100, default: '' },
    bankName: { type: String, trim: true, maxlength: 100, default: '' },
    accountNumberEncrypted: { type: String, select: false, default: '' },
    accountNumberLast4: { type: String, match: [/^\d{4}$|^$/, 'Enter the last four account digits.'], default: '' },
    ifsc: { type: String, uppercase: true, match: [/^[A-Z]{4}0[A-Z0-9]{6}$|^$/, 'Enter a valid IFSC code.'], default: '' },
    branchName: { type: String, trim: true, maxlength: 120, default: '' },
  },
  references: { type: [referenceSchema], default: () => [{}, {}] },
  declarations: {
    informationAccurate: { type: Boolean, default: false },
    creditCheckConsent: { type: Boolean, default: false },
    termsAccepted: { type: Boolean, default: false },
    privacyAccepted: { type: Boolean, default: false },
    declaredAt: { type: Date, default: null },
    declarationIp: { type: String, default: '' },
  },
  reviewReason: { type: String, trim: true, maxlength: 1000, default: '' },
  requiredFixes: { type: [String], default: [] },
  submittedAt: { type: Date, default: null },
  reviewedAt: { type: Date, default: null },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

kycApplicationSchema.index({ 'identity.panFingerprint': 1 }, { unique: true, sparse: true })

const KycApplication = mongoose.model('KycApplication', kycApplicationSchema)

export default KycApplication
