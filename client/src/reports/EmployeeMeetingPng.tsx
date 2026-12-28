import { forwardRef } from 'react';
import { fmtDate, fmtMinutes, nowStamp } from '../utils/format';

type Person = { name: string; employeeId: string };
type Meeting = {
  id: string;
  dateKey: string;
  meetingType: string;
  fromTime: string;
  toTime: string;
  durationMinutes: number;
  companyName: string;
  clientName: string;
  submittedBy: Person | null;
  attendees: Person[];
};
const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '7px 9px', fontSize: 13, verticalAlign: 'top' };

const EmployeeMeetingPng = forwardRef<HTMLDivElement, { from: string; to: string; items: Meeting[] }>(({ from, to, items }, ref) => (
  <div ref={ref} style={{ width: 1400, background: '#fff', fontFamily: 'Inter, Arial, sans-serif', color: '#1b2437' }}>
    <div style={{ background: '#1f3a6e', color: '#fff', padding: '18px 22px' }}>
      <div style={{ fontSize: 24, fontWeight: 800 }}>Employee Time Management — Meeting Report</div>
      <div style={{ fontSize: 14 }}>{fmtDate(from)} to {fmtDate(to)} · {items.length} meetings · Total: {fmtMinutes(items.reduce((sum, item) => sum + item.durationMinutes, 0))}</div>
    </div>
    <table style={{ width: 'calc(100% - 24px)', margin: 12, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>{['Date', 'Meeting type', 'From', 'To', 'Time spent', 'Company', 'Client', 'Submitted by', 'Attended by'].map((heading) => <th key={heading} style={{ ...cell, textAlign: 'left' }}>{heading}</th>)}</tr></thead>
      <tbody>{items.map((item) => <tr key={item.id}>
        <td style={cell}>{fmtDate(item.dateKey)}</td><td style={cell}>{item.meetingType}</td><td style={cell}>{item.fromTime}</td><td style={cell}>{item.toTime}</td>
        <td style={cell}>{fmtMinutes(item.durationMinutes)}</td><td style={cell}>{item.companyName}</td><td style={cell}>{item.clientName}</td>
        <td style={cell}>{item.submittedBy?.name || '—'}{item.submittedBy?.employeeId ? ` (${item.submittedBy.employeeId})` : ''}</td>
        <td style={cell}>{item.attendees.map((person) => `${person.name} (${person.employeeId})`).join(', ') || '—'}</td>
      </tr>)}</tbody>
    </table>
    <div style={{ padding: '4px 14px 12px', fontSize: 12, color: '#667' }}>Generated: {nowStamp()} (IST)</div>
  </div>
));
export default EmployeeMeetingPng;
