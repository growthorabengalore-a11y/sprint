import { forwardRef } from 'react';
import { fmtDate, nowStamp } from '../utils/format';

export type EmployeeLeadUpdatesReportRow = {
  id: string;
  employeeName: string;
  employeeCode: string;
  dateKey: string;
  leadCount: number;
  leads: {
    clientName: string;
    phone: string;
    companyName: string;
    email: string;
    scopeOfWork: string;
    paidUpCapital: string;
    requirement: string;
    assignedTo: string;
    leadStatus?: string;
    paymentStatus?: string;
    remarks: string;
    documents: { id: string; name: string; mimeType: string; url: string }[];
    leadCount?: number;
  }[];
  createdAt: string;
};

const upper = (value: string | number | undefined) => String(value ?? '—').toLocaleUpperCase();
const cell: React.CSSProperties = {
  border: '1px solid #cfd6e4', padding: '7px 8px', fontSize: 11,
  textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere',
};

const EmployeeLeadUpdatesPng = forwardRef<HTMLDivElement, {
  from: string;
  to: string;
  items: EmployeeLeadUpdatesReportRow[];
  name?: string;
}>(({ from, to, items, name }, ref) => {
  const grouped = items.reduce((groups, item) => {
    const key = item.employeeCode || item.employeeName;
    const group = groups.get(key) || { name: item.employeeName, code: item.employeeCode, leads: [] as { item: EmployeeLeadUpdatesReportRow; lead: EmployeeLeadUpdatesReportRow['leads'][number] }[] };
    item.leads.forEach((lead) => group.leads.push({ item, lead }));
    groups.set(key, group);
    return groups;
  }, new Map<string, { name: string; code: string; leads: { item: EmployeeLeadUpdatesReportRow; lead: EmployeeLeadUpdatesReportRow['leads'][number] }[] }>());
  const employees = [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name));
  const totalLeads = employees.reduce((total, employee) => total + employee.leads.reduce((count, row) => count + (row.lead.leadCount || 1), 0), 0);

  return (
    <div ref={ref} style={{ width: 1600, background: '#fff', fontFamily: 'Arial, sans-serif', color: '#1b2437', padding: 18 }}>
      <header style={{ background: '#9f1239', color: '#fff', padding: '16px 20px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>GROWTHORA · EMPLOYEE LEADS</div>
        <div style={{ marginTop: 4, fontSize: 23, fontWeight: 800 }}>{name ? `${upper(name)} · LEAD REPORT` : 'EMPLOYEE LEADS REPORT'}</div>
        <div style={{ marginTop: 5, fontSize: 12 }}>PERIOD: {from && to ? `${upper(fmtDate(from))} – ${upper(fmtDate(to))}` : 'ALL SUBMITTED DATES'} · GENERATED {nowStamp()} (IST)</div>
      </header>
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        {[['EMPLOYEES', employees.length], ['TOTAL LEADS', totalLeads]].map(([label, value]) => <div key={String(label)} style={{ flex: 1, border: '1px solid #cfd6e4', borderRadius: 6, padding: '9px 10px', background: '#f8fafc' }}>
          <div style={{ color: '#64748b', fontSize: 10, fontWeight: 700 }}>{label}</div><div style={{ marginTop: 3, color: '#9f1239', fontSize: 19, fontWeight: 800 }}>{value}</div>
        </div>)}
      </div>
      {employees.map((employee) => {
        const employeeLeadCount = employee.leads.reduce((count, row) => count + (row.lead.leadCount || 1), 0);
        return <section key={employee.code || employee.name} style={{ marginTop: 14, pageBreakInside: 'avoid' }}>
          <div style={{ background: '#f1f5f9', padding: '8px 10px', fontSize: 14, fontWeight: 800 }}>
            {upper(employee.name)} · {employeeLeadCount} TOTAL LEADS
          </div>
          <table style={{ width: '100%', marginTop: 4, borderCollapse: 'collapse', tableLayout: 'fixed' }}>
            <thead><tr style={{ background: '#f8fafc' }}>
              {['DATE', 'LEADS SHARED BY', 'CLIENT NAME', 'PHONE', 'COMPANY', 'EMAIL', 'SCOPE OF WORK', 'PAID-UP CAPITAL', 'REQUIREMENT', 'LEADS SHARED TO', 'REMARKS', 'DOCUMENTS'].map((heading) => <th key={heading} style={cell}>{heading}</th>)}
            </tr></thead>
            <tbody>{employee.leads.map(({ item, lead }, index) => <tr key={`${item.id}-${index}`}>
              <td style={cell}>{upper(fmtDate(item.dateKey))}</td>
              <td style={cell}>{upper(employee.name)}</td>
              <td style={cell}>{upper(lead.clientName)}</td>
              <td style={cell}>{upper(lead.phone)}</td>
              <td style={cell}>{upper(lead.companyName)}</td>
              <td style={cell}>{upper(lead.email)}</td>
              <td style={cell}>{upper(lead.scopeOfWork)}</td>
              <td style={cell}>{upper(lead.paidUpCapital)}</td>
              <td style={cell}>{upper(lead.requirement)}</td>
              <td style={cell}>{upper(lead.assignedTo)}</td>
              <td style={cell}>{upper(lead.remarks)}</td>
              <td style={cell}>{lead.documents.map((document) => upper(document.name)).join(', ') || '—'}</td>
            </tr>)}</tbody>
          </table>
        </section>;
      })}
      {!items.length && <div style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>NO EMPLOYEE LEADS FOR THIS PERIOD.</div>}
    </div>
  );
});

export default EmployeeLeadUpdatesPng;
