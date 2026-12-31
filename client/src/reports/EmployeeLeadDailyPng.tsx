import { forwardRef } from 'react';
import { fmtDate, inr, nowStamp } from '../utils/format';

type EmployeeRow = {
  employeeId: string;
  name: string;
  leads: number;
  payments: number;
};

const EmployeeLeadDailyPng = forwardRef<HTMLDivElement, {
  date: string;
  employees: EmployeeRow[];
}>(({ date, employees }, ref) => {
  const totalLeads = employees.reduce((total, employee) => total + employee.leads, 0);
  const totalPayment = employees.reduce((total, employee) => total + employee.payments, 0);
  const cell: React.CSSProperties = {
    border: '1px solid #cfd6e4',
    padding: '10px 12px',
    fontSize: 14,
    textAlign: 'left',
  };
  return <div ref={ref} style={{ width: 800, background: '#fff', fontFamily: 'Arial, sans-serif', color: '#1b2437', padding: 18 }}>
    <header style={{ background: '#9f1239', color: '#fff', padding: '18px 20px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>GROWTHORA · EMPLOYEE LEADS</div>
      <div style={{ marginTop: 4, fontSize: 23, fontWeight: 800 }}>DAILY LEADS &amp; PAYMENT REPORT</div>
      <div style={{ marginTop: 5, fontSize: 12 }}>DATE: {fmtDate(date)}</div>
    </header>
    <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
      {[['TOTAL LEADS', totalLeads], ['TOTAL PAYMENT', inr(totalPayment)]].map(([label, value]) => <div key={String(label)} style={{ flex: 1, border: '1px solid #cfd6e4', borderRadius: 6, padding: '9px 10px', background: '#f8fafc' }}>
        <div style={{ color: '#64748b', fontSize: 10, fontWeight: 700 }}>{label}</div>
        <div style={{ marginTop: 3, color: '#9f1239', fontSize: 19, fontWeight: 800 }}>{value}</div>
      </div>)}
    </div>
    <table style={{ width: '100%', marginTop: 14, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>
        {['Name', 'Leads', 'Payment'].map((heading) => <th key={heading} style={{ ...cell, fontWeight: 800 }}>{heading}</th>)}
      </tr></thead>
      <tbody>{employees.map((employee, index) => <tr key={employee.employeeId} style={{ background: index % 2 ? '#f8fafc' : '#fff' }}>
        <td style={{ ...cell, fontWeight: 700 }}>{employee.name}</td>
        <td style={cell}>{employee.leads}</td>
        <td style={cell}>{inr(employee.payments)}</td>
      </tr>)}
        {!employees.length && <tr><td colSpan={3} style={{ ...cell, textAlign: 'center', color: '#64748b' }}>NO EMPLOYEES FOUND.</td></tr>}
      </tbody>
      {!!employees.length && <tfoot><tr style={{ background: '#dfe6f3', fontWeight: 800 }}>
        <td style={cell}>Total</td>
        <td style={cell}>{totalLeads}</td>
        <td style={cell}>{inr(totalPayment)}</td>
      </tr></tfoot>}
    </table>
    <footer style={{ padding: '12px 2px 0', color: '#64748b', fontSize: 11 }}>Leads count submitted lead forms; payments are employee-reported for the selected date · Generated {nowStamp()} (IST)</footer>
  </div>;
});

export default EmployeeLeadDailyPng;
