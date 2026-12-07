import { FormEvent, useMemo, useState } from 'react';
import { FiPhone, FiPhoneCall, FiClock, FiCalendar } from 'react-icons/fi';
import { api, errMsg } from '../../api';
import { useFetch } from '../../components/useFetch';
import { Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';

type Lead = { id: string; customerName: string; mobileNumber: string; alternateNumber: string; companyName: string; directorName: string; paidUpCapital: string; incorporationDate: string; natureOfBusiness: string; email: string; state: string; city: string; address: string; leadStatus: string; nextFollowUpAt: string | null };
type Campaign = { id: string; _id?: string; campaignName: string; startDate: string; endDate: string; status: string };

const durationText = (seconds: number | null) => {
  if (seconds == null) return 'Not recorded';
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return [h, m, s].map((value) => String(value).padStart(2, '0')).join(':');
};

export default function Calls() {
  const campaignsFetch = useFetch<{ items: Campaign[] }>('/calling/my/campaigns');
  const [campaignId, setCampaignId] = useState('');
  const [tab, setTab] = useState<'leads' | 'history' | 'followups'>('leads');
  const [search, setSearch] = useState('');
  const [callLead, setCallLead] = useState<Lead | null>(null);
  const [dialed, setDialed] = useState(false);
  const [followUpNeeded, setFollowUpNeeded] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyFilters, setHistoryFilters] = useState({ search: '', from: '', to: '', disposition: '' });
  const [busy, setBusy] = useState(false);
  const params = useMemo(() => ({ search }), [search]);
  const leadsFetch = useFetch<{ items: Lead[]; total: number }>(campaignId ? `/calling/my/campaigns/${campaignId}/leads` : null, params);
  const historyParams = useMemo(() => ({ ...historyFilters, campaignId, page: historyPage, limit: 25 }), [historyFilters, historyPage, campaignId]);
  const historyFetch = useFetch<{ items: any[]; total: number; page: number; limit: number }>('/calling/my/calls', historyParams);
  const followUps = useFetch<{ today: Lead[]; upcoming: Lead[]; overdue: Lead[] }>('/calling/my/follow-ups');
  const dispositions = useFetch<{ items: { id: string; name: string }[] }>('/calling/dispositions');

  const callNow = (lead: Lead) => {
    setCallLead(lead);
    setDialed(false);
    setFollowUpNeeded(false);
  };
  const openDialer = (lead: Lead) => {
    window.location.href = `tel:${lead.mobileNumber.replace(/[^\d+]/g, '')}`;
    setDialed(true);
  };
  const saveCall = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!callLead) return;
    const form = new FormData(event.currentTarget);
    const parts = String(form.get('duration') || '').split(':').map((value) => Number(value));
    let duration: number | null = null;
    if (parts.length === 3 && parts.every((value) => Number.isInteger(value) && value >= 0)) duration = parts[0] * 3600 + parts[1] * 60 + parts[2];
    const callStatus = String(form.get('callStatus') || 'Manual');
    const startValue = String(form.get('callStartTime') || '');
    const endValue = String(form.get('callEndTime') || '');
    const payload = {
      callStatus,
      callSource: 'web-manual',
      callStartTime: startValue ? new Date(startValue).toISOString() : '',
      callEndTime: endValue ? new Date(endValue).toISOString() : '',
      callDurationSeconds: callStatus === 'Connected' ? duration : 0,
      disposition: String(form.get('disposition') || ''),
      remarks: String(form.get('remarks') || ''),
      followUpDate: String(form.get('followUpDate') || ''),
      followUpTime: String(form.get('followUpTime') || ''),
      nextAction: String(form.get('nextAction') || ''),
    };
    setBusy(true);
    try {
      await api.post(`/calling/my/leads/${callLead.id}/calls`, payload);
      setCallLead(null); setDialed(false);
      await Promise.all([leadsFetch.reload(), historyFetch.reload(), followUps.reload()]);
      toast('Call record and disposition saved.');
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const renderLead = (lead: Lead) => <div key={lead.id} className="card p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-bold">{lead.companyName || lead.customerName}</h3><p className="text-sm text-slate-600">{lead.directorName || lead.customerName} · {lead.mobileNumber}</p><p className="mt-1 text-xs text-slate-500">{lead.natureOfBusiness || 'No business type'} · {lead.city || 'No city'}, {lead.state || 'No state'} · {lead.leadStatus}</p><p className="mt-1 text-xs text-slate-500">{lead.address || 'No address'}{lead.paidUpCapital ? ` · Paid-up capital: ${lead.paidUpCapital}` : ''}{lead.incorporationDate ? ` · Incorporated: ${lead.incorporationDate}` : ''}</p></div>
      <button className="btn btn-primary" onClick={() => callNow(lead)}><FiPhone /> Call Now</button>
    </div>
  </div>;

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-extrabold">Calls</h1><p className="mt-1 text-sm text-slate-500">Manage assigned campaigns, call leads, and follow-ups using your Android phone's SIM.</p></div>
      {campaignsFetch.error && <ErrorBox text={campaignsFetch.error} onRetry={campaignsFetch.reload} />}
      {campaignsFetch.loading && !campaignsFetch.data ? <Skeleton className="h-20 w-full" /> : <>
        <section className="card p-4"><label className="label" htmlFor="calling-campaign">Campaign</label><select id="calling-campaign" className="input" value={campaignId} onChange={(event) => setCampaignId(event.target.value)}><option value="">Select an assigned campaign</option>{campaignsFetch.data?.items.map((campaign) => <option key={campaign.id || campaign._id} value={campaign.id || campaign._id}>{campaign.campaignName}</option>)}</select></section>
        {!campaignsFetch.data?.items.length && <section className="card"><Empty text="No campaigns have been assigned to you yet." /></section>}
      </>}
      {campaignId && <>
        <section className="card p-2"><div className="flex flex-wrap gap-1">{(['leads', 'history', 'followups'] as const).map((item) => <button key={item} className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === item ? 'bg-crimson-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`} onClick={() => setTab(item)}>{item === 'leads' ? 'Assigned Leads' : item === 'history' ? 'Call History' : 'Follow-ups'}</button>)}</div></section>
        {tab === 'leads' && <>
          <div><label className="sr-only" htmlFor="lead-search">Search leads</label><input id="lead-search" className="input" placeholder="Search customer, mobile, or company" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          {leadsFetch.loading ? <Skeleton className="h-32 w-full" /> : leadsFetch.error ? <ErrorBox text={leadsFetch.error} onRetry={leadsFetch.reload} /> : <div className="grid gap-3">{leadsFetch.data?.items.map(renderLead)}</div>}
          {!leadsFetch.loading && !leadsFetch.data?.items.length && <section className="card"><Empty text="No leads match this view." /></section>}
        </>}
        {tab === 'history' && <section className="space-y-3">
          <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <input className="input" placeholder="Search customer or number" value={historyFilters.search} onChange={(event) => { setHistoryFilters({ ...historyFilters, search: event.target.value }); setHistoryPage(1); }} />
            <input className="input" type="date" value={historyFilters.from} onChange={(event) => { setHistoryFilters({ ...historyFilters, from: event.target.value }); setHistoryPage(1); }} />
            <input className="input" type="date" value={historyFilters.to} onChange={(event) => { setHistoryFilters({ ...historyFilters, to: event.target.value }); setHistoryPage(1); }} />
            <select className="input" value={historyFilters.disposition} onChange={(event) => { setHistoryFilters({ ...historyFilters, disposition: event.target.value }); setHistoryPage(1); }}><option value="">All dispositions</option>{dispositions.data?.items.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
          </div>
          <div className="card overflow-x-auto">{historyFetch.loading ? <Skeleton className="m-4 h-24 w-full" /> : historyFetch.error ? <ErrorBox text={historyFetch.error} onRetry={historyFetch.reload} /> : <table className="w-full min-w-[1100px]"><thead><tr>{['Customer', 'Mobile', 'Campaign', 'Date', 'Duration', 'Status', 'Disposition', 'Remarks', 'Follow-up'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{historyFetch.data?.items.map((call: any) => <tr key={call._id}><td className="td font-semibold">{call.customerName}</td><td className="td">{call.customerNumber}</td><td className="td">{call.campaignId?.campaignName || '—'}</td><td className="td">{call.callDate}</td><td className="td">{durationText(call.callDurationSeconds)}</td><td className="td">{call.callStatus}</td><td className="td">{call.disposition}</td><td className="td">{call.remarks || '—'}</td><td className="td">{call.followUpDate || '—'}</td></tr>)}</tbody></table>}</div>
          <div className="flex items-center justify-end gap-2"><button className="btn btn-ghost" disabled={historyPage <= 1} onClick={() => setHistoryPage((page) => page - 1)}>Previous</button><span className="text-sm text-slate-500">Page {historyPage}</span><button className="btn btn-ghost" disabled={(historyFetch.data?.total || 0) <= historyPage * 25} onClick={() => setHistoryPage((page) => page + 1)}>Next</button></div>
        </section>}
        {tab === 'followups' && <section className="grid gap-4 lg:grid-cols-3">{([
          ['Overdue', followUps.data?.overdue || [], 'text-red-700'],
          ['Today', followUps.data?.today || [], 'text-amber-700'],
          ['Upcoming', followUps.data?.upcoming || [], 'text-emerald-700'],
        ] as [string, Lead[], string][]).map(([title, items, color]) => <div key={title} className="card p-4"><h2 className={`font-bold ${color}`}>{title}</h2><div className="mt-3 space-y-2">{items.length ? items.map(renderLead) : <p className="text-sm text-slate-500">No {title.toLowerCase()} follow-ups.</p>}</div></div>)}</section>}
      </>}

      {callLead && <Modal title={`Call ${callLead.customerName}`} wide onClose={() => setCallLead(null)}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"><div><div className="font-bold">{callLead.mobileNumber}</div><div className="text-xs text-slate-500">{callLead.companyName || 'No company'}</div></div><button className="btn btn-primary" onClick={() => openDialer(callLead)}><FiPhoneCall /> Open Phone Dialer</button></div>
          {!dialed && <p className="text-xs text-amber-700">This opens your phone dialer. The website does not mark the call answered or add a fake duration.</p>}
          <form className="space-y-3" onSubmit={saveCall}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Call Status</label><select name="callStatus" className="input" defaultValue="Manual"><option value="Manual">Manual / Not verified</option><option value="Connected">Connected</option><option value="Not Answered">Not Answered</option><option value="Busy">Busy</option><option value="Missed">Missed</option><option value="Unknown">Unknown</option></select></div>
              <div><label className="label">Disposition</label><select name="disposition" className="input" required defaultValue="" onChange={(event) => setFollowUpNeeded(['Call Back', 'Follow-up Required'].includes(event.target.value))}><option value="">Select disposition</option>{dispositions.data?.items.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></div>
              <div><label className="label">Actual Connected Duration (HH:MM:SS)</label><input name="duration" className="input" placeholder="00:02:45" pattern="\d{1,2}:\d{2}:\d{2}" /></div>
              <div><label className="label">Next Action</label><input name="nextAction" className="input" maxLength={200} /></div>
              <div><label className="label">Call Start Time</label><input name="callStartTime" type="datetime-local" className="input" /></div>
              <div><label className="label">Call End Time</label><input name="callEndTime" type="datetime-local" className="input" /></div>
            </div>
            <div><label className="label">Remarks</label><textarea name="remarks" className="input min-h-20" maxLength={2000} /></div>
            {followUpNeeded && <div className="grid gap-3 sm:grid-cols-2"><div><label className="label">Follow-up Date</label><input name="followUpDate" type="date" className="input" required /></div><div><label className="label">Follow-up Time</label><input name="followUpTime" type="time" className="input" required /></div></div>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className="btn btn-ghost" onClick={() => setCallLead(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save Call Record'}</button></div>
          </form>
        </div>
      </Modal>}
    </div>
  );
}
