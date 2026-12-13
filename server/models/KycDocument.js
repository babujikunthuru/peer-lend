import mongoose from 'mongoose'

export const kycDocumentTypes = [
  'PAN_CARD',
  'AADHAAR_FRONT',
  'AADHAAR_BACK',
  'ADDRESS_PROOF',
  'SELFIE',
  'SIGNATURE',
  'INCOME_PROOF',
  'CANCELLED_CHEQUE',
  'LOAN_SUPPORT',
]

const kycDocumentSchema = new mongoose.Schema({
  borrower: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  application: { type: mongoose.Schema.Types.ObjectId, ref: 'KycApplication', required: true, index: true },
  type: { type: String, enum: kycDocumentTypes, required: true },
  storageName: { type: String, required: true, unique: true },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'application/pdf'], required: true },
  size: { type: Number, required: true, max: 5 * 1024 * 1024 },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  reviewReason: { type: String, trim: true, maxlength: 500, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true })

kycDocumentSchema.index({ application: 1, type: 1 }, { unique: true })

export default mongoose.model('KycDocument', kycDocumentSchema)
