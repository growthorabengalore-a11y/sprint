import { useRef, useState } from 'react';
import { FiDownload, FiRefreshCw } from 'react-icons/fi';
import { errMsg } from '../../api';
import { ErrorBox, Skeleton, toast } from '../../components/ui';
import { useFetch } from '../../components/useFetch';
import { fmtDate, fmtMinutes } from '../../utils/format';
import { downloadPng } from '../../utils/exportPng';
import EmployeeMeetingPng from '../../reports/EmployeeMeetingPng';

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
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export default function MeetingTimes() {
  const [range, setRange] = useState({ from: todayKey(), to: todayKey() });
  const [exporting, setExporting] = useState(false);
  const queryValid = !!range.from && !!range.to && range.from <= range.to;
  const { data, loading, error, reload } = useFetch<{ from: string; to: string; employees: Employee[]; items: Meeting[] }>(queryValid ? '/employee-meetings/admin' : null, range);
  const reportData = data?.from === range.from && data?.to === range.to ? data : null;
  const items = reportData?.items || [];
  const employees = reportData?.employees || [];
  const totalMinutes = items.reduce((total, item) => total + item.durationMinutes, 0);
  const reportRef = useRef<HTMLDivElement>(null);
  const exportPng = async () => {
    if (!reportRef.current || !employees.length) return;
    setExporting(true);
    try {
      await downloadPng(reportRef.current, `Employee-Meeting-Times-${range.from}_${range.to}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-extrabold">Employees Time Management</h1><p className="text-sm text-slate-500">Review BDE client, company, physical and conference meetings.</p></div>
      <div className="card grid gap-3 p-3 sm:grid-cols-[1fr_1fr_auto_auto]">
        <div><label className="label" htmlFor="meeting-report-from">From date</label><input id="meeting-report-from" type="date" className="input" value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} /></div>
        <div><label className="label" htmlFor="meeting-report-to">To date</label><input id="meeting-report-to" type="date" className="input" value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} /></div>
        <button type="button" className="btn btn-ghost self-end" disabled={!queryValid || loading} onClick={() => void reload()}><FiRefreshCw />Refresh</button>
        <button type="button" className="btn btn-primary self-end" disabled={!employees.length || exporting} onClick={() => void exportPng()}><FiDownload />{exporting ? 'Preparing…' : 'Download PNG report'}</button>
      </div>
      {!queryValid && <ErrorBox text="Choose a valid date range; the start date must not be after the end date." />}
      {error && <ErrorBox text={error} onRetry={() => void reload()} />}
      {queryValid && reportData && <p className="text-sm font-semibold text-crimson-700">{fmtDate(range.from)} → {fmtDate(range.to)} · {items.length} meetings · {fmtMinutes(totalMinutes)} total time</p>}
      <section className="card overflow-x-auto">
        {loading && !reportData ? <div className="p-4"><Skeleton className="h-10 w-full" /></div> : !items.length ? <div className="p-4 text-sm text-slate-500">No meeting entries in this date range.</div> : (
          <table className="w-full min-w-[1150px]"><thead><tr>{['Date', 'BDE / submitted by', 'Meeting attended', 'From', 'To', 'Total time spent', 'Company', 'Client', 'All attendees'].map((heading) => <th key={heading} className="th">{heading}</th>)}</tr></thead>
            <tbody>{items.map((item) => <tr key={item.id}>
              <td className="td">{fmtDate(item.dateKey)}</td>              <td className="td font-semibold">{item.submittedBy?.name || '—'}</td>
              <td className="td">{item.meetingType}</td><td className="td">{item.fromTime}</td><td className="td">{item.toTime}</td><td className="td">{fmtMinutes(item.durationMinutes)}</td>
              <td className="td">{item.companyName}</td><td className="td">{item.clientName}</td><td className="td">{item.attendees.join(', ') || '—'}</td>
            </tr>)}</tbody>
          </table>
        )}
      </section>
      {!!reportData && <div className="pointer-events-none fixed -left-[12000px] top-0" aria-hidden="true"><EmployeeMeetingPng ref={reportRef} from={range.from} to={range.to} employees={employees} items={items} /></div>}
    </div>
  );
}
