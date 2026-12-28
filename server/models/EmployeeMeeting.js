import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  attendees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  attendeeNames: [{ type: String, trim: true, maxlength: 100 }],
  dateKey: { type: String, required: true, index: true },
  meetingType: { type: String, enum: ['G-Meet', 'Physical Meet', 'Conference', 'Company Meeting'], required: true },
  fromTime: { type: String, required: true },
  toTime: { type: String, required: true },
  durationMinutes: { type: Number, required: true, min: 1 },
  companyName: { type: String, required: true, trim: true, maxlength: 150 },
  clientName: { type: String, required: true, trim: true, maxlength: 100 },
}, { timestamps: true });

schema.index({ submittedBy: 1, dateKey: -1 });
export const EmployeeMeeting = mongoose.model('EmployeeMeeting', schema);
