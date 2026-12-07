import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'CallingLead', required: true, index: true },
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
  fromBDE: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  toBDE: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, enum: ['manual', 'automatic'], required: true },
}, { timestamps: true });

schema.index({ campaignId: 1, toBDE: 1, createdAt: -1 });
export const CallingAssignment = mongoose.model('CallingAssignment', schema);
