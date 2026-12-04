import test from 'node:test';
import assert from 'node:assert/strict';
import { isEmployeeLeadUpdateEditable, leadEmployeeScope } from '../routes/employeeLeadUpdates.js';
import { EmployeeLeadUpdate } from '../models/EmployeeLeadUpdate.js';

const now = new Date('2026-11-24T12:00:00.000Z');
const update = { dateKey: '2026-11-24', createdAt: new Date('2026-11-24T11:00:01.000Z') };

test('lead management includes legacy employees matched by the assigned branch name', () => {
  assert.deepEqual(leadEmployeeScope({
    user: { role: 'operations', branchId: 'branch-id', branchName: 'North Branch' },
  }), {
    role: 'employee',
    $or: [
      { branchId: 'branch-id' },
      { branchId: null, branchName: 'North Branch' },
    ],
  });
});

test('lead management keeps existing scope when the admin has no assigned branch', () => {
  assert.deepEqual(leadEmployeeScope({ user: { role: 'operations' } }), {
    role: 'employee',
    branchId: { $in: [] },
  });
});

test('employee lead updates are editable before one hour', () => {
  assert.equal(isEmployeeLeadUpdateEditable(update, now), true);
});

test('employee lead updates are not editable at or after one hour', () => {
  assert.equal(isEmployeeLeadUpdateEditable({ ...update, createdAt: new Date('2026-11-24T11:00:00.000Z') }, now), false);
});

test('employee lead updates remain editable within one hour regardless of selected lead date', () => {
  assert.equal(isEmployeeLeadUpdateEditable({ ...update, dateKey: '2026-11-25' }, now), true);
  assert.equal(isEmployeeLeadUpdateEditable({ ...update, createdAt: new Date('2026-11-24T12:00:01.000Z') }, now), false);
});

test('new lead submissions allow an empty payment status and give stored documents Mongo IDs', () => {
  const submission = new EmployeeLeadUpdate({
    employee: '507f1f77bcf86cd799439011',
    dateKey: '2026-11-24',
    leadCount: 1,
    leads: [{
      clientName: 'Example Client',
      phone: '9876543210',
      companyName: 'Example Company',
      companyNameNormalized: 'example company',
      email: 'client@example.com',
      scopeOfWork: 'Consulting',
      paidUpCapital: '100000',
      requirement: 'Business support',
      assignedTo: 'Fazil',
      leadStatus: 'Warm',
      paymentStatus: '',
      remarks: '',
      documents: [],
    }],
  });

  assert.equal(submission.validateSync(), undefined);
  assert.equal(submission.leads[0].clientName, 'Example Client');
  assert.equal(submission.leads[0].documents.length, 0);

  submission.leads[0].documents.push({
    path: 'lead-updates/example.pdf',
    originalName: 'example.pdf',
    mimeType: 'application/pdf',
  });
  const document = submission.leads[0].documents[0];
  document.url = `/lead-updates/${submission._id}/files/${document._id}`;

  assert.match(String(document._id), /^[a-f\d]{24}$/i);
  assert.equal(document.url, `/lead-updates/${submission._id}/files/${document._id}`);
  assert.equal(submission.validateSync(), undefined);
});
