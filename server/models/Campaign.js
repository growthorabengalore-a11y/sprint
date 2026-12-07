import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  campaignName: { type: String, required: true, trim: true, maxlength: 150, index: true },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  startDate: { type: String, required: true, index: true },
  endDate: { type: String, required: true, index: true },
  status: { type: String, enum: ['Draft', 'Active', 'Paused', 'Completed'], default: 'Draft', index: true },
  branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
  branchName: { type: String, trim: true, maxlength: 100, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  totalLeads: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

schema.index({ branchId: 1, campaignName: 1 });
export const Campaign = mongoose.model('Campaign', schema);
