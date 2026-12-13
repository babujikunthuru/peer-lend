import mongoose from 'mongoose'

const repaymentSchema = new mongoose.Schema(
  {
    loan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loan',
      required: true,
      index: true,
    },
    installmentNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    dueDate: {
      type: Date,
      required: true,
      index: true,
    },
    principalAmount: { type: Number, required: true, min: 0 },
    interestAmount: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0.01 },
    paidAmount: { type: Number, default: 0, min: 0 },
    principalPaid: { type: Number, default: 0, min: 0 },
    interestPaid: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['UPCOMING', 'PARTIAL', 'PAID', 'OVERDUE'],
      default: 'UPCOMING',
      index: true,
    },
  },
  { timestamps: true },
)

repaymentSchema.index({ loan: 1, installmentNumber: 1 }, { unique: true })

export default mongoose.model('Repayment', repaymentSchema)
