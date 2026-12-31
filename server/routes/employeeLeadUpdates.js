import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import mongoose from 'mongoose';
import multer from 'multer';
import path from 'node:path';
import { z } from 'zod';
import { EmployeeLeadUpdate } from '../models/EmployeeLeadUpdate.js';
import { EmployeeLeadPayment } from '../models/EmployeeLeadPayment.js';
import { Attendance } from '../models/Attendance.js';
import { User } from '../models/User.js';
import { audit } from '../models/AuditLog.js';
import { blockIfMustChange, HttpError, requireAuth, requireRole, requireAdminPage, employeeScope, wrap } from '../middleware/auth.js';
import { uploadRoot } from '../services/faceFiles.js';
import { getSettings } from '../services/settings.js';
import { businessDateKey, isValidDateKey, rangeKeys } from '../utils/time.js';

const r = Router();
const editWindowMs = 60 * 60 * 1000;
export const leadEmployeeScope = (req) => {
  const scope = employeeScope(req);
  if (!req.user?.branchId || !req.user?.branchName) return scope;
  return {
    role: 'employee',
    $or: [
      { branchId: req.user.branchId },
      { branchId: null, branchName: req.user.branchName },
    ],
  };
};
export const isEmployeeLeadUpdateEditable = (update, now) => {
  const age = now.getTime() - new Date(update.createdAt).getTime();
  return age >= 0 && age < editWindowMs;
};
const allowedTypes = new Map([
  ['application/pdf', '.pdf'],
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['application/msword', '.doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => callback(
    allowedTypes.has(file.mimetype) ? null : new HttpError(400, 'Only PNG, JPEG, PDF, DOC, or DOCX files are allowed'),
    allowedTypes.has(file.mimetype),
  ),
});
const uploadDocuments = upload.array('documents', 5);
const normalizedCompanyName = (value) => value.trim().replace(/\s+/g, ' ').toLowerCase();
const validDate = (value) => isValidDateKey(value)
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
const employeeLeadSchema = z.object({
  clientName: z.string().trim().max(100).default(''),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  companyName: z.string().trim().min(1).max(150),
  email: z.string().trim().email().max(200),
  scopeOfWork: z.string().trim().min(1).max(1000),
  paidUpCapital: z.string().trim().min(1).max(100),
  requirement: z.string().trim().min(1).max(2000),
  assignedTo: z.string().trim().min(1).max(100),
  leadStatus: z.enum(['Cold', 'Warm', 'Hot']).default('Warm'),
  paymentStatus: z.string().trim().max(500).default(''),
  remarks: z.string().trim().max(1000).default(''),
}).strict();
const leadSchema = z.object({
  assignedTo: z.string().trim().min(1).max(100),
  leadStatus: z.enum(['Cold', 'Warm', 'Hot']),
  paymentStatus: z.string().trim().min(1).max(500),
}).strict();
const leadInput = z.object({
  dateKey: z.string().refine(validDate, 'Enter a valid lead date'),
  leads: z.array(employeeLeadSchema).length(1),
}).strict();
const adminLegacyLeadInput = z.object({
  leads: z.array(z.object({
    assignedTo: z.string().trim().min(1).max(100),
    leadStatus: z.enum(['Cold', 'Warm', 'Hot']),
    paymentStatus: z.string().trim().min(1).max(500),
    leaderRemarks: z.string().trim().max(500).optional(),
  }).strict()).min(1).max(100),
}).strict();
const leaderRemarksInput = z.object({
  leadIndex: z.number().int().min(0).max(99),
  leaderRemarks: z.string().trim().max(500),
  leadStatus: z.enum(['Cold', 'Warm', 'Hot']).optional(),
  clientName: z.string().trim().max(100).optional(),
}).strict();
const paymentInput = z.object({
  amount: z.number().int().min(1).max(100000000),
  operation: z.enum(['add', 'set']),
}).strict();

export function summarizeEmployeeLeadDaily(employees, updates, payments) {
  const rows = new Map(employees.map((employee) => [String(employee._id), {
    employeeId: employee.employeeId,
    name: employee.name,
    leads: 0,
    payments: 0,
  }]));
  for (const update of updates) {
    const row = rows.get(String(update.employee));
    if (row) row.leads += update.leadCount || update.leads?.length || 1;
  }
  for (const payment of payments) {
    const row = rows.get(String(payment.employee));
    if (row) row.payments += payment.amount || 0;
  }
  return [...rows.values()];
}

function safeUpdate(update, employee, editableUntil = null) {
  const leads = Array.isArray(update.leads) && update.leads.length
    ? update.leads
    : [{
    clientName: update.clientName || '',
    assignedTo: update.assignedTo || '—',
      leadStatus: update.leadStatus || 'Cold',
      paymentStatus: update.paymentStatus || '',
      leaderRemarks: update.leaderRemarks || '',
      legacyCount: update.leadCount,
    }];
  return {
    id: String(update._id),
    employeeId: String(employee._id),
    employeeName: employee.name,
    employeeCode: employee.employeeId,
    dateKey: update.dateKey,
    leadCount: update.leadCount || leads.length,
    editableUntil,
    leads: leads.map((lead) => ({
      clientName: lead.clientName || '',
      assignedTo: lead.assignedTo,
      leadStatus: lead.leadStatus,
      paymentStatus: lead.paymentStatus,
      phone: lead.phone || '',
      companyName: lead.companyName || '',
      email: lead.email || '',
      scopeOfWork: lead.scopeOfWork || '',
      paidUpCapital: lead.paidUpCapital || '',
      requirement: lead.requirement || '',
      remarks: lead.remarks || '',
      leaderRemarks: lead.leaderRemarks || '',
      leadCount: lead.legacyCount || 1,
      documents: (lead.documents || []).map((document) => ({
        id: String(document._id),
        name: document.originalName,
        mimeType: document.mimeType,
        url: document.url || `/lead-updates/${update._id}/files/${document._id}`,
      })),
    })),
    createdAt: update.createdAt,
    updatedAt: update.updatedAt,
  };
}

function parseLeadInput(body) {
  let input;
  try {
    input = JSON.parse(String(body.input || ''));
  } catch {
    throw new HttpError(400, 'Lead details are missing or invalid');
  }
  return leadInput.parse(input);
}

function parseKeepDocumentIds(value) {
  if (value == null || value === '') return [];
  let ids;
  try {
    ids = JSON.parse(String(value));
  } catch {
    throw new HttpError(400, 'Retained document list is invalid');
  }
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
    throw new HttpError(400, 'Retained document list is invalid');
  }
  return ids;
}

function detectDocument(file) {
  const buffer = file.buffer;
  const name = path.basename(file.originalname).toLowerCase();
  if (buffer.subarray(0, 5).toString() === '%PDF-' && file.mimetype === 'application/pdf' && name.endsWith('.pdf')) return '.pdf';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    && file.mimetype === 'image/png' && name.endsWith('.png')) return '.png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    && file.mimetype === 'image/jpeg' && /\.(jpe?g)$/.test(name)) return '.jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
    && file.mimetype === 'application/msword' && name.endsWith('.doc')) return '.doc';
  if (buffer.subarray(0, 2).toString() === 'PK' && file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    && name.endsWith('.docx')) return '.docx';
  throw new HttpError(400, 'Each uploaded file must be a valid PNG, JPEG, PDF, DOC, or DOCX document');
}

async function saveDocuments(files) {
  const directory = path.join(uploadRoot(), 'lead-updates');
  await fs.mkdir(directory, { recursive: true });
  const saved = [];
  try {
    for (const file of files) {
      const extension = detectDocument(file);
      const filename = `${crypto.randomUUID()}${extension}`;
      await fs.writeFile(path.join(directory, filename), file.buffer, { flag: 'wx' });
      saved.push({
        path: `lead-updates/${filename}`,
        originalName: path.basename(file.originalname).replace(/[\\/]/g, '').slice(0, 200),
        mimeType: file.mimetype,
      });
    }
    return saved;
  } catch (error) {
    await removeDocuments(saved);
    throw error;
  }
}

async function removeDocuments(documents) {
  for (const document of documents) {
    const target = path.resolve(uploadRoot(), document.path);
    if (!target.startsWith(`${uploadRoot()}${path.sep}`)) throw new HttpError(400, 'Invalid document path');
    try {
      await fs.unlink(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

async function assertCompanyAvailable(companyName, excludeId) {
  const normalized = normalizedCompanyName(companyName);
  const filter = {
    $or: [
      { 'leads.companyNameNormalized': normalized },
      { 'leads.companyName': { $regex: `^${normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
    ],
  };
  if (excludeId) filter._id = { $ne: excludeId };
  if (await EmployeeLeadUpdate.exists(filter)) throw new HttpError(409, 'This company already has a submitted lead');
}

async function sendLeadDocument(req, res, employeeOnly) {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.fileId)) {
    throw new HttpError(404, 'Document not found');
  }
  let filter = { _id: req.params.id, 'leads.documents._id': req.params.fileId };
  if (employeeOnly) filter.employee = req.user._id;
  else {
    const employees = await User.find(leadEmployeeScope(req)).distinct('_id');
    filter.employee = { $in: employees };
  }
  const update = await EmployeeLeadUpdate.findOne(filter).lean();
  const document = update?.leads?.flatMap((lead) => lead.documents || [])
    .find((item) => String(item._id) === req.params.fileId);
  if (!document) throw new HttpError(404, 'Document not found');
  const root = uploadRoot();
  const target = path.resolve(root, document.path);
  if (!target.startsWith(`${root}${path.sep}`)) throw new HttpError(400, 'Invalid document path');
  res.set('Content-Type', document.mimeType);
  res.set('Content-Disposition', `inline; filename="${encodeURIComponent(document.originalName)}"`);
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(target);
}

async function ensureDocumentUrls(update) {
  let changed = false;
  for (const lead of update.leads || []) {
    for (const document of lead.documents || []) {
      if (!document.url) {
        document.url = `/lead-updates/${update._id}/files/${document._id}`;
        changed = true;
      }
    }
  }
  if (changed) await update.save();
}

r.use(requireAuth, blockIfMustChange);

r.get('/company-availability', requireRole('employee'), wrap(async (req, res) => {
  const companyName = z.string().trim().min(1).max(150).parse(req.query.companyName);
  const normalized = normalizedCompanyName(companyName);
  const excludeId = req.query.excludeId && mongoose.isValidObjectId(req.query.excludeId) ? req.query.excludeId : null;
  const exists = await EmployeeLeadUpdate.exists({ $or: [
    { 'leads.companyNameNormalized': normalized },
    { 'leads.companyName': { $regex: `^${normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
  ], ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
  res.json({ ok: true, available: !exists });
}));

r.get('/my', requireRole('employee'), wrap(async (req, res) => {
  const updates = await EmployeeLeadUpdate.find({ employee: req.user._id }).sort({ createdAt: -1 }).limit(1000);
  const now = new Date();
  const items = [];
  for (const update of updates) {
    await ensureDocumentUrls(update);
    const editableUntil = isEmployeeLeadUpdateEditable(update, now)
      ? new Date(new Date(update.createdAt).getTime() + editWindowMs).toISOString()
      : null;
    items.push(safeUpdate(update, req.user, editableUntil));
  }
  res.json({ ok: true, items });
}));

r.post('/payments', requireRole('employee'), wrap(async (req, res) => {
  const { amount, operation } = paymentInput.parse(req.body);
  const settings = await getSettings();
  const dateKey = businessDateKey(new Date(), settings);
  const filter = { employee: req.user._id, dateKey };
  const update = {
    $setOnInsert: filter,
    ...(operation === 'add' ? { $inc: { amount } } : { $set: { amount } }),
  };
  let payment;
  try {
    payment = await EmployeeLeadPayment.findOneAndUpdate(
      filter,
      update,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: false },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    const retryUpdate = operation === 'add' ? { $inc: { amount } } : { $set: { amount } };
    payment = await EmployeeLeadPayment.findOneAndUpdate(filter, retryUpdate, { new: true, runValidators: true });
  }
  audit(req, 'employee_lead_payment_create', String(payment._id), { dateKey, amount, operation });
  res.status(201).json({ ok: true, dateKey, amount: payment.amount });
}));

r.post('/', requireRole('employee'), uploadDocuments, wrap(async (req, res) => {
  const input = parseLeadInput(req.body);
  const lead = input.leads[0];
  await assertCompanyAvailable(lead.companyName);
  const settings = await getSettings();
  const documents = await saveDocuments(req.files || []);
  let update;
  try {
    update = await EmployeeLeadUpdate.create({
      employee: req.user._id,
      dateKey: input.dateKey || businessDateKey(new Date(), settings),
      leadCount: 1,
      leads: [{
        ...lead,
        companyNameNormalized: normalizedCompanyName(lead.companyName),
        documents,
      }],
    });
    for (const document of update.leads[0].documents) {
      document.url = `/lead-updates/${update._id}/files/${document._id}`;
    }
    await update.save();
  } catch (error) {
    if (update) await update.deleteOne();
    await removeDocuments(documents);
    throw error;
  }
  audit(req, 'employee_lead_update_create', String(update._id), { dateKey: update.dateKey, leadCount: update.leadCount });
  res.status(201).json({ ok: true, item: safeUpdate(update, req.user) });
}));

r.put('/:id', requireRole('employee'), uploadDocuments, wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Lead update not found');
  const input = parseLeadInput(req.body);
  const lead = input.leads[0];
  const update = await findEditableUpdate(req.params.id, req.user._id);
  await assertCompanyAvailable(lead.companyName, update._id);
  const keepDocumentIds = parseKeepDocumentIds(req.body.keepDocumentIds);
  const currentLead = update.leads?.[0];
  const retainedDocuments = (currentLead?.documents || []).filter((document) => keepDocumentIds.includes(String(document._id)));
  if (retainedDocuments.length + (req.files || []).length > 5) throw new HttpError(400, 'You can attach up to five documents');
  const newDocuments = await saveDocuments(req.files || []);
  const removedDocuments = (currentLead?.documents || []).filter((document) => !keepDocumentIds.includes(String(document._id)));
  update.dateKey = input.dateKey;
  update.leadCount = 1;
  update.leads = [{
    ...lead,
    companyNameNormalized: normalizedCompanyName(lead.companyName),
    leaderRemarks: currentLead?.leaderRemarks || '',
    documents: [...retainedDocuments, ...newDocuments],
  }];
  for (const document of update.leads[0].documents) {
    document.url = `/lead-updates/${update._id}/files/${document._id}`;
  }
  update.leaderRemarks = undefined;
  update.assignedTo = undefined;
  update.leadStatus = undefined;
  update.paymentStatus = undefined;
  try {
    await update.save();
  } catch (error) {
    await removeDocuments(newDocuments);
    throw error;
  }
  await removeDocuments(removedDocuments);
  audit(req, 'employee_lead_update_edit', String(update._id), { dateKey: update.dateKey, leadCount: update.leadCount });
  res.json({ ok: true, item: safeUpdate(update, req.user) });
}));

r.delete('/:id', requireRole('employee'), wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Lead update not found');
  const update = await findEditableUpdate(req.params.id, req.user._id);
  await removeDocuments(update.leads?.flatMap((lead) => lead.documents || []) || []);
  await update.deleteOne();
  audit(req, 'employee_lead_update_delete', String(update._id), { dateKey: update.dateKey, leadCount: update.leadCount });
  res.json({ ok: true });
}));

r.get('/:id/files/:fileId', (req, res, next) => {
  if (req.user.role === 'employee') return next();
  return requireAdminPage('leads')(req, res, next);
}, wrap(async (req, res) => {
  await sendLeadDocument(req, res, req.user.role === 'employee');
}));

r.get('/admin/:id/files/:fileId', requireAdminPage('leads'), wrap(async (req, res) => {
  await sendLeadDocument(req, res, false);
}));

r.get('/admin/missing', requireAdminPage('leads'), wrap(async (req, res) => {
  const { from, to } = z.object({
    from: z.string().refine(isValidDateKey, 'Enter a valid start date'),
    to: z.string().refine(isValidDateKey, 'Enter a valid end date'),
  }).parse(req.query);
  if (from > to || rangeKeys(from, to).length > 400) throw new HttpError(400, 'Invalid date range');

  const employees = await User.find({
    ...leadEmployeeScope(req),
    archived: false,
    employeeId: { $nin: ['GROWTHORA282', 'GROWTHORA292'] },
    name: { $nin: [/^RADHA$/i, /^SHRUTHI SHIVAPUJI$/i] },
    $or: [
      { jobRole: /^BDE$/i },
      { jobRole: /^BDM$/i },
      { jobRole: null },
      { jobRole: '' },
    ],
  })
    .select('_id name employeeId')
    .sort({ name: 1 })
    .lean();
  const employeeById = new Map(employees.map((employee) => [String(employee._id), employee]));
  const employeeIds = employees.map((employee) => employee._id);
  const [attendance, submissions] = await Promise.all([
    Attendance.find({
      employee: { $in: employeeIds },
      dateKey: { $gte: from, $lte: to },
      checkIn: { $exists: true, $ne: null },
    }).select('employee dateKey').lean(),
    EmployeeLeadUpdate.find({
      employee: { $in: employeeIds },
      dateKey: { $gte: from, $lte: to },
    }).select('employee dateKey').lean(),
  ]);
  const submitted = new Set(submissions.map((update) => `${update.dateKey}|${update.employee}`));
  const missingByDate = new Map();
  for (const record of attendance) {
    const employee = employeeById.get(String(record.employee));
    if (!employee || submitted.has(`${record.dateKey}|${record.employee}`)) continue;
    const day = missingByDate.get(record.dateKey) || [];
    day.push({ id: String(employee._id), name: employee.name, employeeId: employee.employeeId });
    missingByDate.set(record.dateKey, day);
  }
  const days = [...missingByDate.entries()]
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([dateKey, dayEmployees]) => ({
      dateKey,
      employees: dayEmployees.sort((a, b) => a.name.localeCompare(b.name)),
    }));
  res.json({ ok: true, from, to, days });
}));

r.get('/admin/daily-summary', requireAdminPage('leads'), wrap(async (req, res) => {
  const date = z.string().refine(isValidDateKey, 'Enter a valid date').parse(req.query.date);
  const employees = await User.find({
    ...leadEmployeeScope(req),
    archived: false,
    $and: [{
      $or: [
        { jobRole: /^BDE$/i },
        { jobRole: /^BDM$/i },
        { jobRole: null },
        { jobRole: '' },
      ],
    }],
  }).select('_id name employeeId').sort({ name: 1 }).lean();
  const employeeIds = employees.map((employee) => employee._id);
  const [updates, payments] = await Promise.all([
    EmployeeLeadUpdate.find({
      employee: { $in: employeeIds },
      dateKey: date,
    }).select('employee leadCount leads').lean(),
    EmployeeLeadPayment.find({ employee: { $in: employeeIds }, dateKey: date }).select('employee amount').lean(),
  ]);
  res.json({
    ok: true,
    date,
    employees: summarizeEmployeeLeadDaily(employees, updates, payments),
  });
}));

r.get('/admin/recipients', requireAdminPage('leads'), wrap(async (req, res) => {
  const scopedEmployees = await User.find(leadEmployeeScope(req)).distinct('_id');
  const query = { employee: { $in: scopedEmployees } };
  const [leadRecipients, legacyRecipients] = await Promise.all([
    EmployeeLeadUpdate.distinct('leads.assignedTo', query),
    EmployeeLeadUpdate.distinct('assignedTo', query),
  ]);
  const items = [...new Set([...leadRecipients, ...legacyRecipients]
    .filter((name) => typeof name === 'string')
    .map((name) => name.trim())
    .filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  res.json({ ok: true, items });
}));

r.get('/admin', requireAdminPage('leads'), wrap(async (req, res) => {
  const scopedEmployees = await User.find(leadEmployeeScope(req)).distinct('_id');
  const query = { employee: { $in: scopedEmployees } };
  const from = req.query.from ? z.string().refine(isValidDateKey, 'Enter a valid start date').parse(req.query.from) : null;
  const to = req.query.to ? z.string().refine(isValidDateKey, 'Enter a valid end date').parse(req.query.to) : null;
  if (from && to && from > to) throw new HttpError(400, 'Start date must be on or before end date');
  if (from || to) query.dateKey = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (req.query.employeeId) {
    if (!mongoose.isValidObjectId(req.query.employeeId)) throw new HttpError(400, 'Invalid employee');
    query.employee = scopedEmployees.some((id) => String(id) === String(req.query.employeeId)) ? req.query.employeeId : { $in: [] };
  }
  const updates = await EmployeeLeadUpdate.find(query).sort({ createdAt: -1 }).limit(2000);
  const employeeIds = [...new Set(updates.map((update) => String(update.employee)))];
  const employees = await User.find({ _id: { $in: employeeIds } }).select('_id name employeeId').lean();
  const employeeById = new Map(employees.map((employee) => [String(employee._id), employee]));
  const items = [];
  for (const update of updates) {
    await ensureDocumentUrls(update);
    const employee = employeeById.get(String(update.employee));
    if (employee) items.push(safeUpdate(update, employee));
  }
  res.json({ ok: true, items });
}));

async function findEditableUpdate(id, employeeId) {
  const update = await EmployeeLeadUpdate.findOne({ _id: id, employee: employeeId });
  if (!update) throw new HttpError(404, 'Lead update not found');
  const now = new Date();
  if (!isEmployeeLeadUpdateEditable(update, now)) {
    throw new HttpError(403, 'Lead updates can only be edited or deleted within one hour of submission.');
  }
  return update;
}

r.put('/admin/:id', requireAdminPage('leads'), wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Lead update not found');
  const input = adminLegacyLeadInput.parse(req.body);
  const scopedEmployees = await User.find(leadEmployeeScope(req)).distinct('_id');
  const update = await EmployeeLeadUpdate.findOne({ _id: req.params.id, employee: { $in: scopedEmployees } });
  if (!update) throw new HttpError(404, 'Lead update not found');
  update.leadCount = input.leads.length;
  update.leads = input.leads.map((lead, index) => ({
    ...(update.leads?.[index]?.toObject?.() || update.leads?.[index] || {}),
    ...lead,
    leaderRemarks: lead.leaderRemarks ?? update.leads?.[index]?.leaderRemarks ?? (index === 0 ? update.leaderRemarks : ''),
  }));
  update.leaderRemarks = undefined;
  update.assignedTo = undefined;
  update.leadStatus = undefined;
  update.paymentStatus = undefined;
  await update.save();
  const employee = await User.findById(update.employee).select('_id name employeeId').lean();
  if (!employee) throw new HttpError(404, 'Employee not found');
  audit(req, 'employee_lead_update_admin_edit', String(update._id), { employeeId: employee.employeeId, dateKey: update.dateKey });
  res.json({ ok: true, item: safeUpdate(update, employee) });
}));

r.put('/admin/:id/remarks', requireAdminPage('leads'), wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Lead update not found');
  const input = leaderRemarksInput.parse(req.body);
  const scopedEmployees = await User.find(leadEmployeeScope(req)).distinct('_id');
  const update = await EmployeeLeadUpdate.findOne({ _id: req.params.id, employee: { $in: scopedEmployees } });
  if (!update) throw new HttpError(404, 'Lead update not found');
  if (Array.isArray(update.leads) && update.leads.length) {
    if (input.leadIndex >= update.leads.length) throw new HttpError(400, 'Lead not found in this update');
    update.leads[input.leadIndex].leaderRemarks = input.leaderRemarks;
    if (input.leadStatus) update.leads[input.leadIndex].leadStatus = input.leadStatus;
    if (input.clientName !== undefined) update.leads[input.leadIndex].clientName = input.clientName;
  } else {
    if (input.leadIndex !== 0) throw new HttpError(400, 'Lead not found in this update');
    update.leaderRemarks = input.leaderRemarks;
    if (input.leadStatus) update.leadStatus = input.leadStatus;
    if (input.clientName !== undefined) update.clientName = input.clientName;
  }
  await update.save();
  audit(req, 'employee_lead_update_admin_status_remarks', String(update._id), {
    leadIndex: input.leadIndex,
    leadStatus: input.leadStatus,
  });
  res.json({ ok: true, leaderRemarks: input.leaderRemarks, leadStatus: input.leadStatus });
}));

export default r;
