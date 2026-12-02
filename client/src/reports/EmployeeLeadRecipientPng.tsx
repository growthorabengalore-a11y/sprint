import { forwardRef } from 'react';
import { fmtDate, nowStamp } from '../utils/format';

type Row = {
  name: string;
  companyName: string;
  phone: string;
  createdAt: string;
};

const submittedAt = (value: string) => new Date(value).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const EmployeeLeadRecipientPng = forwardRef<HTMLDivElement, {
  name: string;
  from: string;
  to: string;
  rows: Row[];
}>(({ name, from, to, rows }, ref) => {
  const cell: React.CSSProperties = {
    border: '1px solid #cfd6e4',
    padding: '10px 12px',
    fontSize: 13,
    textAlign: 'left',
    verticalAlign: 'top',
    overflowWrap: 'anywhere',
  };
  return <div ref={ref} style={{ width: 1100, background: '#fff', fontFamily: 'Arial, sans-serif', color: '#1b2437', padding: 18 }}>
    <header style={{ background: '#9f1239', color: '#fff', padding: '18px 20px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>GROWTHORA · EMPLOYEE LEADS</div>
      <div style={{ marginTop: 4, fontSize: 23, fontWeight: 800 }}>{name} · LEAD REPORT</div>
      <div style={{ marginTop: 5, fontSize: 12 }}>PERIOD: {fmtDate(from)} – {fmtDate(to)} · {rows.length} LEADS</div>
    </header>
    <table style={{ width: '100%', marginTop: 14, borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>
        {['Name', 'Client Company Name', 'Number', 'Date & Time'].map((heading) => <th key={heading} style={{ ...cell, fontWeight: 800 }}>{heading}</th>)}
      </tr></thead>
      <tbody>{rows.map((row, index) => <tr key={`${row.createdAt}-${index}`} style={{ background: index % 2 ? '#f8fafc' : '#fff' }}>
        <td style={{ ...cell, fontWeight: 700 }}>{row.name}</td>
        <td style={cell}>{row.companyName || '—'}</td>
        <td style={cell}>{row.phone || '—'}</td>
        <td style={cell}>{submittedAt(row.createdAt)}</td>
      </tr>)}
        {!rows.length && <tr><td colSpan={4} style={{ ...cell, textAlign: 'center', color: '#64748b' }}>NO LEADS FOUND FOR THIS NAME AND DATE RANGE.</td></tr>}
      </tbody>
    </table>
    <footer style={{ padding: '12px 2px 0', color: '#64748b', fontSize: 11 }}>Generated {nowStamp()} (IST)</footer>
  </div>;
});

export default EmployeeLeadRecipientPng;
