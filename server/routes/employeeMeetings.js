import { Router } from 'express';
import { z } from 'zod';
import { EmployeeMeeting } from '../models/EmployeeMeeting.js';
import { User } from '../models/User.js';
import { audit } from '../models/AuditLog.js';
import { blockIfMustChange, employeeScope, HttpError, requireAdminPage, requireAuth, requireRole, wrap } from '../middleware/auth.js';
import { isValidDateKey, localDateKey, rangeKeys } from '../utils/time.js';
import { getSettings } from '../services/settings.js';

const r = Router();
const editWindowMs = 60 * 60 * 1000;
const emp = [requireAuth, blockIfMustChange, requireRole('employee')];
const validDate = (value) => isValidDateKey(value)
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a valid 24-hour time');
const meetingInput = z.object({
  dateKey: z.string().refine(validDate, 'Enter a valid meeting date'),
  meetingType: z.enum(['G-Meet', 'Physical Meet', 'Conference', 'Company Meeting']),
  fromTime: timeSchema,
  toTime: timeSchema,
  companyName: z.string().trim().min(1).max(150),
  clientName: z.string().trim().min(1).max(100),
  attendeeIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(50),
}).strict();

export const meetingDurationMinutes = (fromTime, toTime) => {
  const toMinutes = (time) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  };
  const duration = toMinutes(toTime) - toMinutes(fromTime);
  if (duration <= 0) throw new HttpError(400, 'End time must be after start time');
  return duration;
};

export const isEmployeeMeetingEditable = (meeting, now) => {
  const age = now.getTime() - new Date(meeting.createdAt).getTime();
  return age >= 0 && age < editWindowMs;
};

export const isMeetingDateAllowed = (dateKey, today) => validDate(dateKey) && dateKey <= today;

async function ensureMeetingDateIsNotFuture(dateKey) {
  const settings = await getSettings();
  if (!isMeetingDateAllowed(dateKey, localDateKey(new Date(), settings.timezone))) {
    throw new HttpError(400, 'Meeting date cannot be in the future');
  }
}

const toView = (meeting, now = new Date()) => ({
  id: String(meeting._id),
  dateKey: meeting.dateKey,
  meetingType: meeting.meetingType,
  fromTime: meeting.fromTime,
  toTime: meeting.toTime,
  durationMinutes: meeting.durationMinutes,
  companyName: meeting.companyName,
  clientName: meeting.clientName,
  submittedBy: meeting.submittedBy,
  attendees: meeting.attendees || [],
  createdAt: meeting.createdAt,
  editableUntil: new Date(new Date(meeting.createdAt).getTime() + editWindowMs).toISOString(),
  editable: isEmployeeMeetingEditable(meeting, now),
});

async function validateAttendees(attendeeIds, req) {
  const ids = [...new Set(attendeeIds)];
  const users = await User.find({
    _id: { $in: ids },
    ...employeeScope(req),
    archived: false,
    isActive: true,
    jobRole: /^BDE$/i,
  }).select('_id');
  if (users.length !== ids.length) throw new HttpError(400, 'One or more selected attendees are unavailable');
  return [...new Set([...ids, String(req.user._id)])];
}

r.get('/attendees', ...emp, wrap(async (req, res) => {
  const items = await User.find({
    ...employeeScope(req), archived: false, isActive: true, jobRole: /^BDE$/i,
  }).sort({ name: 1 }).select('name employeeId').lean();
  res.json({ ok: true, items: items.map((item) => ({ id: String(item._id), name: item.name, employeeId: item.employeeId })) });
}));

r.get('/my', ...emp, wrap(async (req, res) => {
  const items = await EmployeeMeeting.find({ submittedBy: req.user._id })
    .sort({ dateKey: -1, createdAt: -1 })
    .populate('submittedBy', 'name employeeId')
    .populate('attendees', 'name employeeId')
    .lean();
  res.json({ ok: true, items: items.map((item) => toView(item)) });
}));

r.post('/', ...emp, wrap(async (req, res) => {
  const input = meetingInput.parse(req.body);
  await ensureMeetingDateIsNotFuture(input.dateKey);
  const durationMinutes = meetingDurationMinutes(input.fromTime, input.toTime);
  const attendees = await validateAttendees(input.attendeeIds, req);
  const meeting = await EmployeeMeeting.create({
    submittedBy: req.user._id,
    attendees,
    dateKey: input.dateKey,
    meetingType: input.meetingType,
    fromTime: input.fromTime,
    toTime: input.toTime,
    durationMinutes,
    companyName: input.companyName,
    clientName: input.clientName,
  });
  audit(req, 'employee_meeting_create', String(meeting._id), { dateKey: meeting.dateKey, meetingType: meeting.meetingType });
  const saved = await EmployeeMeeting.findById(meeting._id)
    .populate('submittedBy', 'name employeeId')
    .populate('attendees', 'name employeeId')
    .lean();
  res.status(201).json({ ok: true, item: toView(saved) });
}));

r.put('/:id', ...emp, wrap(async (req, res) => {
  const input = meetingInput.parse(req.body);
  await ensureMeetingDateIsNotFuture(input.dateKey);
  const durationMinutes = meetingDurationMinutes(input.fromTime, input.toTime);
  const attendees = await validateAttendees(input.attendeeIds, req);
  const now = new Date();
  const meeting = await EmployeeMeeting.findOneAndUpdate({
    _id: req.params.id,
    submittedBy: req.user._id,
    createdAt: { $gte: new Date(now.getTime() - editWindowMs), $lte: now },
  }, {
    $set: {
      attendees,
      dateKey: input.dateKey,
      meetingType: input.meetingType,
      fromTime: input.fromTime,
      toTime: input.toTime,
      durationMinutes,
      companyName: input.companyName,
      clientName: input.clientName,
    },
  }, { new: true, runValidators: true })
    .populate('submittedBy', 'name employeeId')
    .populate('attendees', 'name employeeId')
    .lean();
  if (!meeting) {
    const existing = await EmployeeMeeting.findOne({ _id: req.params.id, submittedBy: req.user._id }).select('createdAt');
    if (!existing) throw new HttpError(404, 'Meeting not found');
    throw new HttpError(403, 'Meetings can only be edited within one hour of submission');
  }
  audit(req, 'employee_meeting_update', String(meeting._id), { dateKey: meeting.dateKey, meetingType: meeting.meetingType });
  res.json({ ok: true, item: toView(meeting, now) });
}));

r.get('/admin', requireAuth, requireAdminPage('meeting-times'), wrap(async (req, res) => {
  const from = String(req.query.from || '');
  const to = String(req.query.to || from);
  if (!validDate(from) || !validDate(to) || from > to || rangeKeys(from, to).length > 400) {
    throw new HttpError(400, 'Invalid date range');
  }
  const employees = await User.find({ ...employeeScope(req), archived: false }).select('_id');
  const items = await EmployeeMeeting.find({
    submittedBy: { $in: employees.map((employee) => employee._id) },
    dateKey: { $gte: from, $lte: to },
  }).sort({ dateKey: -1, fromTime: 1, createdAt: 1 })
    .populate('submittedBy', 'name employeeId')
    .populate('attendees', 'name employeeId')
    .lean();
  res.json({ ok: true, from, to, items: items.map((item) => toView(item)) });
}));

export default r;
