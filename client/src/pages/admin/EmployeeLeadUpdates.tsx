import { useEffect, useMemo, useRef, useState } from 'react';
import { FiDownload, FiEye, FiFileText, FiRefreshCw, FiSearch } from 'react-icons/fi';
import * as XLSX from 'xlsx';
import { api, errMsg } from '../../api';
import { Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';
import { useFetch } from '../../components/useFetch';
import { fmtDate } from '../../utils/format';
import { downloadPng } from '../../utils/exportPng';
import EmployeeLeadUpdatesPng, { EmployeeLeadUpdatesReportRow } from '../../reports/EmployeeLeadUpdatesPng';

type Document = { id: string; name: string; mimeType: string };
type Lead = {
  phone: string;
  companyName: string;
  email: string;
  scopeOfWork: string;
  paidUpCapital: string;
  requirement: string;
  assignedTo: string;
  remarks: string;
  documents: Document[];
  leadCount?: number;
};
type LeadUpdate = EmployeeLeadUpdatesReportRow & { editableUntil?: string | null };
type LeadRow = { update: LeadUpdate; lead: Lead; index: number };
type DateRange = { from: string; to: string };
type ReportGroup = { employeeName: string; employeeCode: string; rows: LeadRow[]; totalLeads: number };

const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const upper = (value: string | number | undefined) => String(value ?? '—').toLocaleUpperCase();
const submittedAt = (value: string) => new Date(value).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
});

function LeadDocumentTile({ updateId, document, onPreview }: {
  updateId: string;
  document: Document;
  onPreview: (src: string) => void;
}) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    api.get(`/lead-updates/admin/${updateId}/files/${document.id}`, { responseType: 'blob' }).then(({ data }) => {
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
  }, [updateId, document.id]);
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
          {row.lead.documents.map((document) => <LeadDocumentTile key={document.id} updateId={row.update.id} document={document} onPreview={(src) => setPreview({ document, src })} />)}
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
  const write = (value: string, bold = false, size = 8.5) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(value.toLocaleUpperCase(), pageWidth - margin * 2);
    const height = lines.length * (size * 0.42) + 2;
    if (y + height > pageHeight - margin) {
      pdf.addPage();
      addHeader();
    }
    pdf.text(lines, margin, y);
    y += height;
  };
  addHeader();
  write(`TOTAL EMPLOYEES: ${groups.length} · TOTAL LEADS: ${groups.reduce((sum, group) => sum + group.totalLeads, 0)}`, true, 10);
  groups.forEach((group) => {
    y += 3;
    write(`${group.employeeName} · ${group.totalLeads} TOTAL LEADS`, true, 11);
    group.rows.forEach(({ update, lead }, index) => {
      write(`${index + 1}. DATE: ${upper(fmtDate(update.dateKey))} · SUBMITTED: ${submittedAt(update.createdAt)}`, true);
      [
        ['LEADS SHARED BY', group.employeeName],
        ['PHONE', lead.phone], ['COMPANY', lead.companyName], ['EMAIL', lead.email],
        ['SCOPE OF WORK', lead.scopeOfWork], ['PAID-UP CAPITAL', lead.paidUpCapital],
        ['REQUIREMENT', lead.requirement], ['LEADS SHARED TO', lead.assignedTo],
        ['REMARKS', lead.remarks], ['DOCUMENTS', lead.documents.map((document) => document.name).join(', ')],
      ].forEach(([label, value]) => write(`${label}: ${value || '—'}`));
      y += 2;
      if (index < group.rows.length - 1) {
        pdf.setDrawColor(210, 216, 228);
        pdf.line(margin, y, pageWidth - margin, y);
        y += 3;
      }
    });
  });
  pdf.save(`Employee-Leads-${range.from}-to-${range.to}.pdf`);
}

export default function EmployeeLeadUpdates() {
  const today = todayKey();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [search, setSearch] = useState('');
  const [selectedLead, setSelectedLead] = useState<LeadRow | null>(null);
  const [exporting, setExporting] = useState<'png' | 'pdf' | 'excel' | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const validRange = !!range.from && !!range.to && range.from <= range.to;
  const { data, loading, error, reload } = useFetch<{ items: LeadUpdate[] }>(validRange ? '/lead-updates/admin' : null, range);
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
        <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}><FiRefreshCw />Refresh</button>
      </div>
      {error && <ErrorBox text={error} onRetry={reload} />}
      <section className="card grid gap-3 p-4 sm:grid-cols-4">
        <div><label className="label" htmlFor="employee-lead-search"><FiSearch className="inline" /> Search leads</label><input id="employee-lead-search" className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Employee, company, phone…" /></div>
        <div><label className="label" htmlFor="employee-lead-from">From date</label><input id="employee-lead-from" type="date" max={today} className="input" value={range.from} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} /></div>
        <div><label className="label" htmlFor="employee-lead-to">To date</label><input id="employee-lead-to" type="date" min={range.from || undefined} max={today} className="input" value={range.to} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} /></div>
        <div className="flex flex-wrap items-end gap-2">
          <button type="button" className="btn btn-ghost !px-3" disabled={!validRange || loading || !!error || !allRows.length || exporting !== null} onClick={() => void exportPng()} title="Download PNG"><FiDownload />PNG</button>
          <button type="button" className="btn btn-ghost !px-3" disabled={!validRange || loading || !!error || !allRows.length || exporting !== null} onClick={() => void exportPdf()} title="Download PDF"><FiDownload />PDF</button>
          <button type="button" className="btn btn-ghost !px-3" disabled={!validRange || loading || !!error || !allRows.length || exporting !== null} onClick={exportExcel} title="Download Excel"><FiDownload />Excel</button>
        </div>
        {range.from && range.to && range.from > range.to && <p className="text-sm text-red-600 sm:col-span-4">From date must be on or before To date.</p>}
        <p className="text-xs text-slate-500 sm:col-span-4">REPORT RANGE: {fmtDate(range.from)} – {fmtDate(range.to)} · {allRows.length} LEADS FROM {groups.length} EMPLOYEES</p>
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
      </div>
      {selectedLead && <LeadDetails row={selectedLead} onClose={() => setSelectedLead(null)} />}
    </div>
  );
}
