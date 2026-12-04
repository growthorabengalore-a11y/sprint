import { forwardRef } from 'react';
import { fmtDate, inr, nowStamp } from '../utils/format';

type Member = {
  id: string;
  name: string;
  designation: string;
  weeklyTarget: number;
  weeklyArchived: number;
  targetForPeriod: number | null;
  archived: number;
  performance: number | null;
};
type Team = {
  teamName: string;
  weeklyTarget: number;
  targetForPeriod: number | null;
  weeklyArchived: number;
  archived: number;
  performance: number | null;
  members: Member[];
};
const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '9px 10px', fontSize: 13, textAlign: 'left', verticalAlign: 'top' };

const GreaterRewardsPng = forwardRef<HTMLDivElement, { team: Team; from: string; to: string }>(({ team, from, to }, ref) => {
  const totalTarget = team.members.reduce((total, member) => total + (member.targetForPeriod || 0), 0);
  const totalArchived = team.members.reduce((total, member) => total + member.archived, 0);
  const totalWeeklyArchived = team.members.reduce((total, member) => total + member.weeklyArchived, 0);
  const overallPerformance = totalTarget ? Math.min(totalArchived / totalTarget * 100, 100) : null;

  return (
  <div ref={ref} style={{ width: 1000, background: '#fff', fontFamily: 'Arial, sans-serif', color: '#1b2437', padding: 20 }}>
    <header style={{ background: '#9f1239', color: '#fff', padding: '16px 20px' }}>
      <div style={{ fontSize: 12, fontWeight: 700 }}>GROWTHORA · GREATER REWARDS PLAN</div>
      <div style={{ marginTop: 4, fontSize: 25, fontWeight: 800 }}>{team.teamName}</div>
      <div style={{ marginTop: 5, fontSize: 13 }}>Period: {fmtDate(from)} – {fmtDate(to)}</div>
    </header>
    <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
      {[
        ['Team default weekly target', inr(team.weeklyTarget)],
        ['Weekly archived', inr(totalWeeklyArchived)],
        ['Total target', inr(totalTarget)],
        ['Total archived', inr(totalArchived)],
        ['Overall achievement', overallPerformance == null ? '—' : `${overallPerformance.toFixed(2)}%`],
      ].map(([label, value]) => <div key={label} style={{ flex: 1, border: '1px solid #cfd6e4', borderRadius: 6, padding: '10px 12px', background: '#f8fafc' }}>
        <div style={{ color: '#64748b', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
        <div style={{ marginTop: 5, color: '#9f1239', fontSize: 21, fontWeight: 800 }}>{value}</div>
      </div>)}
    </div>
    <table style={{ width: '100%', marginTop: 16, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#f1f5f9' }}>{['Leader Name', 'Designation', 'Weekly Target', 'Weekly Archived', 'Total Target', 'Total Archived', 'Overall Achievement'].map((heading) => <th key={heading} style={cell}>{heading}</th>)}</tr></thead>
      <tbody>{team.members.map((member) => <tr key={member.id}>
        <td style={{ ...cell, fontWeight: 700 }}>{member.name}</td>
        <td style={cell}>{member.designation}</td>
        <td style={cell}>{inr(member.weeklyTarget)}</td>
        <td style={cell}>{inr(member.weeklyArchived)}</td>
        <td style={cell}>{inr(member.targetForPeriod)}</td>
        <td style={cell}>{inr(member.archived)}</td>
        <td style={{ ...cell, fontWeight: 700 }}>{member.performance == null ? '—' : `${member.performance.toFixed(2)}%`}</td>
      </tr>)}</tbody>
    </table>
    {!team.members.length && <div style={{ padding: 16, textAlign: 'center', color: '#64748b' }}>No members added.</div>}
    <footer style={{ padding: '12px 2px 0', color: '#64748b', fontSize: 11 }}>Generated {nowStamp()} (IST) · Each leader’s total target is the weekly target multiplied by 4 weeks. Archived amounts follow the selected date range. Achievement is capped at 100%.</footer>
  </div>
  );
});

export default GreaterRewardsPng;
