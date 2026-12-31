import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  amount: { type: Number, required: true, min: 0, max: 100000000, default: 0 },
}, { timestamps: true });

schema.index({ employee: 1, dateKey: 1 }, { unique: true });

export const EmployeeLeadPayment = mongoose.model('EmployeeLeadPayment', schema);
