import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { FiDownload, FiPhone, FiPhoneCall, FiPhoneOff, FiUsers, FiClock } from 'react-icons/fi';
import { api, errMsg } from '../../api';
import { useFetch } from '../../components/useFetch';
import { ErrorBox, Skeleton, toast } from '../../components/ui';
import { downloadPng } from '../../utils/exportPng';

const duration = (seconds: number) => {
  const safe = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(safe / 3600), m = Math.floor((safe % 3600) / 60), s = safe % 60;
  return [h, m, s].map((value) => String(value).padStart(2, '0')).join(':');
};

export default function CallingReports() {
  const [filters, setFilters] = useState({ from: '', to: '', campaignId: '', bdeId: '' });
  const pngReportRef = useRef<HTMLDivElement>(null);
  const params = useMemo(() => filters, [filters]);
  const reports = useFetch<any>('/calling/reports', params);
  const campaigns = useFetch<{ items: { id?: string; _id?: string; campaignName: string }[] }>('/calling/campaigns');
  const bdes = useFetch<{ items: { id: string; name: string; employeeId: string }[] }>('/calling/bdes');
  const summary = reports.data?.summary;
  const rows = reports.data?.rows || [];
  const bdeSummary = useMemo(() => {
    const byBde = new Map<string, { name: string; answeredCalls: number; missedCalls: number; totalCalls: number; talkSeconds: number; interested: number }>();
    for (const row of rows) {
      const key = String(row.bdeKey || row.bdeId || row.bdeName).split(':')[0];
      const existing = byBde.get(key) || { name: row.bdeName, answeredCalls: 0, missedCalls: 0, totalCalls: 0, talkSeconds: 0, interested: 0 };
      existing.answeredCalls += Number(row.answeredCalls) || 0;
      existing.missedCalls += Number(row.unansweredCalls) || 0;
      existing.totalCalls += Number(row.totalCalls) || 0;
      existing.talkSeconds += Number(row.talkSeconds) || 0;
      existing.interested += Number(row.interested) || 0;
      byBde.set(key, existing);
    }
    return [...byBde.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [rows]);
  const dateRangeLabel = filters.from || filters.to
    ? `${filters.from || 'Beginning'} to ${filters.to || 'Today'}`
    : 'All dates';

  const download = async () => {
    try {
      const history = reports.data?.history || [];
      const data = history.map((call: any) => ({
        'BDE Name': call.bdeId?.name || '',
        'BDE ID': call.bdeId?.employeeId || '',
        'Campaign': call.campaignId?.campaignName || '',
        'Customer Name': call.customerName,
        'Mobile Number': call.customerNumber,
        'Call Date': call.callDate,
        'Call Time': call.callStartTime ? new Date(call.callStartTime).toLocaleTimeString('en-IN') : '',
        'Call Duration': call.callDurationSeconds == null ? 'Not recorded' : duration(call.callDurationSeconds),
        'Call Status': call.callStatus,
        Disposition: call.disposition,
        Remarks: call.remarks,
        'Follow-up Date': call.followUpDate || '',
      }));
      const sheet = XLSX.utils.json_to_sheet(data);
      sheet['!autofilter'] = { ref: sheet['!ref'] || 'A1:M1' };
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, 'Calling Report');
      XLSX.writeFile(workbook, `Calling-Report-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast('Calling report downloaded.');
    } catch (e) { toast(errMsg(e), 'err'); }
  };

  const downloadPngReport = async () => {
    if (!pngReportRef.current || !reports.data || reports.loading || reports.error) return;
    try {
      await downloadPng(
        pngReportRef.current,
        `Calling-Report-${filters.from || 'all'}-to-${filters.to || 'current'}.png`,
      );
      toast('Calling report PNG downloaded.');
    } catch (e) { toast(errMsg(e), 'err'); }
  };

  const setPreset = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    setFilters((current) => ({ ...current, from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-extrabold">Calling Reports</h1><p className="mt-1 text-sm text-slate-500">Monitor real call activity, assignments, outcomes, and talk time.</p></div><div className="flex flex-wrap gap-2"><button className="btn btn-ghost" disabled={reports.loading || !!reports.error || !reports.data} onClick={() => void downloadPngReport()}><FiDownload /> Download PNG</button><button className="btn btn-primary" onClick={() => void download()}><FiDownload /> Download Excel</button></div></div>
      <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <button className="btn btn-ghost" onClick={() => setPreset(1)}>Today</button><button className="btn btn-ghost" onClick={() => { const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); const value = yesterday.toISOString().slice(0, 10); setFilters((current) => ({ ...current, from: value, to: value })); }}>Yesterday</button><button className="btn btn-ghost" onClick={() => setPreset(7)}>Last 7 Days</button><button className="btn btn-ghost" onClick={() => setPreset(30)}>Last 30 Days</button>
        <div className="sm:col-span-2 lg:col-span-5 grid gap-3 sm:grid-cols-4"><div><label className="label">From</label><input type="date" className="input" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></div><div><label className="label">To</label><input type="date" className="input" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></div><div><label className="label">Campaign</label><select className="input" value={filters.campaignId} onChange={(event) => setFilters({ ...filters, campaignId: event.target.value })}><option value="">All campaigns</option>{campaigns.data?.items.map((item) => <option key={item.id || item._id} value={item.id || item._id}>{item.campaignName}</option>)}</select></div><div><label className="label">BDE</label><select className="input" value={filters.bdeId} onChange={(event) => setFilters({ ...filters, bdeId: event.target.value })}><option value="">All BDEs</option>{bdes.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div></div>
      </section>
      {reports.error && <ErrorBox text={reports.error} onRetry={reports.reload} />}
      {reports.loading && !reports.data ? <Skeleton className="h-40 w-full" /> : <>
        <section className="card overflow-x-auto">
          <div ref={pngReportRef} className="min-w-[1050px] bg-white p-6 text-slate-900">
            <div className="mb-5 flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
              <div><h2 className="text-2xl font-extrabold">Calling Report</h2><p className="mt-1 text-sm">Date range: {dateRangeLabel}</p></div>
              <p className="text-sm font-semibold">Generated: {new Date().toLocaleDateString('en-IN')}</p>
            </div>
            <table className="w-full border-collapse text-sm">
              <thead><tr>{['SL.No', 'Name', 'Answered Calls', 'Missed Calls', 'Total Calls', 'Total Call Duration', 'Total Interested'].map((heading) => <th key={heading} style={{ border: '1px solid #94a3b8', background: '#e2e8f0', padding: '10px', textAlign: 'left', whiteSpace: 'nowrap' }}>{heading}</th>)}</tr></thead>
              <tbody>
                {bdeSummary.map((row, index) => <tr key={`${row.name}-${index}`}>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px' }}>{index + 1}</td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px', fontWeight: 600 }}>{row.name}</td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px' }}>{row.answeredCalls}</td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px' }}>{row.missedCalls}</td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px' }}>{row.totalCalls}</td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px' }}>{duration(row.talkSeconds)}</td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '9px' }}>{row.interested}</td>
                </tr>)}
                {!bdeSummary.length && <tr><td colSpan={7} style={{ border: '1px solid #cbd5e1', padding: '14px', textAlign: 'center' }}>No calls found for this date range and selection.</td></tr>}
                {!!bdeSummary.length && <tr>
                  <td colSpan={2} style={{ border: '1px solid #94a3b8', background: '#f1f5f9', padding: '9px', fontWeight: 700 }}>Total</td>
                  <td style={{ border: '1px solid #94a3b8', background: '#f1f5f9', padding: '9px', fontWeight: 700 }}>{bdeSummary.reduce((total, row) => total + row.answeredCalls, 0)}</td>
                  <td style={{ border: '1px solid #94a3b8', background: '#f1f5f9', padding: '9px', fontWeight: 700 }}>{bdeSummary.reduce((total, row) => total + row.missedCalls, 0)}</td>
                  <td style={{ border: '1px solid #94a3b8', background: '#f1f5f9', padding: '9px', fontWeight: 700 }}>{bdeSummary.reduce((total, row) => total + row.totalCalls, 0)}</td>
                  <td style={{ border: '1px solid #94a3b8', background: '#f1f5f9', padding: '9px', fontWeight: 700 }}>{duration(bdeSummary.reduce((total, row) => total + row.talkSeconds, 0))}</td>
                  <td style={{ border: '1px solid #94a3b8', background: '#f1f5f9', padding: '9px', fontWeight: 700 }}>{bdeSummary.reduce((total, row) => total + row.interested, 0)}</td>
                </tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[
          ['Total Campaigns', summary?.totalCampaigns || 0, FiUsers], ['Total Leads', summary?.totalLeads || 0, FiPhone], ['Total Calls', summary?.totalCalls || 0, FiPhoneCall], ['Answered Calls', summary?.answeredCalls || 0, FiPhoneCall], ['Missed / Unanswered', summary?.unansweredCalls || 0, FiPhoneOff], ['Total Talk Time', duration(summary?.totalTalkTimeSeconds || 0), FiClock],
        ].map(([label, value, Icon]: any) => <div key={label} className="card flex items-center gap-3 p-4"><div className="rounded-lg bg-crimson-50 p-3 text-crimson-700"><Icon size={20} /></div><div><div className="text-xs text-slate-500">{label}</div><div className="text-xl font-bold">{value}</div></div></div>)}</section>
        <section className="card overflow-x-auto"><table className="w-full min-w-[1400px]"><thead><tr>{['BDE Name', 'BDE ID', 'Campaign', 'Assigned Leads', 'Total Calls', 'Answered', 'Unanswered', 'Total Talk Time', 'Average Duration', 'Interested', 'Not Interested', 'Follow-ups', 'Converted'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{rows.map((row: any, index: number) => <tr key={`${row.bdeId}-${row.campaignId}-${index}`}><td className="td font-semibold">{row.bdeName}</td><td className="td">{row.bdeId}</td><td className="td">{row.campaignName || '—'}</td><td className="td">{row.assignedLeads || '—'}</td><td className="td">{row.totalCalls}</td><td className="td">{row.answeredCalls}</td><td className="td">{row.unansweredCalls}</td><td className="td">{duration(row.talkSeconds)}</td><td className="td">{duration(row.averageDurationSeconds)}</td><td className="td">{row.interested}</td><td className="td">{row.notInterested}</td><td className="td">{row.followUps}</td><td className="td">{row.converted}</td></tr>)}</tbody></table></section>
        <section className="card overflow-x-auto"><div className="border-b border-slate-100 px-4 py-3"><h2 className="font-bold">Complete Calling History</h2></div><table className="w-full min-w-[1100px]"><thead><tr>{['BDE', 'Customer', 'Mobile', 'Campaign', 'Date', 'Duration', 'Status', 'Disposition', 'Remarks'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{(reports.data?.history || []).map((call: any) => <tr key={call._id}><td className="td">{call.bdeId?.name || '—'}</td><td className="td font-semibold">{call.customerName}</td><td className="td">{call.customerNumber}</td><td className="td">{call.campaignId?.campaignName || '—'}</td><td className="td">{call.callDate}</td><td className="td">{duration(call.callDurationSeconds)}</td><td className="td">{call.callStatus}</td><td className="td">{call.disposition}</td><td className="td">{call.remarks || '—'}</td></tr>)}</tbody></table></section>
      </>}
    </div>
  );
}
