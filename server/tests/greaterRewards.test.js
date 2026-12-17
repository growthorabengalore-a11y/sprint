import test from 'node:test';
import assert from 'node:assert/strict';
import { safeTeam } from '../routes/greaterRewards.js';

test('uses month-to-date archived totals while keeping weekly totals in the selected range', () => {
  const team = {
    _id: 'team-id',
    teamName: 'Sales',
    weeklyTarget: 300000,
    members: [{
      _id: 'member-id',
      name: 'Bhargavi',
      designation: 'Leader',
      weeklyTarget: 300000,
      payments: [
        { _id: 'november', amount: 5000, dateKey: '2026-11-30' },
        { _id: 'month-start', amount: 1000, dateKey: '2026-12-01' },
        { _id: 'selected-start', amount: 2000, dateKey: '2026-12-10' },
        { _id: 'today', amount: 3000, dateKey: '2026-12-17' },
        { _id: 'future', amount: 4000, dateKey: '2026-12-18' },
      ],
    }],
  };

  const result = safeTeam(team, '2026-12-10', '2026-12-17');

  assert.equal(result.members[0].targetForPeriod, 1200000);
  assert.equal(result.members[0].archived, 6000);
  assert.equal(result.members[0].weeklyArchived, 3000);
  assert.equal(result.members[0].performance, 0.5);
  assert.deepEqual(result.members[0].payments.map((payment) => payment.id), ['selected-start', 'today']);
});
