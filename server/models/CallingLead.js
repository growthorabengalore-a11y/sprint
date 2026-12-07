import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
  branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
  customerName: { type: String, required: true, trim: true, maxlength: 150 },
  mobileNumber: { type: String, required: true, trim: true, index: true },
  alternateNumber: { type: String, trim: true, maxlength: 30, default: '' },
  companyName: { type: String, trim: true, maxlength: 150, default: '' },
  directorName: { type: String, trim: true, maxlength: 150, default: '' },
  paidUpCapital: { type: String, trim: true, maxlength: 100, default: '' },
  incorporationDate: { type: String, trim: true, maxlength: 30, default: '' },
  natureOfBusiness: { type: String, trim: true, maxlength: 300, default: '' },
  address: { type: String, trim: true, maxlength: 500, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },
  city: { type: String, trim: true, maxlength: 100, default: '' },
  state: { type: String, trim: true, maxlength: 100, default: '' },
  industry: { type: String, trim: true, maxlength: 100, default: '' },
  leadSource: { type: String, trim: true, maxlength: 100, default: '' },
  customFields: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
  assignedBDE: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  assignedAt: { type: Date, default: null },
  leadStatus: { type: String, enum: ['New', 'Assigned', 'Called', 'Interested', 'Not Interested', 'Call Back', 'Busy', 'Not Answered', 'Switched Off', 'Invalid Number', 'Wrong Number', 'Follow-up Required', 'Converted', 'Do Not Call'], default: 'New', index: true },
  nextFollowUpAt: { type: Date, default: null, index: true },
}, { timestamps: true });

schema.index({ campaignId: 1, mobileNumber: 1 });
schema.index({ campaignId: 1, assignedBDE: 1 });
schema.index({ branchId: 1, assignedBDE: 1, leadStatus: 1 });
export const CallingLead = mongoose.model('CallingLead', schema);
