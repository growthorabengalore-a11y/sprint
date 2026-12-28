import test from 'node:test';
import assert from 'node:assert/strict';
import { EmployeeMeeting } from '../models/EmployeeMeeting.js';
import { isEmployeeMeetingEditable, isMeetingDateAllowed, meetingDurationMinutes, meetingInput } from '../routes/employeeMeetings.js';

const now = new Date('2026-12-28T10:00:00.000Z');

test('meeting duration is measured in minutes and rejects zero or reversed ranges', () => {
  assert.equal(meetingDurationMinutes('09:15', '10:45'), 90);
  assert.throws(() => meetingDurationMinutes('10:00', '10:00'), /End time must be after start time/);
  assert.throws(() => meetingDurationMinutes('11:00', '10:59'), /End time must be after start time/);
});

test('meeting edits are allowed only during the first hour after submission', () => {
  assert.equal(isEmployeeMeetingEditable({ createdAt: new Date(now.getTime() - 59 * 60 * 1000) }, now), true);
  assert.equal(isEmployeeMeetingEditable({ createdAt: new Date(now.getTime() - 60 * 60 * 1000) }, now), false);
  assert.equal(isEmployeeMeetingEditable({ createdAt: new Date(now.getTime() + 1) }, now), false);
});

test('meeting dates must be valid calendar dates and cannot be in the future', () => {
  assert.equal(isMeetingDateAllowed('2026-12-28', '2026-12-28'), true);
  assert.equal(isMeetingDateAllowed('2026-12-29', '2026-12-28'), false);
  assert.equal(isMeetingDateAllowed('2026-02-30', '2026-12-28'), false);
});

test('meeting input accepts comma-separated attendee names instead of employee IDs', () => {
  const input = {
    dateKey: '2026-12-28',
    meetingType: 'G-Meet',
    fromTime: '09:00',
    toTime: '09:30',
    companyName: 'Example Company',
    clientName: 'Example Client',
    attendeeNames: ['Client Contact', 'Team Lead'],
  };
  assert.deepEqual(meetingInput.parse(input).attendeeNames, input.attendeeNames);
  assert.throws(() => meetingInput.parse({ ...input, attendeeNames: [''] }));
  assert.throws(() => meetingInput.parse({ ...input, attendeeIds: ['507f1f77bcf86cd799439011'] }));
});

test('meeting model requires valid meeting type, company and positive duration', () => {
  const meeting = new EmployeeMeeting({
    submittedBy: '507f1f77bcf86cd799439011',
    attendees: ['507f1f77bcf86cd799439011'],
    attendeeNames: ['Client Contact', 'Team Lead'],
    dateKey: '2026-12-28',
    meetingType: 'G-Meet',
    fromTime: '09:00',
    toTime: '09:30',
    durationMinutes: 30,
    companyName: 'Example Company',
    clientName: 'Example Client',
  });
  assert.equal(meeting.validateSync(), undefined);
  assert.deepEqual(meeting.attendeeNames, ['Client Contact', 'Team Lead']);
  meeting.durationMinutes = 0;
  assert.ok(meeting.validateSync());
});
