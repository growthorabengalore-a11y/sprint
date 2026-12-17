import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { GreaterRewardsTeam } from '../models/GreaterRewardsTeam.js';
import { audit } from '../models/AuditLog.js';
import { HttpError, requireAuth, requireAdminPage, wrap } from '../middleware/auth.js';
import { getSettings } from '../services/settings.js';
import { isValidDateKey, localDateKey } from '../utils/time.js';

const r = Router();
const teamScope = (req) => ({ branchId: req.user.branchId || null });
const idParam = (value) => {
  if (!mongoose.isValidObjectId(value)) throw new HttpError(404, 'Team or member not found');
  return value;
};
const exactDate = (value, message) => z.string().refine(
  (date) => isValidDateKey(date) && new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date,
  message,
).parse(value);
const teamInput = z.object({
  teamName: z.string().trim().min(1).max(100),
  weeklyTarget: z.number().finite().min(0.01).max(1000000000),
}).strict();
const targetForTeamName = (teamName) => {
  const normalized = teamName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized === 'manager' || normalized === 'managers') return 300000;
  if (normalized === 'team leader' || normalized === 'team leaders') return 200000;
  return null;
};
const memberInput = z.object({
  name: z.string().trim().min(1).max(100),
  designation: z.string().trim().min(1).max(100),
}).strict();
const paymentInput = z.object({
  amount: z.number().finite().min(0.01).max(1000000000),
}).strict();
const memberTargetInput = z.object({
  weeklyTarget: z.number().finite().min(0.01).max(1000000000),
}).strict();

async function findTeam(req, id) {
  const team = await GreaterRewardsTeam.findOne({ _id: idParam(id), ...teamScope(req) });
  if (!team) throw new HttpError(404, 'Team not found');
  return team;
}

export function safeTeam(team, from, to) {
  const weeklyTarget = targetForTeamName(team.teamName) ?? team.weeklyTarget;
  const mondayOf = (dateKey) => {
    const date = new Date(`${dateKey}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    return date;
  };
  const weekStartKey = to ? mondayOf(to).toISOString().slice(0, 10) : null;
  const monthStartKey = to ? `${to.slice(0, 7)}-01` : null;
  const members = team.members.map((member) => {
    const memberWeeklyTarget = member.weeklyTarget ?? weeklyTarget;
    const payments = member.payments.filter((payment) => (!from || payment.dateKey >= from) && (!to || payment.dateKey <= to));
    const archivedPayments = monthStartKey
      ? member.payments.filter((payment) => payment.dateKey >= monthStartKey && payment.dateKey <= to)
      : payments;
    const archived = archivedPayments.reduce((total, payment) => total + payment.amount, 0);
    const weeklyArchived = weekStartKey
      ? payments.filter((payment) => payment.dateKey >= weekStartKey).reduce((total, payment) => total + payment.amount, 0)
      : 0;
    return {
      id: String(member._id),
      name: member.name,
      designation: member.designation,
      weeklyTarget: memberWeeklyTarget,
      weeklyArchived,
      targetForPeriod: from && to ? memberWeeklyTarget * 4 : null,
      archived,
      performance: from && to && memberWeeklyTarget ? Math.min(archived / (memberWeeklyTarget * 4) * 100, 100) : null,
      payments: payments.map((payment) => ({ id: String(payment._id), amount: payment.amount, dateKey: payment.dateKey, createdAt: payment.createdAt })),
    };
  });
  const weeklyArchived = members.reduce((total, member) => total + member.weeklyArchived, 0);
  const archived = members.reduce((total, member) => total + member.archived, 0);
  const targetForPeriod = from && to ? members.reduce((total, member) => total + member.targetForPeriod, 0) : null;
  return {
    id: String(team._id),
    teamName: team.teamName,
    weeklyTarget,
    targetForPeriod,
    weeklyArchived,
    archived,
    performance: targetForPeriod ? Math.min(archived / targetForPeriod * 100, 100) : null,
    members,
    createdAt: team.createdAt,
  };
}

r.use(requireAuth, requireAdminPage('greater-rewards'));

r.get('/', wrap(async (req, res) => {
  const from = req.query.from ? exactDate(req.query.from, 'Enter a valid From date') : null;
  const to = req.query.to ? exactDate(req.query.to, 'Enter a valid To date') : null;
  if (from && to && from > to) throw new HttpError(400, 'From date must be on or before To date');
  const teams = await GreaterRewardsTeam.find(teamScope(req)).sort({ teamName: 1 }).lean();
  res.json({ ok: true, items: teams.map((team) => safeTeam(team, from, to)) });
}));

r.post('/', wrap(async (req, res) => {
  const input = teamInput.parse(req.body);
  const weeklyTarget = targetForTeamName(input.teamName) ?? input.weeklyTarget;
  const team = await GreaterRewardsTeam.create({
    ...teamScope(req),
    branchName: req.user.branchName || null,
    ...input,
    weeklyTarget,
  });
  audit(req, 'greater_rewards_team_create', String(team._id), { teamName: team.teamName, weeklyTarget: team.weeklyTarget });
  res.status(201).json({ ok: true, team: safeTeam(team, null, null) });
}));

r.put('/:id', wrap(async (req, res) => {
  const input = teamInput.parse(req.body);
  const team = await findTeam(req, req.params.id);
  team.teamName = input.teamName;
  team.weeklyTarget = targetForTeamName(input.teamName) ?? input.weeklyTarget;
  await team.save();
  audit(req, 'greater_rewards_team_update', String(team._id), { teamName: team.teamName, weeklyTarget: team.weeklyTarget });
  res.json({ ok: true, team: safeTeam(team, null, null) });
}));

r.delete('/:id', wrap(async (req, res) => {
  const team = await GreaterRewardsTeam.findOneAndDelete({ _id: idParam(req.params.id), ...teamScope(req) });
  if (!team) throw new HttpError(404, 'Team not found');
  audit(req, 'greater_rewards_team_delete', String(team._id), { teamName: team.teamName, memberCount: team.members.length });
  res.json({ ok: true });
}));

r.post('/:id/members', wrap(async (req, res) => {
  const input = memberInput.parse(req.body);
  const team = await findTeam(req, req.params.id);
  team.members.push({ ...input, weeklyTarget: targetForTeamName(team.teamName) ?? team.weeklyTarget });
  await team.save();
  const member = team.members[team.members.length - 1];
  audit(req, 'greater_rewards_member_create', String(team._id), { memberId: String(member._id), name: member.name });
  res.status(201).json({ ok: true, team: safeTeam(team, null, null) });
}));

r.put('/:id/members/:memberId', wrap(async (req, res) => {
  const input = memberInput.parse(req.body);
  const team = await findTeam(req, req.params.id);
  const member = team.members.id(idParam(req.params.memberId));
  if (!member) throw new HttpError(404, 'Member not found');
  member.name = input.name;
  member.designation = input.designation;
  await team.save();
  audit(req, 'greater_rewards_member_update', String(team._id), { memberId: String(member._id), name: member.name });
  res.json({ ok: true, team: safeTeam(team, null, null) });
}));

r.put('/:id/members/:memberId/target', wrap(async (req, res) => {
  const input = memberTargetInput.parse(req.body);
  const team = await findTeam(req, req.params.id);
  const member = team.members.id(idParam(req.params.memberId));
  if (!member) throw new HttpError(404, 'Member not found');
  member.weeklyTarget = input.weeklyTarget;
  await team.save();
  audit(req, 'greater_rewards_member_target_update', String(team._id), {
    memberId: String(member._id),
    name: member.name,
    weeklyTarget: member.weeklyTarget,
  });
  res.json({ ok: true, team: safeTeam(team, null, null) });
}));

r.delete('/:id/members/:memberId', wrap(async (req, res) => {
  const team = await findTeam(req, req.params.id);
  const member = team.members.id(idParam(req.params.memberId));
  if (!member) throw new HttpError(404, 'Member not found');
  const memberId = String(member._id);
  const name = member.name;
  member.deleteOne();
  await team.save();
  audit(req, 'greater_rewards_member_delete', String(team._id), { memberId, name });
  res.json({ ok: true });
}));

r.post('/:id/members/:memberId/payments', wrap(async (req, res) => {
  const input = paymentInput.parse(req.body);
  const team = await findTeam(req, req.params.id);
  const member = team.members.id(idParam(req.params.memberId));
  if (!member) throw new HttpError(404, 'Member not found');
  const settings = await getSettings();
  const dateKey = localDateKey(new Date(), settings.timezone);
  member.payments.push({ amount: input.amount, dateKey });
  await team.save();
  audit(req, 'greater_rewards_payment_add', String(team._id), { memberId: String(member._id), dateKey, amount: input.amount });
  res.status(201).json({ ok: true, team: safeTeam(team, null, null) });
}));

r.put('/:id/members/:memberId/payments/:paymentId', wrap(async (req, res) => {
  const input = paymentInput.parse(req.body);
  const team = await findTeam(req, req.params.id);
  const member = team.members.id(idParam(req.params.memberId));
  if (!member) throw new HttpError(404, 'Member not found');
  const payment = member.payments.id(idParam(req.params.paymentId));
  if (!payment) throw new HttpError(404, 'Payment not found');
  const previousAmount = payment.amount;
  payment.amount = input.amount;
  await team.save();
  audit(req, 'greater_rewards_payment_update', String(team._id), {
    memberId: String(member._id),
    paymentId: String(payment._id),
    dateKey: payment.dateKey,
    previousAmount,
    amount: input.amount,
  });
  res.json({ ok: true, team: safeTeam(team, null, null) });
}));

r.delete('/:id/members/:memberId/payments/:paymentId', wrap(async (req, res) => {
  const team = await findTeam(req, req.params.id);
  const member = team.members.id(idParam(req.params.memberId));
  if (!member) throw new HttpError(404, 'Member not found');
  const payment = member.payments.id(idParam(req.params.paymentId));
  if (!payment) throw new HttpError(404, 'Payment not found');
  const paymentId = String(payment._id);
  const { amount, dateKey } = payment;
  payment.deleteOne();
  await team.save();
  audit(req, 'greater_rewards_payment_delete', String(team._id), {
    memberId: String(member._id),
    paymentId,
    dateKey,
    amount,
  });
  res.json({ ok: true, team: safeTeam(team, null, null) });
}));

export default r;
