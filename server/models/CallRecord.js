import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'CallingLead', required: true, index: true },
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
  branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
  bdeId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  callSessionId: { type: String, trim: true, default: undefined },
  callInitiatedAt: { type: Date, default: null },
  nativeCallLogId: { type: String, trim: true, default: null },
  nativeCallEntryKey: { type: String, trim: true, default: undefined },
  nativeDeviceId: { type: String, trim: true, default: null },
  phoneAccountId: { type: String, trim: true, default: null },
  syncStatus: { type: String, enum: ['pending_call', 'awaiting_disposition', 'complete'], default: 'complete', index: true },
  customerName: { type: String, required: true, trim: true, maxlength: 150 },
  customerNumber: { type: String, required: true, trim: true },
  callDate: { type: String, required: true, index: true },
  callStartTime: { type: Date, default: null },
  callEndTime: { type: Date, default: null },
  callDurationSeconds: { type: Number, default: null, min: 0 },
  callStatus: { type: String, enum: ['Connected', 'Not Answered', 'Busy', 'Missed', 'Unknown', 'Manual'], required: true, default: 'Unknown' },
  callSource: { type: String, enum: ['web-manual', 'android-call-log'], default: 'web-manual' },
  disposition: { type: String, trim: true, maxlength: 100, default: '' },
  remarks: { type: String, trim: true, maxlength: 2000, default: '' },
  followUpDate: { type: String, default: null, index: true },
  followUpTime: { type: String, default: null },
  nextAction: { type: String, trim: true, maxlength: 200, default: '' },
}, { timestamps: true });

schema.index({ bdeId: 1, callDate: -1 });
schema.index({ branchId: 1, callDate: -1 });
schema.index({ campaignId: 1, callDate: -1 });
schema.index({ callSessionId: 1 }, { unique: true, sparse: true });
schema.index({ nativeCallEntryKey: 1 }, { unique: true, sparse: true });
export const CallRecord = mongoose.model('CallRecord', schema);
