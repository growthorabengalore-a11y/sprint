import { FormEvent, forwardRef, useMemo, useRef, useState } from 'react';
import { FiArrowLeft, FiDownload, FiRefreshCw, FiUsers } from 'react-icons/fi';
import * as XLSX from 'xlsx';
import { api, errMsg } from '../../api';
import { Empty, ErrorBox, Skeleton, toast } from '../../components/ui';
import { useFetch } from '../../components/useFetch';
import { downloadPng } from '../../utils/exportPng';
import { fmtDate, nowStamp } from '../../utils/format';
import { useSearchParams } from 'react-router-dom';

type LeadStatus = 'Cold' | 'Warm' | 'Hot';
type EmployeeLead = {
  clientName?: string;
  client?: { name?: string; companyName?: string };
  name?: string;
  company?: string;
  assignedTo: string;
  leadStatus: LeadStatus;
  paymentStatus: string;
  remarks: string;
  leaderRemarks: string;
  leadCount: number;
  phone: string;
  companyName: string;
};
type EmployeeLeadUpdate = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  dateKey: string;
  leadCount: number;
  leads: EmployeeLead[];
  createdAt: string;
};
type LeadRow = EmployeeLead & {
  updateId: string;
  leadIndex: number;
  employeeName: string;
  employeeCode: string;
  dateKey: string;
  createdAt: string;
};
type DateRange = { from: string; to: string };
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

function AssigneeDetails({ assignee, leads, range, onRangeChange, onClose, onSave }: {
  assignee: string;
  leads: LeadRow[];
  range: DateRange;
  onRangeChange: (range: DateRange) => void;
  onClose: () => void;
  onSave: (lead: LeadRow, leadStatus: LeadStatus, remarks: string, clientName: string) => Promise<void>;
}) {
  const [remarks, setRemarks] = useState<Record<string, string>>(() => Object.fromEntries(
    leads.map((lead) => [`${lead.updateId}:${lead.leadIndex}`, lead.leaderRemarks || '']),
  ));
  const [clientNames, setClientNames] = useState<Record<string, string>>(() => Object.fromEntries(
    leads.map((lead) => [`${lead.updateId}:${lead.leadIndex}`, lead.clientName || '']),
  ));
  const [statuses, setStatuses] = useState<Record<string, LeadStatus>>(() => Object.fromEntries(
    leads.map((lead) => [`${lead.updateId}:${lead.leadIndex}`, lead.leadStatus]),
  ));
  const [saving, setSaving] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const orderedLeads = [...leads].sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.employeeName.localeCompare(b.employeeName));

  const submit = async (event: FormEvent<HTMLFormElement>, lead: LeadRow, key: string) => {
    event.preventDefault();
    setSaving(key);
    try {
      await onSave(lead, statuses[key] || lead.leadStatus, remarks[key] || '', clientNames[key] || '');
    } finally {
      setSaving(null);
    }
  };
  const downloadReport = async () => {
    if (!reportRef.current || !orderedLeads.length) return;
    setExporting(true);
    try {
      await downloadPng(reportRef.current, `Assigned-Leads-${assignee}-${range.from || 'start'}-to-${range.to || 'today'}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(false);
    }
  };

  return (
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div><h2 className="font-bold">{assignee} Leads</h2><p className="text-sm text-slate-500">{leads.reduce((count, lead) => count + (lead.leadCount || 1), 0)} leads assigned to {assignee}</p></div>
          <button type="button" className="btn btn-ghost !min-h-[36px] !px-3" onClick={onClose}><FiArrowLeft />Back to all names</button>
        </div>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="assignee-report-from">From date</label><input id="assignee-report-from" type="date" className="input" value={range.from} onChange={(event) => onRangeChange({ ...range, from: event.target.value })} /></div>
              <div><label className="label" htmlFor="assignee-report-to">To date</label><input id="assignee-report-to" type="date" min={range.from || undefined} className="input" value={range.to} onChange={(event) => onRangeChange({ ...range, to: event.target.value })} /></div>
            </div>
            <button type="button" className="btn btn-primary !min-h-[40px] !px-3 text-xs" disabled={!orderedLeads.length || exporting || (!!range.from && !!range.to && range.from > range.to)} onClick={() => void downloadReport()}><FiDownload />{exporting ? 'Preparing…' : 'Download PNG'}</button>
          </div>
          {!!range.from && !!range.to && range.from > range.to && <p className="text-sm text-red-600">From date must be on or before To date.</p>}
          <p className="text-xs text-slate-500">Showing {orderedLeads.length} records · {range.from ? fmtDate(range.from) : 'All dates'} to {range.to ? fmtDate(range.to) : 'Today'}.</p>
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[1250px] border-collapse">
              <thead><tr>{['Who submitted', 'Client name', 'Client number', 'Client company name', 'Date & time', 'Status', 'Candidate remark', 'Admin remark', ''].map((heading) => <th key={heading} className="th">{heading}</th>)}</tr></thead>
              <tbody>
          {!orderedLeads.length && <tr><td colSpan={9}><Empty text="No leads found for this assignee and date range." /></td></tr>}
          {orderedLeads.map((lead) => {
            const key = `${lead.updateId}:${lead.leadIndex}`;
            return (
              <tr key={key}>
                <td className="td font-semibold">{lead.employeeName}<span className="block text-xs text-slate-500">{lead.employeeCode}</span></td>
                <td className="td"><div className="min-w-44"><input form={`assigned-lead-${key}`} aria-label={`Client name for ${lead.companyName || lead.assignedTo}`} maxLength={100} className="input" value={clientNames[key] ?? lead.clientName ?? ''} onChange={(event) => setClientNames((current) => ({ ...current, [key]: event.target.value }))} placeholder="Name not saved — enter here" />{!lead.clientName && <span className="mt-1 block text-[11px] text-amber-700">Older record: client name was not collected.</span>}</div></td>
                <td className="td">{lead.phone || '—'}</td>
                <td className="td min-w-52 whitespace-normal font-semibold">{lead.companyName || 'Company name not saved'}</td>
                <td className="td">{fmtDate(lead.dateKey)}<span className="block text-xs text-slate-500">{new Date(lead.createdAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</span></td>
                <td className="td"><form id={`assigned-lead-${key}`} onSubmit={(event) => void submit(event, lead, key)}>
                  <select aria-label={`Status for ${lead.companyName || lead.assignedTo}`} className="input min-w-24" value={statuses[key] || lead.leadStatus} onChange={(event) => setStatuses((current) => ({ ...current, [key]: event.target.value as LeadStatus }))}>
                    {(['Cold', 'Warm', 'Hot'] as const).map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </form></td>
                <td className="td"><p className="min-w-40 whitespace-pre-wrap text-sm">{lead.remarks || '—'}</p></td>
                <td className="td"><textarea form={`assigned-lead-${key}`} aria-label={`Admin remark for ${lead.companyName || lead.assignedTo}`} rows={2} maxLength={500} className="input min-w-52 resize-y" value={remarks[key] || ''} onChange={(event) => setRemarks((current) => ({ ...current, [key]: event.target.value }))} placeholder="Add admin remark" /></td>
                <td className="td"><button type="submit" form={`assigned-lead-${key}`} className="btn btn-primary !min-h-[34px] !px-2.5 text-xs" disabled={saving === key}>{saving === key ? 'Saving…' : 'Save'}</button></td>
              </tr>
            );
          })}
              </tbody>
            </table>
          </div>
        </div>
      <div className="pointer-events-none fixed -left-[12000px] top-0" aria-hidden="true">
        <AssignedLeadsPng ref={reportRef} assignee={assignee} range={range} leads={orderedLeads} />
      </div>
      </section>
  );
}

const AssignedLeadsPng = forwardRef<HTMLDivElement, { assignee: string; range: DateRange; leads: LeadRow[] }>(({ assignee, range, leads }, ref) => {
  const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '9px 10px', fontSize: 12, textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' };
  return <div ref={ref} style={{ width: 1200, background: '#fff', color: '#1b2437', fontFamily: 'Arial, sans-serif', padding: 18 }}>
    <header style={{ background: '#9f1239', color: '#fff', padding: '16px 20px' }}>
      <div style={{ fontSize: 12, fontWeight: 700 }}>GROWTHORA · ASSIGNED LEADS</div>
      <div style={{ marginTop: 4, fontSize: 23, fontWeight: 800 }}>{assignee} · LEADS</div>
      <div style={{ marginTop: 5, fontSize: 12 }}>{range.from ? fmtDate(range.from) : 'All dates'} – {range.to ? fmtDate(range.to) : 'Today'} · {leads.length} RECORDS · GENERATED {nowStamp()} (IST)</div>
    </header>
    <table style={{ width: '100%', marginTop: 14, borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>{['Who submitted', 'Client name', 'Client number', 'Client company name', 'Status', 'Candidate remark', 'Admin remark'].map((heading) => <th key={heading} style={{ ...cell, fontWeight: 800 }}>{heading}</th>)}</tr></thead>
      <tbody>{leads.map((lead, index) => <tr key={`${lead.updateId}-${lead.leadIndex}`} style={{ background: index % 2 ? '#f8fafc' : '#fff' }}>
        <td style={{ ...cell, fontWeight: 700 }}>{lead.employeeName}</td>
        <td style={cell}>{lead.clientName || '—'}</td>
        <td style={cell}>{lead.phone || '—'}</td>
        <td style={cell}>{lead.companyName || '—'}</td>
        <td style={{ ...cell, fontWeight: 700, color: lead.leadStatus === 'Hot' ? '#047857' : lead.leadStatus === 'Warm' ? '#b45309' : '#475569' }}>{lead.leadStatus}</td>
        <td style={cell}>{lead.remarks || '—'}</td>
        <td style={{ ...cell, background: lead.leaderRemarks ? '#fef3c7' : undefined }}>{lead.leaderRemarks || '—'}</td>
      </tr>)}
        {!leads.length && <tr><td colSpan={7} style={{ ...cell, textAlign: 'center' }}>NO LEADS IN THIS DATE RANGE.</td></tr>}
      </tbody>
    </table>
  </div>;
});

export default function AssignedLeads() {
  const [searchParams] = useSearchParams();
  const [range, setRange] = useState<DateRange>(() => ({ from: searchParams.get('from') || '', to: searchParams.get('to') || '' }));
  const [selectedAssignee, setSelectedAssignee] = useState<string | null>(() => searchParams.get('assignee'));
  const validRange = !range.from || !range.to || range.from <= range.to;
  const { data, loading, error, reload } = useFetch<{ items: EmployeeLeadUpdate[] }>(validRange ? '/lead-updates/admin' : null, range);
  const leads = useMemo(() => (validRange ? data?.items || [] : []).flatMap((update) => update.leads.map((lead, leadIndex): LeadRow => ({
    ...lead,
    clientName: lead.clientName || lead.client?.name || lead.name || '',
    companyName: lead.companyName || lead.client?.companyName || lead.company || '',
    updateId: update.id,
    leadIndex,
    employeeName: update.employeeName,
    employeeCode: update.employeeCode,
    dateKey: update.dateKey,
    createdAt: update.createdAt,
    leadCount: lead.leadCount || 1,
  }))), [data, validRange]);
  const groups = useMemo(() => {
    const grouped = new Map<string, { name: string; leads: LeadRow[] }>();
    leads.forEach((lead) => {
      const name = lead.assignedTo.trim() || 'Unassigned';
      const key = name.toLocaleLowerCase();
      const group = grouped.get(key) || { name, leads: [] };
      group.leads.push(lead);
      grouped.set(key, group);
    });
    return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [leads]);
  const selectedGroup = selectedAssignee
    ? groups.find((group) => group.name.toLocaleLowerCase() === selectedAssignee.toLocaleLowerCase())
    : undefined;
  const saveRemarks = async (lead: LeadRow, leadStatus: LeadStatus, leaderRemarks: string, clientName: string) => {
    try {
      await api.put(`/lead-updates/admin/${lead.updateId}/remarks`, { leadIndex: lead.leadIndex, leadStatus, leaderRemarks: leaderRemarks.trim(), clientName: clientName.trim() });
      toast('Client name, status, and admin remark saved.');
      await reload();
    } catch (requestError) {
      toast(errMsg(requestError), 'err');
    }
  };
  const downloadReport = () => {
    try {
      const rows = leads.map((lead) => ({
        'Assigned to': lead.assignedTo,
        'Employee name': lead.employeeName,
        'Employee ID': lead.employeeCode,
        'Client name': lead.clientName || '',
        'Client number': lead.phone,
        'Client company name': lead.companyName,
        Date: fmtDate(lead.dateKey),
        'Lead count': lead.leadCount,
        'Lead status': lead.leadStatus,
        'Payment status': lead.paymentStatus,
        'Candidate remark': lead.remarks,
        'Leader remarks': lead.leaderRemarks || '',
      }));
      const sheet = XLSX.utils.json_to_sheet(rows, { header: ['Assigned to', 'Employee name', 'Employee ID', 'Client name', 'Client number', 'Client company name', 'Date', 'Lead count', 'Lead status', 'Payment status', 'Candidate remark', 'Leader remarks'] });
      sheet['!cols'] = [{ wch: 20 }, { wch: 24 }, { wch: 16 }, { wch: 24 }, { wch: 16 }, { wch: 30 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 36 }, { wch: 36 }, { wch: 36 }];
      sheet['!autofilter'] = { ref: sheet['!ref'] || 'A1:H1' };
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, 'Assigned Leads');
      const suffix = range.from || range.to ? `${range.from || 'start'}-to-${range.to || 'today'}` : 'all-dates';
      XLSX.writeFile(workbook, `Assigned-Leads-${suffix}.xlsx`);
      toast(`Downloaded ${rows.length} lead records.`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    }
  };

  if (loading && !data) return <Skeleton className="h-40 w-full" />;

  if (selectedAssignee) {
    return <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">{selectedAssignee} · Assigned Leads</h1><p className="text-sm text-slate-500">Review client details, update lead status, and add an admin remark.</p></div>
        <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}><FiRefreshCw />Refresh</button>
      </div>
      {error && <ErrorBox text={error} onRetry={reload} />}
      <AssigneeDetails
        assignee={selectedGroup?.name || selectedAssignee}
        leads={selectedGroup?.leads || []}
        range={range}
        onRangeChange={setRange}
        onClose={() => setSelectedAssignee(null)}
        onSave={saveRemarks}
      />
    </div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><div className="flex items-center gap-2"><FiUsers className="text-crimson-600" size={22} /><h1 className="text-2xl font-extrabold">Leads by assignee</h1></div><p className="mt-1 text-sm text-slate-500">Review employee-submitted leads grouped by the person they were assigned to.</p></div>
        <div className="flex gap-2"><button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}><FiRefreshCw />Refresh</button><button type="button" className="btn btn-primary" disabled={!leads.length || !validRange} onClick={downloadReport}><FiDownload />Download report</button></div>
      </div>
      <section className="card grid gap-3 p-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="assigned-leads-from">From date</label><input id="assigned-leads-from" type="date" max={todayKey()} className="input" value={range.from} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} /></div>
        <div><label className="label" htmlFor="assigned-leads-to">To date</label><input id="assigned-leads-to" type="date" min={range.from || undefined} max={todayKey()} className="input" value={range.to} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} /></div>
        {range.from && range.to && range.from > range.to
          ? <p className="text-sm text-red-600 sm:col-span-2">From date must be on or before To date.</p>
          : <p className="text-xs text-slate-500 sm:col-span-2">Showing assigned leads for {range.from ? fmtDate(range.from) : 'all dates'} to {range.to ? fmtDate(range.to) : 'today'}.</p>}
      </section>
      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3"><h2 className="font-bold">Leads shared to</h2><p className="text-xs text-slate-500">Select a person to view and manage their assigned leads.</p></div>
        {error ? <div className="p-4"><ErrorBox text={error} onRetry={reload} /></div> : loading && !data ? <div className="p-4"><Skeleton className="h-20 w-full" /></div> : !groups.length ? <Empty text="No employee leads found for this date range." /> : <div className="divide-y divide-slate-100">
          {groups.map((group) => {
            const count = group.leads.reduce((total, lead) => total + lead.leadCount, 0);
            return <button key={group.name.toLocaleLowerCase()} type="button" className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-crimson-600" onClick={() => setSelectedAssignee(group.name)}>
              <span><span className="block font-bold text-crimson-700">{group.name} Leads</span><span className="mt-0.5 block text-sm text-slate-500">{group.leads.length} employee {group.leads.length === 1 ? 'submission' : 'submissions'} · Click to view records</span></span>
              <span className="rounded-full bg-crimson-50 px-3 py-1 text-sm font-bold text-crimson-700">{count} {count === 1 ? 'lead' : 'leads'}</span>
            </button>;
          })}
        </div>}
      </section>
    </div>
  );
}
