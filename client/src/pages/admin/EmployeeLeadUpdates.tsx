import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { FiDownload, FiEye, FiFileText, FiRefreshCw, FiSearch } from 'react-icons/fi';
import * as XLSX from 'xlsx';
import { api, errMsg } from '../../api';
import { Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';
import { useFetch } from '../../components/useFetch';
import { fmtDate } from '../../utils/format';
import { downloadPng } from '../../utils/exportPng';
import EmployeeLeadUpdatesPng, { EmployeeLeadUpdatesReportRow } from '../../reports/EmployeeLeadUpdatesPng';
import EmployeeLeadDailyPng from '../../reports/EmployeeLeadDailyPng';
import EmployeeLeadRecipientPng from '../../reports/EmployeeLeadRecipientPng';

type Document = { id: string; name: string; mimeType: string; url: string };
type Lead = {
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
  documents: Document[];
  leadCount?: number;
};
type LeadUpdate = EmployeeLeadUpdatesReportRow & { editableUntil?: string | null };
type LeadRow = { update: LeadUpdate; lead: Lead; index: number };
type DateRange = { from: string; to: string };
type ReportGroup = { employeeName: string; employeeCode: string; rows: LeadRow[]; totalLeads: number };
type MissingLeadsReport = {
  from: string;
  to: string;
  days: { dateKey: string; employees: { id: string; name: string; employeeId: string }[] }[];
};

const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const upper = (value: string | number | undefined) => String(value ?? '—').toLocaleUpperCase();
const submittedAt = (value: string) => new Date(value).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
});

function LeadDocumentTile({ document, onPreview }: {
  document: Document;
  onPreview: (src: string) => void;
}) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    api.get(document.url, { responseType: 'blob' }).then(({ data }) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(data);
      setSrc(objectUrl);
    }).catch((requestError) => {
      if (active) setError(errMsg(requestError));
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.url]);
  return <button type="button" className="flex w-36 flex-col items-center rounded-lg border border-slate-200 p-2 text-left hover:border-crimson-400" onClick={() => src && onPreview(src)} disabled={!src}>
    {src && document.mimeType.startsWith('image/') ? <img src={src} alt={upper(document.name)} className="h-20 w-full object-contain" />
      : <FiFileText className="my-5 text-crimson-600" size={28} />}
    <span className="w-full truncate text-xs font-semibold">{upper(document.name)}</span>
    <span className="text-[10px] text-slate-500">{error ? 'PREVIEW UNAVAILABLE' : src ? 'CLICK TO PREVIEW' : 'LOADING…'}</span>
  </button>;
}

function LeadDetails({ row, onClose }: { row: LeadRow; onClose: () => void }) {
  const [preview, setPreview] = useState<{ document: Document; src: string } | null>(null);
  const details: [string, string][] = [
    ['EMPLOYEE', row.update.employeeName],
    ['DATE', upper(fmtDate(row.update.dateKey))],
    ['SUBMITTED AT', submittedAt(row.update.createdAt)],
    ['LEADS SHARED BY', row.update.employeeName],
    ['CLIENT PHONE', row.lead.phone],
    ['COMPANY NAME', row.lead.companyName],
    ['CLIENT EMAIL', row.lead.email],
    ['SCOPE OF WORK', row.lead.scopeOfWork],
    ['PAID-UP CAPITAL', row.lead.paidUpCapital],
    ['REQUIREMENT', row.lead.requirement],
    ['LEADS SHARED TO', row.lead.assignedTo],
    ['REMARKS', row.lead.remarks],
  ];
  return <>
    <Modal title={`LEAD DETAILS · ${upper(row.lead.companyName)}`} wide onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        {details.map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3">
          <div className="text-[11px] font-bold text-slate-500">{label}</div><div className="mt-1 whitespace-pre-wrap break-words text-sm font-medium">{upper(value)}</div>
        </div>)}
      </div>
      <div className="mt-4">
        <h3 className="mb-2 text-sm font-bold">UPLOADED DOCUMENTS</h3>
        {!row.lead.documents.length ? <p className="text-sm text-slate-500">NO DOCUMENTS UPLOADED.</p> : <div className="flex flex-wrap gap-2">
          {row.lead.documents.map((document) => <LeadDocumentTile key={document.id} document={document} onPreview={(src) => setPreview({ document, src })} />)}
        </div>}
      </div>
    </Modal>
    {preview && <Modal title={upper(preview.document.name)} wide onClose={() => setPreview(null)}>
      {preview.document.mimeType.startsWith('image/') ? <img src={preview.src} alt={upper(preview.document.name)} className="mx-auto max-h-[70vh] max-w-full object-contain" />
        : preview.document.mimeType === 'application/pdf' ? <iframe title={upper(preview.document.name)} src={preview.src} className="h-[70vh] w-full rounded border" />
          : <p className="text-sm text-slate-600">PREVIEW IS NOT AVAILABLE FOR THIS WORD DOCUMENT. DOWNLOAD TO OPEN IT.</p>}
      <a className="btn btn-primary mt-3" href={preview.src} download={preview.document.name}><FiDownload />DOWNLOAD DOCUMENT</a>
    </Modal>}
  </>;
}

async function generatePdf(groups: ReportGroup[], range: DateRange) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 12;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const bottom = pageHeight - margin;
  const columns = [
    { title: 'WHO SUBMITTED', width: 43 },
    { title: 'CLIENT NUMBER', width: 31 },
    { title: 'CLIENT COMPANY NAME', width: 57 },
    { title: 'DATE & TIME', width: 43 },
    { title: 'STATUS / REMARK', width: contentWidth - 174 },
  ];
  let y = margin;
  const addHeader = () => {
    pdf.setFillColor(159, 18, 57);
    pdf.rect(0, 0, pageWidth, 23, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    pdf.text('GROWTHORA · EMPLOYEE LEADS REPORT', margin, 10);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(`PERIOD: ${range.from} TO ${range.to}`, margin, 17);
    pdf.setTextColor(25, 35, 55);
    y = 31;
  };
  const addTableHeader = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setFillColor(223, 230, 243);
    pdf.setDrawColor(190, 199, 215);
    let x = margin;
    columns.forEach((column) => {
      pdf.rect(x, y, column.width, 9, 'FD');
      pdf.setTextColor(45, 55, 72);
      pdf.text(column.title, x + 2, y + 5.8);
      x += column.width;
    });
    y += 9;
  };
  const addRecipientHeader = (recipient: string, count: number) => {
    pdf.setFillColor(255, 237, 213);
    pdf.setDrawColor(251, 146, 60);
    pdf.rect(margin, y, contentWidth, 9, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(124, 45, 18);
    pdf.text(`${recipient.toLocaleUpperCase()} · ${count} LEAD${count === 1 ? '' : 'S'}`, margin + 3, y + 6);
    y += 9;
  };
  const startPage = (recipient: string, count: number) => {
    pdf.addPage();
    addHeader();
    addRecipientHeader(recipient, count);
    addTableHeader();
  };
  addHeader();
  const byRecipient = new Map<string, LeadRow[]>();
  groups.flatMap((group) => group.rows).forEach((row) => {
    const recipient = row.lead.assignedTo.trim() || 'Unassigned';
    const rows = byRecipient.get(recipient) || [];
    rows.push(row);
    byRecipient.set(recipient, rows);
  });
  const recipients = [...byRecipient.entries()].sort(([nameA], [nameB]) => nameA.localeCompare(nameB));
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(`TOTAL LEADS: ${groups.reduce((sum, group) => sum + group.rows.length, 0)} · LEADS SHARED TO: ${recipients.length} PEOPLE`, margin, y);
  y += 8;
  recipients.forEach(([recipient, rows]) => {
    if (y + 18 > bottom) {
      pdf.addPage();
      addHeader();
    }
    addRecipientHeader(recipient, rows.length);
    addTableHeader();
    rows.forEach(({ update, lead }) => {
      const statusRemark = [
        lead.leadStatus ? `Status: ${lead.leadStatus}` : '',
        lead.paymentStatus ? `Payment: ${lead.paymentStatus}` : '',
        lead.remarks ? `Remark: ${lead.remarks}` : '',
      ].filter(Boolean).join('\n') || '—';
      const values = [
        update.employeeName,
        lead.phone || '—',
        lead.companyName || '—',
        submittedAt(update.createdAt),
        statusRemark,
      ];
      const wrapped = values.map((value, index) => pdf.splitTextToSize(String(value), columns[index].width - 4));
      const rowHeight = Math.max(10, ...wrapped.map((lines) => lines.length * 3.8 + 4));
      if (y + rowHeight > bottom) startPage(recipient, rows.length);
      let x = margin;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setDrawColor(205, 211, 222);
      wrapped.forEach((lines, index) => {
        pdf.rect(x, y, columns[index].width, rowHeight);
        pdf.setTextColor(35, 43, 58);
        pdf.text(lines, x + 2, y + 4.5, { lineHeightFactor: 1.15 });
        x += columns[index].width;
      });
      y += rowHeight;
    });
    y += 5;
  });
  if (!recipients.length) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text('NO LEADS FOUND FOR THE SELECTED DATE RANGE.', margin, y);
  }
  pdf.save(`Employee-Leads-${range.from}-to-${range.to}.pdf`);
}

export default function EmployeeLeadUpdates() {
  const today = todayKey();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [search, setSearch] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState('');
  const [selectedLead, setSelectedLead] = useState<LeadRow | null>(null);
  const [exporting, setExporting] = useState<'png' | 'pdf' | 'excel' | 'missed-png' | 'recipient-png' | 'daily-png' | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const recipientReportRef = useRef<HTMLDivElement>(null);
  const missedReportRef = useRef<HTMLDivElement>(null);
  const dailyReportRef = useRef<HTMLDivElement>(null);
  const validRange = !!range.from && !!range.to && range.from <= range.to;
  const { data, loading, error, reload } = useFetch<{ items: LeadUpdate[] }>(validRange ? '/lead-updates/admin' : null, range);
  const recipients = useFetch<{ items: string[] }>('/lead-updates/admin/recipients');
  const missingReport = useFetch<MissingLeadsReport>(validRange ? '/lead-updates/admin/missing' : null, range);
  const dailyReport = useFetch<{ ok: boolean; date: string; employees: { employeeId: string; name: string; leads: number; confirmedPayments: number }[] }>(
    validRange && range.from === range.to ? '/lead-updates/admin/daily-sprint-summary' : null,
    { date: range.from },
  );
  const dailyReportMatchesDate = dailyReport.data?.date === range.from && range.from === range.to;
  const missingReportMatchesRange = missingReport.data?.from === range.from && missingReport.data?.to === range.to;
  const exportMissedLeadsPng = async () => {
    if (!missedReportRef.current || !missingReportMatchesRange) return;
    setExporting('missed-png');
    try {
      await downloadPng(missedReportRef.current, `Missed-Lead-Submissions-${range.from}-to-${range.to}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(null);
    }
  };
  const items = validRange && !loading && !error ? data?.items || [] : [];
  const allRows = useMemo(() => items.flatMap((update) => update.leads.map((lead, index) => ({ update, lead, index }))), [items]);
  const groups = useMemo(() => {
    const byEmployee = new Map<string, ReportGroup>();
    allRows.forEach((row) => {
      const key = row.update.employeeCode || row.update.employeeName;
      const group = byEmployee.get(key) || {
        employeeName: row.update.employeeName,
        employeeCode: row.update.employeeCode,
        rows: [],
        totalLeads: 0,
      };
      group.rows.push(row);
      group.totalLeads += row.lead.leadCount || 1;
      byEmployee.set(key, group);
    });
    return [...byEmployee.values()].sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  }, [allRows]);
  const query = search.trim().toLocaleLowerCase();
  const filteredRows = allRows.filter(({ update, lead }) => !query || [
    update.employeeName, update.employeeCode, lead.phone, lead.companyName, lead.email, lead.scopeOfWork,
    lead.paidUpCapital, lead.requirement, lead.assignedTo, lead.remarks,
  ].join(' ').toLocaleLowerCase().includes(query));
  const recipientRows = useMemo(() => allRows.flatMap(({ update, lead }) => (
    selectedRecipient && lead.assignedTo.trim() === selectedRecipient
      ? [{ name: update.employeeName, companyName: lead.companyName, phone: lead.phone, createdAt: update.createdAt }]
      : []
  )), [allRows, selectedRecipient]);

  const exportPng = async () => {
    if (!reportRef.current || !validRange || !allRows.length) return;
    setExporting('png');
    try {
      await downloadPng(reportRef.current, `Employee-Leads-${range.from}-to-${range.to}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(null);
    }
  };
  const exportDailyPng = async () => {
    if (!dailyReportRef.current || !dailyReportMatchesDate || !dailyReport.data?.employees.length) return;
    setExporting('daily-png');
    try {
      await downloadPng(dailyReportRef.current, `Daily-Employee-Leads-${range.from}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(null);
    }
  };
  const exportRecipientPng = async () => {
    if (!recipientReportRef.current || !selectedRecipient || !validRange || !recipientRows.length) return;
    setExporting('recipient-png');
    try {
      await downloadPng(recipientReportRef.current, `Employee-Leads-${selectedRecipient}-${range.from}-to-${range.to}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(null);
    }
  };
  const exportExcel = () => {
    if (!allRows.length) return;
    setExporting('excel');
    try {
      const table: (string | number)[][] = [[
        'LEADS SHARED BY', 'EMPLOYEE TOTAL LEADS', 'DATE', 'SUBMITTED AT', 'PHONE', 'COMPANY',
        'EMAIL', 'SCOPE OF WORK', 'PAID-UP CAPITAL', 'REQUIREMENT', 'LEADS SHARED TO', 'REMARKS', 'DOCUMENTS',
      ]];
      groups.forEach((group) => {
        group.rows.forEach(({ update, lead }, index) => table.push([
          upper(update.employeeName),
          index === 0 ? group.totalLeads : '',
          upper(fmtDate(update.dateKey)),
          submittedAt(update.createdAt).toLocaleUpperCase(),
          upper(lead.phone),
          upper(lead.companyName),
          upper(lead.email),
          upper(lead.scopeOfWork),
          upper(lead.paidUpCapital),
          upper(lead.requirement),
          upper(lead.assignedTo),
          upper(lead.remarks),
          lead.documents.map((document) => upper(document.name)).join(', '),
        ]));
        table.push([]);
      });
      const sheet = XLSX.utils.aoa_to_sheet(table);
      sheet['!cols'] = [24, 18, 14, 24, 18, 26, 28, 30, 18, 32, 22, 30, 28].map((wch) => ({ wch }));
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, 'EMPLOYEE LEADS');
      XLSX.writeFile(workbook, `Employee-Leads-${range.from}-to-${range.to}.xlsx`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(null);
    }
  };
  const exportPdf = async () => {
    if (!allRows.length || !validRange) return;
    setExporting('pdf');
    try {
      await generatePdf(groups, range);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(null);
    }
  };

  if (loading && !data) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold">EMPLOYEE LEADS</h2><p className="text-sm text-slate-500">Review submitted lead details and download date-range reports.</p></div>
        <button type="button" className="btn btn-ghost" disabled={loading || missingReport.loading} onClick={() => { void reload(); void missingReport.reload(); }}><FiRefreshCw />Refresh</button>
      </div>
      {error && <ErrorBox text={error} onRetry={reload} />}
      <section className="card grid gap-3 p-4 sm:grid-cols-4">
        <div><label className="label" htmlFor="employee-lead-search"><FiSearch className="inline" /> Search leads</label><input id="employee-lead-search" className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Employee, company, phone…" /></div>
        <div><label className="label" htmlFor="employee-lead-from">From date</label><input id="employee-lead-from" type="date" max={today} className="input" value={range.from} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} /></div>
        <div><label className="label" htmlFor="employee-lead-to">To date</label><input id="employee-lead-to" type="date" min={range.from || undefined} max={today} className="input" value={range.to} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} /></div>
        <div className="flex flex-wrap items-end gap-2">
          <button type="button" className="btn btn-ghost !px-3" disabled={!validRange || loading || !!error || !allRows.length || exporting !== null} onClick={() => void exportPng()} title="Download PNG"><FiDownload />PNG</button>
          <button type="button" className="btn btn-ghost !px-3" disabled={!dailyReportMatchesDate || dailyReport.loading || !!dailyReport.error || !dailyReport.data?.employees.length || exporting !== null} onClick={() => void exportDailyPng()} title="Download the selected day's lead and confirmed payment summary"><FiDownload />{exporting === 'daily-png' ? 'Preparing…' : 'Daily Leads PNG'}</button>
          <button type="button" className="btn btn-ghost !px-3" disabled={!validRange || loading || !!error || !allRows.length || exporting !== null} onClick={() => void exportPdf()} title="Download PDF"><FiDownload />PDF</button>
          <button type="button" className="btn btn-ghost !px-3" disabled={!validRange || loading || !!error || !allRows.length || exporting !== null} onClick={exportExcel} title="Download Excel"><FiDownload />Excel</button>
        </div>
        {range.from && range.to && range.from > range.to && <p className="text-sm text-red-600 sm:col-span-4">From date must be on or before To date.</p>}
        {range.from !== range.to && <p className="text-xs text-slate-500 sm:col-span-4">Set From and To to the same date to download the daily leads PNG.</p>}
        {dailyReport.error && range.from === range.to && <div className="sm:col-span-4"><ErrorBox text={dailyReport.error} onRetry={dailyReport.reload} /></div>}
        <p className="text-xs text-slate-500 sm:col-span-4">REPORT RANGE: {fmtDate(range.from)} – {fmtDate(range.to)} · {allRows.length} LEADS FROM {groups.length} EMPLOYEES</p>
      </section>
      <section className="card grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="employee-lead-recipient">Leads shared to</label>
          <select id="employee-lead-recipient" className="input" value={selectedRecipient} onChange={(event) => setSelectedRecipient(event.target.value)} disabled={recipients.loading || !!recipients.error}>
            <option value="">{recipients.loading ? 'Loading names…' : 'Select a name'}</option>
            {recipients.data?.items.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          {recipients.error && <div className="mt-2"><ErrorBox text={recipients.error} onRetry={recipients.reload} /></div>}
          <p className="mt-1 text-xs text-slate-500">The report uses the From and To dates above and includes {recipientRows.length} matching lead{recipientRows.length === 1 ? '' : 's'}.</p>
        </div>
        <button type="button" className="btn btn-primary" disabled={!validRange || loading || !!error || recipients.loading || !selectedRecipient || !recipientRows.length || exporting !== null} onClick={() => void exportRecipientPng()}>
          <FiDownload />{exporting === 'recipient-png' ? 'Preparing…' : 'Download PNG report'}
        </button>
      </section>
      <section className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-bold">CHECKED IN BUT DID NOT SUBMIT A LEAD</h3>
            <p className="mt-1 text-xs text-slate-500">Only checked-in BDE and BDM employees are listed. Employees marked absent and other job roles are excluded.</p>
          </div>
          <button type="button" className="btn btn-ghost" disabled={!missingReportMatchesRange || missingReport.loading || !!missingReport.error || exporting !== null} onClick={() => void exportMissedLeadsPng()}>
            <FiDownload />{exporting === 'missed-png' ? 'Preparing…' : 'Download Missed Leads PNG'}
          </button>
        </div>
        {missingReport.error && <div className="mt-3"><ErrorBox text={missingReport.error} onRetry={missingReport.reload} /></div>}
        {missingReport.loading && !missingReport.data && <p className="mt-3 text-sm text-slate-500">Loading check-in and lead submission records…</p>}
        {missingReportMatchesRange && !missingReport.error && !missingReport.data.days.length && <p className="mt-3 text-sm text-slate-500">No checked-in employees are missing lead submissions for this date range.</p>}
        {missingReportMatchesRange && !!missingReport.data.days.length && <div className="mt-3 space-y-3">
          {missingReport.data.days.map((day) => <div key={day.dateKey} className="rounded-lg border border-slate-200 p-3">
            <h4 className="text-sm font-bold">{upper(fmtDate(day.dateKey))} · {day.employees.length} EMPLOYEE{day.employees.length === 1 ? '' : 'S'}</h4>
            <ul className="mt-2 flex flex-wrap gap-2">
              {day.employees.map((employee) => <li key={employee.id} className="rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900">
                {upper(employee.name)}
              </li>)}
            </ul>
          </div>)}
        </div>}
        {missingReportMatchesRange && <div className="pointer-events-none fixed -left-[12000px] top-0" aria-hidden="true">
          <MissedLeadsSubmissionPng ref={missedReportRef} from={range.from} to={range.to} days={missingReport.data.days} />
        </div>}
      </section>
      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="font-bold">{filteredRows.length} SUBMITTED LEADS</h3>
          {groups.map((group) => <p key={group.employeeCode || group.employeeName} className="mt-1 text-xs font-semibold text-slate-600">{upper(group.employeeName)} · {group.totalLeads} TOTAL LEADS IN RANGE</p>)}
        </div>
        {!filteredRows.length ? <Empty text={loading ? 'Loading employee leads…' : 'No employee leads found for this date range.'} /> : <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px]"><thead><tr>{['EMPLOYEE', 'DATE / SUBMITTED', 'COMPANY', 'PHONE', 'EMAIL', 'LEADS SHARED TO', 'DOCUMENTS', ''].map((heading) => <th key={heading} className="th">{heading}</th>)}</tr></thead>
            <tbody>{filteredRows.map(({ update, lead, index }) => <tr key={`${update.id}-${index}`}>
              <td className="td font-semibold">{upper(update.employeeName)}<span className="block text-xs text-slate-500">{upper(update.employeeCode)}</span></td>
              <td className="td">{upper(fmtDate(update.dateKey))}<span className="block text-xs text-slate-500">{submittedAt(update.createdAt).toLocaleUpperCase()}</span></td>
              <td className="td font-semibold">{upper(lead.companyName)}</td>
              <td className="td">{upper(lead.phone)}</td>
              <td className="td">{upper(lead.email)}</td>
              <td className="td">{upper(lead.assignedTo)}</td>
              <td className="td">{lead.documents.length ? `${lead.documents.length} FILE(S)` : '—'}</td>
              <td className="td"><button type="button" className="btn btn-ghost !min-h-[34px] !px-2.5 text-xs" onClick={() => setSelectedLead({ update, lead, index })}><FiEye />View</button></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
      <div className="pointer-events-none fixed -left-[12000px] top-0" aria-hidden="true">
        <EmployeeLeadUpdatesPng ref={reportRef} from={range.from} to={range.to} items={items} />
        {dailyReportMatchesDate && dailyReport.data && <EmployeeLeadDailyPng ref={dailyReportRef} date={dailyReport.data.date} employees={dailyReport.data.employees} />}
        {selectedRecipient && <EmployeeLeadRecipientPng ref={recipientReportRef} name={selectedRecipient} from={range.from} to={range.to} rows={recipientRows} />}
      </div>
      {selectedLead && <LeadDetails row={selectedLead} onClose={() => setSelectedLead(null)} />}
    </div>
  );
}

const MissedLeadsSubmissionPng = forwardRef<HTMLDivElement, MissingLeadsReport>(({ from, to, days }, ref) => {
  const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '9px 11px', fontSize: 13, textAlign: 'left' };
  const missedCount = days.reduce((total, day) => total + day.employees.length, 0);
  return <div ref={ref} style={{ width: 900, background: '#fff', fontFamily: 'Inter, Arial, sans-serif', color: '#1b2437', paddingBottom: 16 }}>
    <header style={{ background: '#9f1239', color: '#fff', padding: '18px 20px' }}>
      <div style={{ fontSize: 23, fontWeight: 800 }}>MISSED LEAD SUBMISSIONS</div>
      <div style={{ marginTop: 5, fontSize: 13 }}>{fmtDate(from)} TO {fmtDate(to)} · {missedCount} EMPLOYEE-DAYS</div>
      <div style={{ marginTop: 3, fontSize: 11 }}>CHECKED-IN BDE/BDM EMPLOYEES ONLY · ABSENT EMPLOYEES EXCLUDED</div>
    </header>
    <table style={{ width: 'calc(100% - 32px)', margin: 16, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>
        {['DATE', 'EMPLOYEE NAME'].map((heading) => <th key={heading} style={{ ...cell, fontWeight: 800 }}>{heading}</th>)}
      </tr></thead>
      <tbody>{days.flatMap((day) => day.employees.map((employee, index) => <tr key={`${day.dateKey}-${employee.id}`} style={{ background: index % 2 ? '#f8fafc' : '#fff' }}>
        <td style={cell}>{upper(fmtDate(day.dateKey))}</td>
        <td style={{ ...cell, fontWeight: 700 }}>{upper(employee.name)}</td>
      </tr>))}
        {!missedCount && <tr><td colSpan={2} style={{ ...cell, textAlign: 'center', color: '#64748b' }}>NO CHECKED-IN BDE/BDM EMPLOYEES MISSED A LEAD SUBMISSION.</td></tr>}
      </tbody>
    </table>
  </div>;
});
