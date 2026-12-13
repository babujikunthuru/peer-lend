import mongoose from 'mongoose'

const investmentSchema = new mongoose.Schema(
  {
    lender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    loan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loan',
      required: true,
      index: true,
    },
    amountInvested: {
      type: Number,
      required: true,
      min: [0.01, 'Investment must be greater than zero.'],
    },
    principalRepaid: { type: Number, default: 0, min: 0 },
    interestEarned: { type: Number, default: 0, min: 0 },
    expectedInterest: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['FUNDING', 'ACTIVE', 'COMPLETED', 'OVERDUE', 'DEFAULTED'],
      default: 'FUNDING',
      index: true,
    },
  },
  { timestamps: true },
)

investmentSchema.index({ lender: 1, loan: 1 }, { unique: true })

export default mongoose.model('Investment', investmentSchema)
