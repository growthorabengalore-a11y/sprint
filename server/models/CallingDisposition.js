import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
  active: { type: Boolean, default: true, index: true },
}, { timestamps: true });

schema.index({ branchId: 1, name: 1 }, { unique: true });
export const CallingDisposition = mongoose.model('CallingDisposition', schema);
