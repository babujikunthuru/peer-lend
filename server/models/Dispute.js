import mongoose from 'mongoose'

const disputeSchema = new mongoose.Schema({
  seedKey: { type: String, trim: true, unique: true, sparse: true, select: false },
  borrower: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  loan: { type: mongoose.Schema.Types.ObjectId, ref: 'Loan', default: null, index: true },
  category: {
    type: String,
    enum: ['PAYMENT', 'LOAN', 'ACCOUNT', 'OTHER'],
    required: true,
  },
  subject: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  status: {
    type: String,
    enum: ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'],
    default: 'OPEN',
    index: true,
  },
  adminResolution: { type: String, trim: true, maxlength: 1000, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true })

disputeSchema.index({ status: 1, createdAt: -1 })

export default mongoose.model('Dispute', disputeSchema)
