import mongoose from 'mongoose'

const platformSettingsSchema = new mongoose.Schema({
  _id: { type: String, default: 'platform', immutable: true },
  minimumLoanAmount: { type: Number, min: 1, default: 100 },
  maximumLoanAmount: { type: Number, min: 1, default: 100000 },
  minimumInterestRate: { type: Number, min: 0, max: 60, default: 5 },
  maximumInterestRate: { type: Number, min: 0, max: 60, default: 30 },
  maximumDebtToIncomePercent: { type: Number, min: 10, max: 60, default: 40 },
  platformFeePercent: { type: Number, min: 0, max: 20, default: 0 },
  fundingWindowDays: { type: Number, min: 1, max: 180, default: 30 },
}, { timestamps: true })

export default mongoose.model('PlatformSettings', platformSettingsSchema)
