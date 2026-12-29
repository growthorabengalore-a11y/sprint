import { forwardRef, useMemo, useRef, useState } from 'react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { FiDownload, FiRefreshCw } from 'react-icons/fi';
import { useFetch } from '../../components/useFetch';
import { ErrorBox, Skeleton, StatusBadge, toast } from '../../components/ui';
import { fmtMinutes, inr, pct, fmtDate, rangeFor, monthWeeks, payCell, nowStamp, addDays, lastOfMonth } from '../../utils/format';
import { downloadPng } from '../../utils/exportPng';
import RangeSprintPng from '../../reports/RangeSprintPng';
import PerformerSprintPng from '../../reports/PerformerSprintPng';

const KINDS = [['1w', '1-week report'], ['2w', '2-week report'], ['3w', '3-week report'], ['month', '1-month report'], ['week1', 'Week 1'], ['week2', 'Week 2'], ['week3', 'Week 3'], ['week4', 'Week 4'], ['week5', 'Week 5'], ['custom', 'Custom range']];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function PerformanceReports() {
  const settings = useFetch('/settings/public');
  const ws = settings.data?.settings?.weekStartDay ?? 1;
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear()); const [month, setMonth] = useState(now.getMonth());
  const [kind, setKind] = useState('month'); const [custom, setCustom] = useState({ from: '', to: '' });
  const [emp, setEmp] = useState(''); const [busy, setBusy] = useState<'report' | 'performers' | 'weekly' | 'monthly' | null>(null);
  const range = rangeFor(kind, year, month, ws, custom);
  const ready = !!range.from && !!range.to && range.from <= range.to;
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const defaultWeeklyRange = useMemo(() => {
    const date = new Date(`${todayKey}T00:00:00Z`);
    const from = addDays(todayKey, -((date.getUTCDay() - 1 + 7) % 7));
    return { from, to: addDays(from, 5) };
  }, [todayKey]);
  const [weeklyDates, setWeeklyDates] = useState<{ from: string; to: string } | null>(null);
  const weeklyRange = weeklyDates || defaultWeeklyRange;
  const weeklyDateSpan = weeklyRange.from && weeklyRange.to
    ? (Date.parse(`${weeklyRange.to}T00:00:00Z`) - Date.parse(`${weeklyRange.from}T00:00:00Z`)) / 86_400_000 + 1
    : 0;
  const weeklyReady = !!weeklyRange.from && !!weeklyRange.to && weeklyRange.from <= weeklyRange.to && weeklyDateSpan <= 400;
  const [weeklyYear, weeklyMonth] = weeklyRange.from.split('-').map(Number);
  const monthlyRange = weeklyRange.from ? {
    from: `${weeklyYear}-${String(weeklyMonth).padStart(2, '0')}-01`,
    to: lastOfMonth(weeklyYear, weeklyMonth - 1),
  } : { from: '', to: '' };
  const monthlyReady = !!monthlyRange.from && !!monthlyRange.to;
  const monthlyWeekCount = 4;
  const monthlyTalkTarget = monthlyWeekCount * 600;
  const monthlyLeadsTarget = monthlyWeekCount * 14;
  const emps = useFetch('/employees', { limit: 200 });
  const { data, loading, error, reload } = useFetch(ready ? '/sprints/report' : null, { ...range, employeeId: emp || undefined });
  const weeklyReport = useFetch(weeklyReady ? '/sprints/report' : null, { ...weeklyRange, employeeId: emp || undefined });
  const monthlyReport = useFetch(monthlyReady ? '/sprints/report' : null, { ...monthlyRange, employeeId: emp || undefined });
  const weeklyDataMatchesRange = weeklyReport.data?.from === weeklyRange.from && weeklyReport.data?.to === weeklyRange.to;
  const monthlyDataMatchesRange = monthlyReport.data?.from === monthlyRange.from && monthlyReport.data?.to === monthlyRange.to;
  const png = useRef<HTMLDivElement>(null);
  const performerPng = useRef<HTMLDivElement>(null);
  const weeklyPng = useRef<HTMLDivElement>(null);
  const weeklyRows = useMemo(() => (weeklyDataMatchesRange && monthlyDataMatchesRange ? weeklyReport.data?.employees || [] : []).map((employee: any) => {
    const monthlyEmployee = monthlyReport.data?.employees.find((item: any) =>
      item._id === employee._id || item.employeeId === employee.employeeId);
    const monthlyTalkMinutes = monthlyEmployee?.talkMinutes || 0;
    const monthlyLeads = monthlyEmployee?.leads || 0;
    const monthlyTalkTarget = 600 * 4;
    const monthlyLeadsTarget = 14 * 4;
    return {
    name: employee.name,
    weeklyTalkMinutes: employee.talkMinutes,
    weeklyLeads: employee.leads,
    monthlyTalkMinutes,
    monthlyLeads,
    performance: (
      Math.min(monthlyTalkMinutes / monthlyTalkTarget, 1) +
      Math.min(monthlyLeads / monthlyLeadsTarget, 1)
    ) * 50,
  };
  }), [weeklyReport.data, monthlyReport.data, weeklyDataMatchesRange, monthlyDataMatchesRange]);
  const monthlyRows = useMemo(() => (monthlyDataMatchesRange ? monthlyReport.data?.employees || [] : []).map((employee: any) => ({
    name: employee.name,
    talkMinutes: employee.talkMinutes,
    leads: employee.leads,
    performance: (
      Math.min(employee.talkMinutes / monthlyTalkTarget, 1) +
      Math.min(employee.leads / monthlyLeadsTarget, 1)
    ) * 50,
  })), [monthlyReport.data, monthlyDataMatchesRange, monthlyTalkTarget, monthlyLeadsTarget]);
  const performerGroups = useMemo(() => {
    const employees = (data?.employees || []).map((employee: any) => {
      const totals = employee.rows.reduce((sum: any, row: any) => ({
        talk: sum.talk + (row.achieved?.talk || 0),
        talkTarget: sum.talkTarget + (row.projected?.talk || 0),
        leads: sum.leads + (row.achieved?.leads || 0),
        leadsTarget: sum.leadsTarget + (row.projected?.leads || 0),
        payments: sum.payments + (row.achieved?.pay || 0),
      }), { talk: 0, talkTarget: 0, leads: 0, leadsTarget: 0, payments: 0 });
      const metTalk = totals.talkTarget > 0 && totals.talk >= totals.talkTarget;
      const metLeads = totals.leadsTarget > 0 && totals.leads >= totals.leadsTarget;
      const targetProgress = [
        totals.talkTarget > 0 ? Math.min(totals.talk / totals.talkTarget, 1) : 0,
        totals.leadsTarget > 0 ? Math.min(totals.leads / totals.leadsTarget, 1) : 0,
      ];
      return { name: employee.name, ...totals, metTalk, metLeads, targetProgress: (targetProgress[0] + targetProgress[1]) / 2 };
    });
    const byName = (a: any, b: any) => a.name.localeCompare(b.name);
    return {
      paid: employees.filter((employee: any) => employee.payments > 0)
        .sort((a: any, b: any) => b.payments - a.payments || byName(a, b)),
      unpaidTargetAchievers: employees.filter((employee: any) =>
        employee.payments === 0 && employee.metTalk && employee.metLeads).sort(byName),
      unpaidTargetMissers: employees.filter((employee: any) =>
        employee.payments === 0 && !(employee.metTalk && employee.metLeads))
        .sort((a: any, b: any) => a.targetProgress - b.targetProgress || byName(a, b)),
    };
  }, [data]);
  const weekly = useMemo(() => {
    if (!data) return [];
    return monthWeeks(year, month, ws).map((w, i) => { const d = data.daily.filter((x: any) => x.date >= w.from && x.date <= w.to);
      const p = d.filter((x: any) => x.averagePerformance != null);
      return { week: `W${i + 1}`, talk: d.reduce((s: number, x: any) => s + x.talkMinutes, 0), leads: d.reduce((s: number, x: any) => s + x.leads, 0), payments: d.reduce((s: number, x: any) => s + x.payments, 0), perf: p.length ? Math.round(p.reduce((s: number, x: any) => s + x.averagePerformance, 0) / p.length * 100) / 100 : null }; });
  }, [data, year, month, ws]);
  const title = emp ? `${emps.data?.items.find((e: any) => e.id === emp)?.name || 'Employee'} - Sprint Report` : `${KINDS.find((k) => k[0] === kind)?.[1]} - Sprint Report`;
  const monthlyPng = useRef<HTMLDivElement>(null);
  const exp = async (kind: 'report' | 'performers' | 'weekly' | 'monthly') => {
    const node = kind === 'report' ? png.current : kind === 'performers' ? performerPng.current : kind === 'weekly' ? weeklyPng.current : monthlyPng.current;
    if (!node) return;
    setBusy(kind);
    try {
      const filename = kind === 'report' ? `${title}-${range.from}_${range.to}.png`
        : kind === 'performers' ? `Sprint-Performers-${range.from}_${range.to}.png`
          : kind === 'weekly' ? `Weekly-Talk-Time-Leads-${weeklyRange.from}_${weeklyRange.to}.png`
            : `Monthly-Talk-Time-Leads-${monthlyRange.from}_${monthlyRange.to}.png`;
      await downloadPng(node, filename);
    } catch { toast('PNG export failed', 'err'); }
    finally { setBusy(null); }
  };
  const sel = data?.employees?.[0];
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Performance Reports</h1>
      <div className="card grid grid-cols-2 gap-3 p-3 md:grid-cols-6">
        <div><label className="label">Month</label><select className="input" value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></div>
        <div><label className="label">Year</label><select className="input" value={year} onChange={(e) => setYear(+e.target.value)}>{Array.from({ length: 6 }, (_, i) => now.getFullYear() - 3 + i).map((y) => <option key={y}>{y}</option>)}</select></div>
        <div><label className="label">Range</label><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><label className="label">Employee</label><select className="input" value={emp} onChange={(e) => setEmp(e.target.value)}><option value="">All employees</option>{emps.data?.items.map((e: any) => <option key={e.id} value={e.id}>{e.name} ({e.employeeId})</option>)}</select></div>
        {kind === 'custom' && <><div><label className="label">From</label><input type="date" className="input" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></div><div><label className="label">To</label><input type="date" className="input" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></div></>}
        <div className="col-span-2 flex flex-wrap items-end gap-2 md:col-span-2"><button className="btn btn-ghost" onClick={reload}><FiRefreshCw /></button><button className="btn btn-primary flex-1" disabled={!data || busy !== null} onClick={() => exp('report')}><FiDownload /> {busy === 'report' ? 'Preparing…' : 'PNG'}</button><button className="btn btn-ghost flex-1" disabled={!data || busy !== null} onClick={() => exp('performers')}><FiDownload /> {busy === 'performers' ? 'Preparing…' : 'Performer PNG'}</button></div>
      </div>
      <div className="text-sm font-semibold text-crimson-700">{ready ? `${fmtDate(range.from)} → ${fmtDate(range.to)}` : 'Select a valid date range'}</div>
      {error && <ErrorBox text={error} onRetry={reload} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Total Talk Time', data && fmtMinutes(data.totals.talkMinutes)], ['Total Leads', data?.totals.leads], ['Confirmed Payments', data && inr(data.totals.confirmedPayments)], ['Overall (period) Performance', data && pct(data.overallPerformance)],
          ['Avg Daily Performance', data && pct(data.averageDailyPerformance)], ['Completed Sprint Days', data?.completedSprintDays], ['Missing Submissions', data?.missingSubmissions], ['Top Performer', data && (data.topPerformer ? `${data.topPerformer.name} · ${pct(data.topPerformer.performance)}` : 'No data')]].map(([k, v]) =>
          <div key={k as string} className="card p-4"><div className="text-xs font-semibold text-slate-500">{k}</div>{loading && !data ? <Skeleton className="mt-2 h-6 w-24" /> : <div className="break-words text-lg font-extrabold">{v as any}</div>}</div>)}
      </div>
      {data && <div className="grid gap-3 lg:grid-cols-2">
        <Chart title="Daily performance trend (%)"><LineChart data={data.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} /><YAxis domain={[0, 100]} fontSize={11} /><Tooltip /><Line type="monotone" dataKey="averagePerformance" name="Performance %" stroke="#9b1b30" strokeWidth={2} connectNulls /></LineChart></Chart>
        <Chart title="Leads over time"><BarChart data={data.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Bar dataKey="leads" fill="#1f3a6e" /></BarChart></Chart>
        <Chart title="Payments over time (₹)"><BarChart data={data.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v: any) => inr(v)} /><Bar dataKey="payments" fill="#b3213a" /></BarChart></Chart>
        <Chart title="Talk time over time (minutes)"><LineChart data={data.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v: any) => fmtMinutes(v)} /><Line type="monotone" dataKey="talkMinutes" name="Talk" stroke="#1f3a6e" strokeWidth={2} /></LineChart></Chart>
        <Chart title="Week-wise comparison (this month)"><BarChart data={weekly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="week" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend /><Bar dataKey="leads" fill="#1f3a6e" /><Bar dataKey="perf" name="Avg perf %" fill="#9b1b30" /></BarChart></Chart>
      </div>}
      <div className="card overflow-x-auto"><table className="w-full"><thead><tr>{['Rank', 'Name', 'Talk Time', 'Leads', 'Payments', 'Avg Daily %', 'Period %', 'Done days', 'Missing'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{data?.employees.map((e: any) => <tr key={e.employeeId} className="cursor-pointer hover:bg-crimson-50" onClick={() => setEmp(e._id)}><td className="td">{e.rank ?? '—'}</td><td className="td font-semibold">{e.name}</td><td className="td">{fmtMinutes(e.talkMinutes)}</td><td className="td">{e.leads}</td><td className="td">{inr(e.confirmedPayments)}</td><td className="td">{pct(e.averageDailyPerformance)}</td><td className="td font-bold">{pct(e.periodPerformance)}</td><td className="td">{e.completedDays}</td><td className="td">{e.missingSubmissions}</td></tr>)}
          {!data?.employees.length && !loading && <tr><td className="td text-center text-slate-500" colSpan={9}>No data</td></tr>}</tbody></table></div>
      <section className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div>
          <h2 className="font-bold">Weekly &amp; Monthly Talk Time / Leads Report</h2>
          <p className="mt-1 text-xs text-slate-500">
            Weekly targets are 10 hours and 14 leads. Monthly archived totals cover {fmtDate(monthlyRange.from)} to {fmtDate(monthlyRange.to)}; overall performance is measured against four-week targets of 40 hours and 56 leads.
          </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div><label className="label" htmlFor="weekly-report-from">From (Monday)</label><input id="weekly-report-from" type="date" className="input" value={weeklyRange.from} onChange={(event) => setWeeklyDates({ ...weeklyRange, from: event.target.value })} /></div>
            <div><label className="label" htmlFor="weekly-report-to">To (Saturday)</label><input id="weekly-report-to" type="date" className="input" value={weeklyRange.to} onChange={(event) => setWeeklyDates({ ...weeklyRange, to: event.target.value })} /></div>
            <button className="btn btn-ghost" disabled={!weeklyDataMatchesRange || !monthlyDataMatchesRange || weeklyReport.loading || monthlyReport.loading || !weeklyReady || busy !== null} onClick={() => exp('weekly')}>
            <FiDownload /> {busy === 'weekly' ? 'Preparing…' : 'Download Weekly PNG'}
            </button>
            <button className="btn btn-ghost" disabled={!monthlyDataMatchesRange || monthlyReport.loading || !monthlyReady || busy !== null} onClick={() => exp('monthly')}>
            <FiDownload /> {busy === 'monthly' ? 'Preparing…' : 'Download Monthly PNG'}
            </button>
          </div>
        </div>
        {weeklyRange.from > weeklyRange.to && <div className="px-3 pb-3 text-sm text-red-700">From date must be on or before To date.</div>}
        {weeklyDateSpan > 400 && <div className="px-3 pb-3 text-sm text-red-700">The weekly report date range cannot exceed 400 days.</div>}
        {weeklyReport.error && <div className="px-3 pb-3"><ErrorBox text={weeklyReport.error} onRetry={weeklyReport.reload} /></div>}
        {monthlyReport.error && <div className="px-3 pb-3"><ErrorBox text={monthlyReport.error} onRetry={monthlyReport.reload} /></div>}
        <table className="w-full">
          <thead><tr>{['Agent', 'Weekly Talk Time Target', 'Archived Talk Time (Week)', 'Weekly Leads Target', 'Archived Leads (Week)', 'Total Talk Time (Month)', 'Total Leads (Month)', 'Overall Performance (Month)'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{weeklyRows.map((row: any) => {
            return <tr key={row.employeeId}>
              <td className="td font-semibold">{row.name}</td>
              <td className="td">{fmtMinutes(600)}</td>
              <td className="td">{fmtMinutes(row.weeklyTalkMinutes)}</td>
              <td className="td">14</td>
              <td className="td">{row.weeklyLeads}</td>
              <td className="td">{fmtMinutes(row.monthlyTalkMinutes)}</td>
              <td className="td">{row.monthlyLeads}</td>
              <td className="td font-bold">{pct(row.performance)}</td>
            </tr>;
          })}
            {(weeklyReport.loading || monthlyReport.loading || !weeklyDataMatchesRange || !monthlyDataMatchesRange) && !weeklyRows.length && <tr><td className="td text-center text-slate-500" colSpan={8}>Loading weekly and monthly reports…</td></tr>}
            {weeklyDataMatchesRange && monthlyDataMatchesRange && !weeklyRows.length && !weeklyReport.loading && !monthlyReport.loading && <tr><td className="td text-center text-slate-500" colSpan={8}>No data</td></tr>}
          </tbody>
        </table>
      </section>
      {emp && sel && <div className="card overflow-x-auto"><div className="p-3 font-bold">{sel.name} — daily history</div><table className="w-full"><thead><tr>{['Date', 'Morning (plan)', 'Evening (achieved)', 'Performance', 'Status'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{sel.rows.map((r: any) => <tr key={r.date}><td className="td">{fmtDate(r.date)}</td><td className="td text-sm">{r.morning ? `${fmtMinutes(r.morning.talkTimeMinutes)} · ${r.morning.leads} · ${payCell(r.morning)}` : '—'}</td><td className="td text-sm">{r.evening ? `${fmtMinutes(r.evening.talkTimeMinutes)} · ${r.evening.leads} · ${payCell(r.evening)}` : '—'}</td><td className="td font-bold">{pct(r.performance)}</td><td className="td"><StatusBadge s={r.status} /></td></tr>)}</tbody></table></div>}
      {(data || weeklyReport.data || monthlyReport.data) && <div style={{ position: 'fixed', left: -12000, top: 0 }} aria-hidden>
        {data && <RangeSprintPng ref={png} data={data} title={title} />}
        {data && <PerformerSprintPng ref={performerPng} from={range.from} to={range.to} groups={performerGroups} />}
        <WeeklyTalkLeadsPng ref={weeklyPng} from={weeklyRange.from} to={weeklyRange.to} monthlyFrom={monthlyRange.from} monthlyTo={monthlyRange.to} rows={weeklyRows} />
        <MonthlyTalkLeadsPng ref={monthlyPng} from={monthlyRange.from} to={monthlyRange.to} weeks={monthlyWeekCount} talkTarget={monthlyTalkTarget} leadsTarget={monthlyLeadsTarget} rows={monthlyRows} />
      </div>}
    </div>
  );
}
function Chart({ title, children }: any) { return <div className="card p-3"><div className="mb-2 text-sm font-bold">{title}</div><div className="h-56"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></div>; }

const WeeklyTalkLeadsPng = forwardRef<HTMLDivElement, { from: string; to: string; monthlyFrom: string; monthlyTo: string; rows: { name: string; weeklyTalkMinutes: number; weeklyLeads: number; monthlyTalkMinutes: number; monthlyLeads: number; performance: number }[] }>(({ from, to, monthlyFrom, monthlyTo, rows }, ref) => {
  const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '9px 11px', fontSize: 13, textAlign: 'left' };
  return <div ref={ref} style={{ width: 1100, background: '#fff', fontFamily: 'Inter, Arial, sans-serif', color: '#1b2437', paddingBottom: 16 }}>
    <header style={{ background: '#1f3a6e', color: '#fff', padding: '18px 20px' }}>
      <div style={{ fontSize: 24, fontWeight: 800 }}>Weekly &amp; Monthly Talk Time / Leads Report</div>
      <div style={{ marginTop: 5, fontSize: 13 }}>WEEK: {fmtDate(from)} TO {fmtDate(to)} · MONTH: {fmtDate(monthlyFrom)} TO {fmtDate(monthlyTo)}</div>
    </header>
    <table style={{ width: 'calc(100% - 32px)', margin: 16, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>{['Agent', 'Weekly Talk Time Target', 'Archived Talk Time (Week)', 'Weekly Leads Target', 'Archived Leads (Week)', 'Total Talk Time (Month)', 'Total Leads (Month)', 'Overall Performance (Month)'].map((heading) => <th key={heading} style={{ ...cell, fontWeight: 800 }}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={`${row.name}-${index}`} style={{ background: index % 2 ? '#f8fafc' : '#fff' }}>
        <td style={{ ...cell, fontWeight: 700 }}>{row.name}</td>
        <td style={cell}>{fmtMinutes(600)}</td>
        <td style={cell}>{fmtMinutes(row.weeklyTalkMinutes)}</td>
        <td style={cell}>14</td>
        <td style={cell}>{row.weeklyLeads}</td>
        <td style={cell}>{fmtMinutes(row.monthlyTalkMinutes)}</td>
        <td style={cell}>{row.monthlyLeads}</td>
        <td style={{ ...cell, fontWeight: 800 }}>{pct(row.performance)}</td>
      </tr>)}
        {!rows.length && <tr><td colSpan={8} style={{ ...cell, textAlign: 'center', color: '#64748b' }}>No data</td></tr>}
      </tbody>
    </table>
    <footer style={{ padding: '0 20px', fontSize: 11, color: '#64748b' }}>Generated: {nowStamp()} (IST)</footer>
  </div>;
});

const MonthlyTalkLeadsPng = forwardRef<HTMLDivElement, {
  from: string;
  to: string;
  weeks: number;
  talkTarget: number;
  leadsTarget: number;
  rows: { name: string; talkMinutes: number; leads: number; performance: number }[];
}>(({ from, to, weeks, talkTarget, leadsTarget, rows }, ref) => {
  const cell: React.CSSProperties = { border: '1px solid #cfd6e4', padding: '9px 11px', fontSize: 13, textAlign: 'left' };
  return <div ref={ref} style={{ width: 1100, background: '#fff', fontFamily: 'Inter, Arial, sans-serif', color: '#1b2437', paddingBottom: 16 }}>
    <header style={{ background: '#1f3a6e', color: '#fff', padding: '18px 20px' }}>
      <div style={{ fontSize: 24, fontWeight: 800 }}>Monthly Talk Time / Leads Report</div>
      <div style={{ marginTop: 5, fontSize: 13 }}>MONTH: {fmtDate(from)} TO {fmtDate(to)} · {weeks} WEEKLY TARGETS</div>
    </header>
    <table style={{ width: 'calc(100% - 32px)', margin: 16, borderCollapse: 'collapse' }}>
      <thead><tr style={{ background: '#dfe6f3' }}>{['Name', 'Total Talk Time Target', 'Archived Talk Time', 'Total Leads Target', 'Archived Leads', 'Performance'].map((heading) => <th key={heading} style={{ ...cell, fontWeight: 800 }}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={`${row.name}-${index}`} style={{ background: index % 2 ? '#f8fafc' : '#fff' }}>
        <td style={{ ...cell, fontWeight: 700 }}>{row.name}</td>
        <td style={cell}>{fmtMinutes(talkTarget)}</td>
        <td style={cell}>{fmtMinutes(row.talkMinutes)}</td>
        <td style={cell}>{leadsTarget}</td>
        <td style={cell}>{row.leads}</td>
        <td style={{ ...cell, fontWeight: 800 }}>{pct(row.performance)}</td>
      </tr>)}
        {!rows.length && <tr><td colSpan={6} style={{ ...cell, textAlign: 'center', color: '#64748b' }}>No data</td></tr>}
      </tbody>
    </table>
    <footer style={{ padding: '0 20px', fontSize: 11, color: '#64748b' }}>Weekly targets: 10 hours of talk time and 14 leads · Generated: {nowStamp()} (IST)</footer>
  </div>;
});
