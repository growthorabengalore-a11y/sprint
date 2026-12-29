import { forwardRef } from 'react';
import { fmtDate, fmtMinutes, nowStamp } from '../utils/format';

type Person = { _id?: string; name: string };
type Employee = { id: string; name: string; jobRole: string };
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
  attendees: string[];
};
const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '7px 9px', fontSize: 13, verticalAlign: 'top' };

const EmployeeMeetingPng = forwardRef<HTMLDivElement, { from: string; to: string; employees: Employee[]; items: Meeting[] }>(({ from, to, employees, items }, ref) => {
  const rows = employees.flatMap((employee) => {
    const employeeItems = items.filter((item) => item.submittedBy?._id === employee.id);
    return employeeItems.length
      ? employeeItems.map((item) => ({ employee, item }))
      : [{ employee, item: null }];
  });
  return (
  <div ref={ref} style={{ width: 1400, background: '#fff', fontFamily: 'Inter, Arial, sans-serif', color: '#1b2437' }}>
    <div style={{ background: '#1f3a6e', color: '#fff', padding: '18px 22px' }}>
      <div style={{ fontSize: 24, fontWeight: 800 }}>Employee Time Management — Meeting Report</div>
      <div style={{ fontSize: 14 }}>{fmtDate(from)} to {fmtDate(to)} · {employees.length} BDE/BDM employees · {items.length} meetings · Total: {fmtMinutes(items.reduce((sum, item) => sum + item.durationMinutes, 0))}</div>
    </div>
    <table style={{ width: 'calc(100% - 24px)', margin: 12, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>{['Employee', 'Role', 'Date', 'Meeting type', 'From', 'To', 'Time spent', 'Company', 'Client', 'Attended by'].map((heading) => <th key={heading} style={{ ...cell, textAlign: 'left' }}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map(({ employee, item }, index) => <tr key={item?.id || `${employee.id}-na-${index}`}>
        <td style={cell}>{employee.name}</td><td style={cell}>{employee.jobRole}</td>
        <td style={cell}>{item ? fmtDate(item.dateKey) : 'NA'}</td><td style={cell}>{item?.meetingType || 'NA'}</td>
        <td style={cell}>{item?.fromTime || 'NA'}</td><td style={cell}>{item?.toTime || 'NA'}</td>
        <td style={cell}>{item ? fmtMinutes(item.durationMinutes) : 'NA'}</td>
        <td style={cell}>{item?.companyName || 'NA'}</td><td style={cell}>{item?.clientName || 'NA'}</td>
        <td style={cell}>{item ? item.attendees.join(', ') || '—' : 'NA'}</td>
      </tr>)}</tbody>
    </table>
    <div style={{ padding: '4px 14px 12px', fontSize: 12, color: '#667' }}>Generated: {nowStamp()} (IST)</div>
  </div>
  );
});
export default EmployeeMeetingPng;
