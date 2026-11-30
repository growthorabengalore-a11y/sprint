import test from 'node:test';
import assert from 'node:assert/strict';
import { isEmployeeLeadUpdateEditable } from '../routes/employeeLeadUpdates.js';

const now = new Date('2026-11-24T12:00:00.000Z');
const update = { dateKey: '2026-11-24', createdAt: new Date('2026-11-24T11:00:01.000Z') };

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
