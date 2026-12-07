import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Campaign } from '../models/Campaign.js';
import { CallingLead } from '../models/CallingLead.js';
import { CallingAssignment } from '../models/CallingAssignment.js';
import { CallRecord } from '../models/CallRecord.js';
import { CallingDisposition } from '../models/CallingDisposition.js';
import { User } from '../models/User.js';
import { audit } from '../models/AuditLog.js';
import { HttpError, requireAuth, requireAdminPage, wrap } from '../middleware/auth.js';
import { localDateKey } from '../utils/time.js';
import { getSettings } from '../services/settings.js';

const r = Router();
const dispositions = ['Interested', 'Not Interested', 'Call Back', 'Busy', 'Not Answered', 'Switched Off', 'Invalid Number', 'Wrong Number', 'Follow-up Required', 'Converted', 'Do Not Call'];
const isId = (value) => mongoose.isValidObjectId(value);
const scope = (req) => req.user.role === 'admin' ? {} : { branchId: req.user.branchId || null };
const dateKey = (value) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date').parse(value);
const normalizeMobile = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return '';
};
const sameIndianMobile = (left, right) => {
  const a = normalizeMobile(left);
  const b = normalizeMobile(right);
  return !!a && !!b && a === b;
};
const bdeScope = (req) => {
  if (req.user.role === 'admin') return {};
  if (req.user.branchId) return { branchId: req.user.branchId };
  return { branchId: { $in: [] } };
};
const bdeRoleFilter = {
  $or: [
    { jobRole: /^(BDE)$/i },
    { jobRole: { $exists: false } },
    { jobRole: null },
    { jobRole: '' },
  ],
};
const campaignInput = z.object({
  campaignName: z.string().trim().min(1).max(150),
  description: z.string().trim().max(2000).default(''),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['Draft', 'Active', 'Paused', 'Completed']).default('Draft'),
}).strict();
const leadInput = z.object({
  customerName: z.string().trim().min(1).max(150),
  mobileNumber: z.string().trim().min(1).max(30),
  alternateNumber: z.string().trim().max(30).default(''),
  companyName: z.string().trim().max(150).default(''),
  directorName: z.string().trim().max(150).default(''),
  paidUpCapital: z.string().trim().max(100).default(''),
  incorporationDate: z.string().trim().max(30).default(''),
  natureOfBusiness: z.string().trim().max(300).default(''),
  address: z.string().trim().max(500).default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  city: z.string().trim().max(100).default(''),
  state: z.string().trim().max(100).default(''),
  industry: z.string().trim().max(100).default(''),
  leadSource: z.string().trim().max(100).default(''),
  customFields: z.record(z.any()).default({}),
}).strict();

async function findCampaign(req, id) {
  if (!isId(id)) throw new HttpError(404, 'Campaign not found');
  const campaign = await Campaign.findOne({ _id: id, ...scope(req) });
  if (!campaign) throw new HttpError(404, 'Campaign not found');
  return campaign;
}

r.use(requireAuth);

// Admin campaign management
r.get('/campaigns', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const items = await Campaign.find(scope(req)).sort({ createdAt: -1 }).lean();
  res.json({ ok: true, items });
}));

r.post('/campaigns', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const input = campaignInput.parse(req.body);
  if (input.endDate < input.startDate) throw new HttpError(400, 'End date must be on or after start date');
  const campaign = await Campaign.create({ ...input, ...scope(req), branchName: req.user.branchName || null, createdBy: req.user._id });
  audit(req, 'calling_campaign_create', String(campaign._id), { campaignName: campaign.campaignName });
  res.status(201).json({ ok: true, campaign });
}));

r.put('/campaigns/:id', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const input = campaignInput.parse(req.body);
  if (input.endDate < input.startDate) throw new HttpError(400, 'End date must be on or after start date');
  const campaign = await findCampaign(req, req.params.id);
  Object.assign(campaign, input);
  await campaign.save();
  audit(req, 'calling_campaign_update', String(campaign._id), { campaignName: campaign.campaignName });
  res.json({ ok: true, campaign });
}));

r.delete('/campaigns/:id', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const campaign = await findCampaign(req, req.params.id);
  await Promise.all([
    CallingLead.deleteMany({ campaignId: campaign._id }),
    CallingAssignment.deleteMany({ campaignId: campaign._id }),
    CallRecord.deleteMany({ campaignId: campaign._id }),
  ]);
  await Campaign.deleteOne({ _id: campaign._id });
  audit(req, 'calling_campaign_delete', String(campaign._id), { campaignName: campaign.campaignName });
  res.json({ ok: true });
}));

// Excel preview/import. Parsing and preview happen in the browser; this endpoint validates and saves confirmed records.
r.post('/campaigns/:id/leads/import', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const campaign = await findCampaign(req, req.params.id);
  const looseLead = z.object({
    customerName: z.string().trim().default(''),
    mobileNumber: z.string().trim().default(''),
    alternateNumber: z.string().trim().default(''),
    companyName: z.string().trim().default(''),
    directorName: z.string().trim().default(''),
    paidUpCapital: z.string().trim().default(''),
    incorporationDate: z.string().trim().default(''),
    natureOfBusiness: z.string().trim().default(''),
    address: z.string().trim().default(''),
    email: z.string().trim().default(''),
    city: z.string().trim().default(''),
    state: z.string().trim().default(''),
    industry: z.string().trim().default(''),
    leadSource: z.string().trim().default(''),
    customFields: z.record(z.any()).default({}),
  }).strict();
  const input = z.object({ records: z.array(looseLead).max(10000) }).strict().parse(req.body);
  const existing = await CallingLead.find({ campaignId: campaign._id }).select('mobileNumber').lean();
  const existingNumbers = new Set(existing.map((lead) => String(lead.mobileNumber)));
  const seen = new Set(existingNumbers);
  const records = [];
  let valid = 0;
  let duplicate = 0;
  let invalid = 0;
  for (const record of input.records) {
    const mobileNumber = normalizeMobile(record.mobileNumber);
    if (!mobileNumber || !record.customerName) {
      invalid++;
      continue;
    }
    if (seen.has(mobileNumber)) {
      duplicate++;
      continue;
    }
    seen.add(mobileNumber);
    valid++;
    records.push({
      ...record,
      campaignId: campaign._id,
      branchId: campaign.branchId,
      mobileNumber,
      alternateNumber: normalizeMobile(record.alternateNumber) || '',
      leadStatus: 'New',
    });
  }
  if (records.length) await CallingLead.insertMany(records, { ordered: true });
  await Campaign.updateOne({ _id: campaign._id }, { $inc: { totalLeads: records.length } });
  audit(req, 'calling_leads_import', String(campaign._id), { valid, duplicate, invalid });
  res.status(201).json({ ok: true, total: input.records.length, valid, duplicate, invalid, imported: records.length });
}));

r.get('/campaigns/:id/leads', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const campaign = await findCampaign(req, req.params.id);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 25));
  const q = { campaignId: campaign._id };
  if (req.query.status && req.query.status !== 'All') q.leadStatus = String(req.query.status);
  if (req.query.search) {
    const rx = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ customerName: rx }, { directorName: rx }, { mobileNumber: rx }, { companyName: rx }, { email: rx }, { state: rx }, { city: rx }, { address: rx }];
  }
  if (req.query.idsOnly === 'true') {
    const items = await CallingLead.find(q).select('_id').lean();
    return res.json({ ok: true, items: items.map((lead) => ({ id: String(lead._id) })), total: items.length });
  }
  const [items, total] = await Promise.all([
    CallingLead.find(q).populate('assignedBDE', 'name employeeId').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    CallingLead.countDocuments(q),
  ]);
  res.json({ ok: true, items: items.map((lead) => ({
    ...lead,
    id: String(lead._id),
    assignedBDE: lead.assignedBDE ? { id: String(lead.assignedBDE._id), name: lead.assignedBDE.name, employeeId: lead.assignedBDE.employeeId } : null,
  })), total, page, limit });
}));

r.get('/bdes', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const q = { role: 'employee', ...bdeScope(req), ...bdeRoleFilter, archived: false, isActive: true };
  const items = await User.find(q).sort({ name: 1 }).select('name employeeId jobRole branchName').lean();
  res.json({ ok: true, items: items.map((user) => ({ id: String(user._id), name: user.name, employeeId: user.employeeId })) });
}));

r.post('/campaigns/:id/assign', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const campaign = await findCampaign(req, req.params.id);
  const input = z.object({
    leadIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(10000).refine((ids) => new Set(ids).size === ids.length, 'Duplicate lead selections are not allowed'),
    bdeIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(100).refine((ids) => new Set(ids).size === ids.length, 'Duplicate BDE selections are not allowed'),
    method: z.enum(['manual', 'automatic']).default('manual'),
  }).strict().parse(req.body);
  const bdes = await User.find({ _id: { $in: input.bdeIds }, ...bdeScope(req), ...bdeRoleFilter, role: 'employee', archived: false, isActive: true }).select('_id name employeeId branchId').lean();
  if (!bdes.length) throw new HttpError(400, 'No eligible BDE accounts selected');
  if (bdes.length !== input.bdeIds.length) throw new HttpError(400, 'One or more selected BDE accounts are unavailable');
  if (input.method === 'manual' && bdes.length !== 1) throw new HttpError(400, 'Select one BDE for manual assignment or use equal distribution');
  const bdeById = new Map(bdes.map((bde) => [String(bde._id), bde]));
  const orderedBdes = input.bdeIds.map((id) => bdeById.get(id)).filter(Boolean);
  const leads = await CallingLead.find({ _id: { $in: input.leadIds }, campaignId: campaign._id }).lean();
  if (!leads.length) throw new HttpError(404, 'No matching leads found');
  const selectedLeadOrder = new Map(input.leadIds.map((id, index) => [id, index]));
  leads.sort((left, right) => selectedLeadOrder.get(String(left._id)) - selectedLeadOrder.get(String(right._id)));
  const eligibleLeads = leads.filter((lead) => !['Converted', 'Do Not Call'].includes(lead.leadStatus));
  const assignments = [];
  const distributionCounts = new Map(orderedBdes.map((bde) => [String(bde._id), 0]));
  for (let index = 0; index < eligibleLeads.length; index++) {
    const lead = eligibleLeads[index];
    const bde = input.method === 'automatic' ? orderedBdes[index % orderedBdes.length] : orderedBdes[0];
    distributionCounts.set(String(bde._id), distributionCounts.get(String(bde._id)) + 1);
    const previous = lead.assignedBDE;
    if (String(previous || '') !== String(bde._id)) {
      assignments.push({
        leadId: lead._id,
        campaignId: campaign._id,
        fromBDE: previous || null,
        toBDE: bde._id,
        assignedBy: req.user._id,
        method: input.method,
      });
    }
  }
  if (assignments.length) {
    await Promise.all(assignments.map((assignment) => CallingLead.updateOne(
      { _id: assignment.leadId, campaignId: campaign._id },
      { assignedBDE: assignment.toBDE, branchId: bdeById.get(String(assignment.toBDE))?.branchId || null, assignedAt: new Date(), leadStatus: 'Assigned' },
    )));
    await CallingAssignment.insertMany(assignments);
  }
  audit(req, 'calling_leads_assign', String(campaign._id), { leadCount: leads.length, bdeCount: bdes.length, method: input.method });
  res.json({
    ok: true,
    assigned: assignments.length,
    unchanged: eligibleLeads.length - assignments.length,
    skipped: leads.length - eligibleLeads.length,
    distribution: orderedBdes.map((bde) => ({
      bdeId: String(bde._id),
      name: bde.name,
      employeeId: bde.employeeId,
      leads: distributionCounts.get(String(bde._id)),
    })),
  });
}));

r.get('/campaigns/:id/assignments', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const campaign = await findCampaign(req, req.params.id);
  const items = await CallingAssignment.find({ campaignId: campaign._id })
    .populate('leadId', 'customerName mobileNumber')
    .populate('fromBDE', 'name employeeId')
    .populate('toBDE', 'name employeeId')
    .populate('assignedBy', 'name employeeId')
    .sort({ createdAt: -1 }).limit(500).lean();
  res.json({ ok: true, items });
}));

// Disposition options
r.get('/dispositions', wrap(async (req, res) => {
  const currentScope = scope(req);
  let items = await CallingDisposition.find({ ...currentScope, active: true }).sort({ name: 1 }).lean();
  if (!items.length) {
    items = await CallingDisposition.insertMany(dispositions.map((name) => ({ name, branchId: currentScope.branchId, active: true })));
  }
  res.json({ ok: true, items: items.map((item) => ({ id: String(item._id), name: item.name, active: item.active })) });
}));

r.post('/dispositions', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  const input = z.object({ name: z.string().trim().min(1).max(100) }).strict().parse(req.body);
  const item = await CallingDisposition.findOneAndUpdate(
    { name: input.name, ...scope(req) },
    { name: input.name, ...scope(req), active: true },
    { upsert: true, new: true },
  );
  res.status(201).json({ ok: true, disposition: { id: String(item._id), name: item.name, active: item.active } });
}));

r.delete('/dispositions/:id', requireAdminPage('campaign-management'), wrap(async (req, res) => {
  if (!isId(req.params.id)) throw new HttpError(404, 'Disposition not found');
  await CallingDisposition.updateOne({ _id: req.params.id, ...scope(req) }, { active: false });
  res.json({ ok: true });
}));

// BDE views
r.get('/my/campaigns', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  const campaignIds = await CallingLead.distinct('campaignId', { assignedBDE: req.user._id, ...scope(req) });
  const items = await Campaign.find({ _id: { $in: campaignIds } }).sort({ startDate: -1 }).lean();
  res.json({ ok: true, items });
}));

r.get('/my/campaigns/:id/leads', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  if (!isId(req.params.id)) throw new HttpError(404, 'Campaign not found');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 25));
  const q = { campaignId: req.params.id, assignedBDE: req.user._id, ...scope(req) };
  if (req.query.search) {
    const rx = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ customerName: rx }, { directorName: rx }, { mobileNumber: rx }, { companyName: rx }, { state: rx }, { city: rx }, { address: rx }];
  }
  if (req.query.status && req.query.status !== 'All') q.leadStatus = String(req.query.status);
  const [items, total] = await Promise.all([
    CallingLead.find(q).sort({ nextFollowUpAt: 1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    CallingLead.countDocuments(q),
  ]);
  res.json({ ok: true, items: items.map((lead) => ({ ...lead, id: String(lead._id) })), total, page, limit });
}));

// Create the server record before handing control to Android's dialer.
r.post('/my/leads/:leadId/call-sessions', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  if (!isId(req.params.leadId)) throw new HttpError(404, 'Lead not found');
  const { callInitiatedAt } = z.object({
    callInitiatedAt: z.string().datetime({ offset: true }),
  }).strict().parse(req.body);
  const initiatedAt = new Date(callInitiatedAt);
  if (Math.abs(Date.now() - initiatedAt.getTime()) > 30000) throw new HttpError(400, 'Call start time is outside the allowed window. Try again.');
  const lead = await CallingLead.findOne({ _id: req.params.leadId, assignedBDE: req.user._id, ...scope(req) });
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  const settings = await getSettings();
  const callSessionId = randomUUID();
  const record = await CallRecord.create({
    callSessionId,
    callInitiatedAt: initiatedAt,
    syncStatus: 'pending_call',
    leadId: lead._id,
    campaignId: lead.campaignId,
    branchId: lead.branchId,
    bdeId: req.user._id,
    customerName: lead.customerName,
    customerNumber: lead.mobileNumber,
    callDate: localDateKey(initiatedAt, settings.timezone),
    callStatus: 'Unknown',
    callSource: 'web-manual',
    disposition: '',
  });
  res.status(201).json({
    ok: true,
    session: {
      id: String(record._id),
      callSessionId,
      leadId: String(lead._id),
      customerNumber: lead.mobileNumber,
      bdeId: String(req.user._id),
      campaignId: String(lead.campaignId),
      callInitiatedAt: initiatedAt.toISOString(),
    },
  });
}));

r.get('/my/call-sessions/pending', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  const items = await CallRecord.find({
    bdeId: req.user._id,
    ...scope(req),
    syncStatus: { $in: ['pending_call', 'awaiting_disposition'] },
  }).populate('leadId', 'customerName mobileNumber companyName directorName city state').sort({ callInitiatedAt: 1 }).limit(20).lean();
  res.json({ ok: true, items: items.map((record) => ({
    callSessionId: record.callSessionId,
    lead: record.leadId ? {
      id: String(record.leadId._id),
      customerName: record.leadId.customerName,
      mobileNumber: record.leadId.mobileNumber,
      companyName: record.leadId.companyName,
      directorName: record.leadId.directorName,
      city: record.leadId.city,
      state: record.leadId.state,
      leadStatus: record.leadId.leadStatus,
    } : null,
    leadId: String(record.leadId?._id || record.leadId),
    customerNumber: record.customerNumber,
    bdeId: String(record.bdeId),
    campaignId: String(record.campaignId),
    callInitiatedAt: record.callInitiatedAt?.toISOString(),
    syncStatus: record.syncStatus,
    callStatus: record.callStatus,
    callStartTime: record.callStartTime?.toISOString() || null,
    callEndTime: record.callEndTime?.toISOString() || null,
    callDurationSeconds: record.callDurationSeconds,
    nativeCallEntryKey: record.nativeCallEntryKey,
  })) });
}));

r.post('/my/call-sessions/:callSessionId/sync', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  const input = z.object({
    nativeCallLogId: z.string().trim().min(1).max(100),
    nativeCallEntryKey: z.string().trim().min(1).max(200),
    nativeDeviceId: z.string().trim().min(1).max(100),
    phoneNumber: z.string().trim().min(1).max(40),
    nativeCallType: z.literal('OUTGOING'),
    callStartedAt: z.string().datetime({ offset: true }),
    durationSeconds: z.number().int().min(0).max(86400),
    phoneAccountId: z.string().trim().max(200).nullable().optional(),
  }).strict().parse(req.body);
  const record = await CallRecord.findOne({
    callSessionId: req.params.callSessionId,
    bdeId: req.user._id,
    ...scope(req),
  });
  if (!record) throw new HttpError(404, 'Pending call session not found');
  if (!sameIndianMobile(record.customerNumber, input.phoneNumber)) throw new HttpError(409, 'Call number does not match this lead. The call was not linked.');
  const callStartedAt = new Date(input.callStartedAt);
  const initiatedAt = record.callInitiatedAt?.getTime();
  if (!initiatedAt || callStartedAt.getTime() < initiatedAt - 15000 || callStartedAt.getTime() > initiatedAt + 5 * 60 * 1000) {
    throw new HttpError(409, 'Call timestamp does not match the pending call session. The call was not linked.');
  }
  const duplicate = await CallRecord.findOne({ nativeCallEntryKey: input.nativeCallEntryKey }).select('callSessionId');
  if (duplicate && duplicate.callSessionId !== record.callSessionId) throw new HttpError(409, 'This Android call-log entry was already synchronized.');
  if (record.syncStatus !== 'pending_call') {
    if (record.nativeCallEntryKey === input.nativeCallEntryKey) return res.json({ ok: true, call: record, alreadySynced: true });
    throw new HttpError(409, 'This call session has already been synchronized.');
  }
  const settings = await getSettings();
  record.nativeCallLogId = input.nativeCallLogId;
  record.nativeCallEntryKey = input.nativeCallEntryKey;
  record.nativeDeviceId = input.nativeDeviceId;
  record.phoneAccountId = input.phoneAccountId || null;
  record.callStartTime = callStartedAt;
  record.callEndTime = input.durationSeconds > 0 ? new Date(callStartedAt.getTime() + input.durationSeconds * 1000) : null;
  record.callDate = localDateKey(callStartedAt, settings.timezone);
  record.callDurationSeconds = input.durationSeconds;
  record.callStatus = input.durationSeconds > 0 ? 'Connected' : 'Unknown';
  record.callSource = 'android-call-log';
  record.syncStatus = 'awaiting_disposition';
  await record.save();
  res.json({ ok: true, call: record });
}));

// Save a call only after a BDE disposition is submitted. Web duration is never inferred.
r.post('/my/leads/:leadId/calls', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  if (!isId(req.params.leadId)) throw new HttpError(404, 'Lead not found');
  const input = z.object({
    callStatus: z.enum(['Connected', 'Not Answered', 'Busy', 'Missed', 'Unknown', 'Manual']).default('Manual'),
    callSource: z.enum(['web-manual', 'android-call-log']).default('web-manual'),
    callStartTime: z.string().datetime({ offset: true }).or(z.literal('')).optional(),
    callEndTime: z.string().datetime({ offset: true }).or(z.literal('')).optional(),
    callDurationSeconds: z.number().int().min(0).max(86400).nullable().optional(),
    callSessionId: z.string().uuid().optional(),
    disposition: z.string().trim().min(1).max(100),
    remarks: z.string().trim().max(2000).default(''),
    followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).default(''),
    followUpTime: z.string().regex(/^\d{2}:\d{2}$/).or(z.literal('')).default(''),
    nextAction: z.string().trim().max(200).default(''),
  }).strict().parse(req.body);
  const lead = await CallingLead.findOne({ _id: req.params.leadId, assignedBDE: req.user._id, ...scope(req) });
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  const settings = await getSettings();
  const callDate = localDateKey(new Date(), settings.timezone);
  let record;
  if (input.callSessionId) {
    record = await CallRecord.findOne({ callSessionId: input.callSessionId, leadId: lead._id, bdeId: req.user._id, ...scope(req) });
    if (!record) throw new HttpError(404, 'Pending call session not found');
    if (record.syncStatus === 'pending_call') {
      record.callStartTime = input.callStartTime ? new Date(input.callStartTime) : null;
      record.callEndTime = input.callEndTime ? new Date(input.callEndTime) : null;
      record.callDurationSeconds = input.callStatus === 'Connected' ? (input.callDurationSeconds ?? null) : 0;
      record.callStatus = input.callStatus;
      record.callSource = 'web-manual';
    }
    record.syncStatus = 'complete';
    record.disposition = input.disposition;
    record.remarks = input.remarks;
    record.followUpDate = input.followUpDate || null;
    record.followUpTime = input.followUpTime || null;
    record.nextAction = input.nextAction;
    await record.save();
  } else {
    record = await CallRecord.create({
      leadId: lead._id,
      campaignId: lead.campaignId,
      branchId: lead.branchId,
      bdeId: req.user._id,
      customerName: lead.customerName,
      customerNumber: lead.mobileNumber,
      callDate,
      callStartTime: input.callStartTime ? new Date(input.callStartTime) : null,
      callEndTime: input.callEndTime ? new Date(input.callEndTime) : null,
      callDurationSeconds: input.callStatus === 'Connected' ? (input.callDurationSeconds ?? null) : 0,
      callStatus: input.callStatus,
      callSource: input.callSource,
      disposition: input.disposition,
      remarks: input.remarks,
      followUpDate: input.followUpDate || null,
      followUpTime: input.followUpTime || null,
      nextAction: input.nextAction,
    });
  }
  lead.leadStatus = input.disposition;
  lead.nextFollowUpAt = input.followUpDate && input.followUpTime
    ? new Date(`${input.followUpDate}T${input.followUpTime}:00+05:30`)
    : input.followUpDate ? new Date(`${input.followUpDate}T23:59:59+05:30`) : null;
  await lead.save();
  audit(req, 'calling_call_save', String(lead._id), { disposition: input.disposition, callStatus: input.callStatus });
  res.status(201).json({ ok: true, call: record });
}));

r.get('/my/calls', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 25));
  const q = { bdeId: req.user._id, ...scope(req), syncStatus: { $ne: 'pending_call' } };
  if (req.query.from) q.callDate = { $gte: dateKey(String(req.query.from)) };
  if (req.query.to) q.callDate = { ...(q.callDate || {}), $lte: dateKey(String(req.query.to)) };
  if (req.query.campaignId && isId(String(req.query.campaignId))) q.campaignId = req.query.campaignId;
  if (req.query.disposition) q.disposition = String(req.query.disposition);
  if (req.query.search) {
    const rx = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ customerName: rx }, { customerNumber: rx }, { remarks: rx }];
  }
  const [items, total] = await Promise.all([
    CallRecord.find(q).populate('campaignId', 'campaignName').sort({ callDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    CallRecord.countDocuments(q),
  ]);
  res.json({ ok: true, items, total, page, limit });
}));

r.get('/my/follow-ups', wrap(async (req, res) => {
  if (req.user.role !== 'employee') throw new HttpError(403, 'BDE access required');
  const settings = await getSettings();
  const today = localDateKey(new Date(), settings.timezone);
  const leads = await CallingLead.find({
    assignedBDE: req.user._id,
    ...scope(req),
    nextFollowUpAt: { $ne: null },
  }).populate('campaignId', 'campaignName').sort({ nextFollowUpAt: 1 }).lean();
  res.json({
    ok: true,
    today: leads.filter((lead) => lead.nextFollowUpAt && localDateKey(lead.nextFollowUpAt, settings.timezone) === today),
    upcoming: leads.filter((lead) => lead.nextFollowUpAt && localDateKey(lead.nextFollowUpAt, settings.timezone) > today),
    overdue: leads.filter((lead) => lead.nextFollowUpAt && localDateKey(lead.nextFollowUpAt, settings.timezone) < today),
  });
}));

// Admin reports
r.get('/reports', requireAdminPage('calling-reports'), wrap(async (req, res) => {
  const q = { ...scope(req) };
  if (req.query.from) q.callDate = { $gte: dateKey(String(req.query.from)) };
  if (req.query.to) q.callDate = { ...(q.callDate || {}), $lte: dateKey(String(req.query.to)) };
  if (req.query.campaignId && isId(String(req.query.campaignId))) q.campaignId = req.query.campaignId;
  if (req.query.bdeId && isId(String(req.query.bdeId))) q.bdeId = req.query.bdeId;

  q.syncStatus = { $ne: 'pending_call' };
  const [campaigns, leads, calls] = await Promise.all([
    Campaign.countDocuments(scope(req)),
    CallingLead.countDocuments(scope(req)),
    CallRecord.find(q).populate('bdeId', 'name employeeId').populate('campaignId', 'campaignName').lean(),
  ]);
  const assignmentCounts = await CallingLead.aggregate([
    { $match: { ...scope(req), assignedBDE: { $ne: null } } },
    { $group: { _id: { bde: '$assignedBDE', campaign: '$campaignId' }, count: { $sum: 1 } } },
  ]);
  const assignmentCountMap = new Map(assignmentCounts.map((row) => [String(row._id.bde) + ':' + String(row._id.campaign), row.count]));
  const answered = calls.filter((call) => call.callStatus === 'Connected').length;
  const unanswered = calls.length - answered;
  const talkSeconds = calls.reduce((sum, call) => sum + (Number(call.callDurationSeconds) || 0), 0);
  const groups = new Map();
  for (const call of calls) {
    const bde = call.bdeId;
    if (!bde) continue;
    const campaignId = String(call.campaignId?._id || '');
    const key = `${String(bde._id)}:${campaignId}`;
    if (!groups.has(key)) groups.set(key, { bdeKey: key, bdeId: bde.employeeId, bdeName: bde.name, campaignId: String(call.campaignId?._id || ''), campaignName: call.campaignId?.campaignName || '', totalCalls: 0, answeredCalls: 0, unansweredCalls: 0, talkSeconds: 0, interested: 0, notInterested: 0, followUps: 0, converted: 0 });
    const row = groups.get(key);
    row.totalCalls++;
    if (call.callStatus === 'Connected') row.answeredCalls++; else row.unansweredCalls++;
    row.talkSeconds += Number(call.callDurationSeconds) || 0;
    if (call.disposition === 'Interested') row.interested++;
    if (call.disposition === 'Not Interested') row.notInterested++;
    if (call.disposition === 'Call Back' || call.disposition === 'Follow-up Required') row.followUps++;
    if (call.disposition === 'Converted') row.converted++;
  }
  const rows = [...groups.values()].map((row) => ({
    ...row,
    assignedLeads: assignmentCountMap.get(String(row.bdeKey)) || 0,
    averageDurationSeconds: row.answeredCalls ? Math.round(row.talkSeconds / row.answeredCalls) : 0,
  }));
  res.json({
    ok: true,
    summary: { totalCampaigns: campaigns, totalLeads: leads, totalCalls: calls.length, answeredCalls: answered, unansweredCalls: unanswered, totalTalkTimeSeconds: talkSeconds },
    rows,
    history: calls,
  });
}));

export default r;
