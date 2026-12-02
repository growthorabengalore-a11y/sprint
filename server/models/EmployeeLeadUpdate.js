import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema({
  path: { type: String, required: true },
  url: { type: String, trim: true },
  originalName: { type: String, required: true, maxlength: 200 },
  mimeType: { type: String, required: true },
});

const leadSchema = new mongoose.Schema({
  clientName: { type: String, trim: true, maxlength: 100, default: '' },
  phone: { type: String, trim: true, maxlength: 30 },
  companyName: { type: String, trim: true, maxlength: 150 },
  companyNameNormalized: { type: String, trim: true, lowercase: true, maxlength: 150 },
  email: { type: String, trim: true, lowercase: true, maxlength: 200 },
  scopeOfWork: { type: String, trim: true, maxlength: 1000 },
  paidUpCapital: { type: String, trim: true, maxlength: 100 },
  requirement: { type: String, trim: true, maxlength: 2000 },
  assignedTo: { type: String, required: true, trim: true, maxlength: 100 },
  leadStatus: { type: String, required: true, enum: ['Cold', 'Warm', 'Hot'] },
  paymentStatus: { type: String, trim: true, maxlength: 500, default: '' },
  remarks: { type: String, trim: true, maxlength: 1000, default: '' },
  leaderRemarks: { type: String, trim: true, maxlength: 500, default: '' },
  documents: { type: [documentSchema], default: [] },
}, { _id: false });

const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  leadCount: { type: Number, required: true, min: 1, max: 100000 },
  leads: { type: [leadSchema], default: undefined },
  assignedTo: { type: String, trim: true, maxlength: 100 },
  clientName: { type: String, trim: true, maxlength: 100, default: '' },
  leadStatus: { type: String, enum: ['Cold', 'Warm', 'Hot'] },
  paymentStatus: { type: String, trim: true, maxlength: 500 },
  leaderRemarks: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

schema.index({ employee: 1, dateKey: -1 });
schema.index({ dateKey: -1, createdAt: -1 });
schema.index({ 'leads.companyNameNormalized': 1 }, { unique: true, sparse: true });

export const EmployeeLeadUpdate = mongoose.model('EmployeeLeadUpdate', schema);
