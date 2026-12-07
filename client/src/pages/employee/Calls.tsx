import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { FiPhoneCall, FiClock, FiCalendar } from 'react-icons/fi';
import { api, errMsg } from '../../api';
import { useFetch } from '../../components/useFetch';
import { Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';

type Lead = { id: string; customerName: string; mobileNumber: string; alternateNumber: string; companyName: string; directorName: string; paidUpCapital: string; incorporationDate: string; natureOfBusiness: string; email: string; state: string; city: string; address: string; leadStatus: string; nextFollowUpAt: string | null };
type Campaign = { id: string; _id?: string; campaignName: string; startDate: string; endDate: string; status: string };
type CallSession = { callSessionId: string; leadId: string; customerNumber: string; callInitiatedAt: string; lead: Lead; syncStatus?: string };
type NativeCallResult = { callStatus: string; callDurationSeconds: number | null; callStartTime: string | null; callEndTime: string | null; nativeCallEntryKey?: string; phoneAccountId?: string | null };

declare global {
  interface Window {
    GrowthoraAndroidCalls?: {
      postMessage: (message: string) => void;
    };
  }
}

const nativeCallSyncSupported = () => typeof window.GrowthoraAndroidCalls?.postMessage === 'function';
const postNativeCallMessage = (action: string, payload: Record<string, unknown> = {}) => {
  window.GrowthoraAndroidCalls?.postMessage(JSON.stringify({ action, ...payload }));
};

const durationText = (seconds: number | null) => {
  if (seconds == null) return 'Not recorded';
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return [h, m, s].map((value) => String(value).padStart(2, '0')).join(':');
};
const localDateTimeValue = (value: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function Calls() {
  const campaignsFetch = useFetch<{ items: Campaign[] }>('/calling/my/campaigns');
  const [campaignId, setCampaignId] = useState('');
  const [tab, setTab] = useState<'leads' | 'history' | 'followups'>('leads');
  const [search, setSearch] = useState('');
  const [callLead, setCallLead] = useState<Lead | null>(null);
  const [dialed, setDialed] = useState(false);
  const [followUpNeeded, setFollowUpNeeded] = useState(false);
  const [activeSession, setActiveSession] = useState<CallSession | null>(null);
  const [nativeCall, setNativeCall] = useState<NativeCallResult | null>(null);
  const [syncMessage, setSyncMessage] = useState('');
  const pendingSessions = useRef(new Map<string, CallSession>());
  const [historyPage, setHistoryPage] = useState(1);
  const [historyFilters, setHistoryFilters] = useState({ search: '', from: '', to: '', disposition: '' });
  const [busy, setBusy] = useState(false);
  const params = useMemo(() => ({ search, status: 'Assigned', limit: 100 }), [search]);
  const leadsFetch = useFetch<{ items: Lead[]; total: number }>(campaignId ? `/calling/my/campaigns/${campaignId}/leads` : null, params);
  const historyParams = useMemo(() => ({ ...historyFilters, campaignId, page: historyPage, limit: 25 }), [historyFilters, historyPage, campaignId]);
  const historyFetch = useFetch<{ items: any[]; total: number; page: number; limit: number }>('/calling/my/calls', historyParams);
  const followUps = useFetch<{ today: Lead[]; upcoming: Lead[]; overdue: Lead[] }>('/calling/my/follow-ups');
  const dispositions = useFetch<{ items: { id: string; name: string }[] }>('/calling/dispositions');

  useEffect(() => {
    let active = true;
    const handleNativeResult = async (result: any) => {
      if (!result?.callSessionId) return;
      let session = pendingSessions.current.get(result.callSessionId) || null;
      if (!session) {
        try {
          const { data } = await api.get('/calling/my/call-sessions/pending');
          const pending = data.items.find((item: any) => item.callSessionId === result.callSessionId);
          if (pending?.lead) {
            session = {
              callSessionId: pending.callSessionId,
              leadId: pending.leadId,
              customerNumber: pending.customerNumber,
              callInitiatedAt: pending.callInitiatedAt,
              lead: pending.lead,
              syncStatus: pending.syncStatus,
            };
            pendingSessions.current.set(session.callSessionId, session);
          }
        } catch (e) { toast(errMsg(e), 'err'); }
      }
      if (!session) return;
      if (result.status === 'matched') {
        try {
          const { data } = await api.post(`/calling/my/call-sessions/${session.callSessionId}/sync`, {
            nativeCallLogId: result.nativeCallLogId,
            nativeCallEntryKey: result.nativeCallEntryKey,
            nativeDeviceId: result.nativeDeviceId,
            phoneNumber: result.phoneNumber,
            nativeCallType: result.nativeCallType,
            callStartedAt: result.callStartedAt,
            durationSeconds: result.durationSeconds,
            phoneAccountId: result.phoneAccountId ?? null,
          });
          postNativeCallMessage('confirmCallSynced', { callSessionId: session.callSessionId, entryKey: result.nativeCallEntryKey });
          setActiveSession({ ...session, syncStatus: 'awaiting_disposition' });
          setCallLead(session.lead);
          setNativeCall({
            callStatus: data.call.callStatus,
            callDurationSeconds: data.call.callDurationSeconds,
            callStartTime: data.call.callStartTime,
            callEndTime: data.call.callEndTime,
            nativeCallEntryKey: result.nativeCallEntryKey,
            phoneAccountId: data.call.phoneAccountId || null,
          });
          setSyncMessage('Android call-log entry matched and synchronized.');
        } catch (e) {
          toast(errMsg(e), 'err');
          setActiveSession(session);
          setCallLead(session.lead);
          setSyncMessage('The Android call was found but could not be saved. Retry synchronization before entering the disposition.');
        }
        return;
      }
      setActiveSession(session);
      setCallLead(session.lead);
      setNativeCall(null);
      setSyncMessage(result.message || (result.status === 'not_found'
        ? 'No matching call-log entry found yet. Retry synchronization or complete the call manually.'
        : 'Automatic call-log synchronization is unavailable. Complete the call manually.'));
    };
    const onNativeResult = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      try { void handleNativeResult(typeof detail === 'string' ? JSON.parse(detail) : detail); }
      catch { toast('Could not read the Android call-sync result.', 'err'); }
    };
    window.addEventListener('growthora-native-call-result', onNativeResult);
    api.get('/calling/my/call-sessions/pending').then(({ data }) => {
      if (!active) return;
      const sessions = (data.items || []).map((item: any) => ({
        callSessionId: item.callSessionId,
        leadId: item.leadId,
        customerNumber: item.customerNumber,
        callInitiatedAt: item.callInitiatedAt,
        lead: item.lead,
        syncStatus: item.syncStatus,
      })).filter((item: CallSession) => item.callSessionId && item.lead);
      sessions.forEach((session: CallSession) => pendingSessions.current.set(session.callSessionId, session));
      const awaitingDisposition = sessions.find((session: CallSession) => session.syncStatus === 'awaiting_disposition');
      if (awaitingDisposition) {
        const saved = data.items.find((item: any) => item.callSessionId === awaitingDisposition.callSessionId);
        setActiveSession(awaitingDisposition);
        setCallLead(awaitingDisposition.lead);
        setNativeCall({
          callStatus: saved.callStatus,
          callDurationSeconds: saved.callDurationSeconds,
          callStartTime: saved.callStartTime,
          callEndTime: saved.callEndTime,
          phoneAccountId: saved.phoneAccountId || null,
        });
        setSyncMessage('Recovered synchronized call. Add its disposition and remarks.');
      }
      if (nativeCallSyncSupported()) {
        postNativeCallMessage('syncPendingSessions', { sessions: data.items || [] });
      } else {
        const pending = sessions.find((session: CallSession) => session.syncStatus === 'pending_call');
        if (pending) {
          setActiveSession(pending);
          setCallLead(pending.lead);
          setSyncMessage('This browser cannot read Android call logs. Enter the call outcome manually.');
        }
      }
    }).catch((e) => { if (active) toast(errMsg(e), 'err'); });
    return () => {
      active = false;
      window.removeEventListener('growthora-native-call-result', onNativeResult);
    };
  }, []);

  const callNow = async (lead: Lead) => {
    if (activeSession) {
      toast('Complete or disposition the pending call before starting another call.', 'err');
      return;
    }
    setBusy(true);
    setSyncMessage('');
    setNativeCall(null);
    try {
      const { data } = await api.post(`/calling/my/leads/${lead.id}/call-sessions`, { callInitiatedAt: new Date().toISOString() });
      const session: CallSession = { ...data.session, lead, syncStatus: 'pending_call' };
      setActiveSession(session);
      pendingSessions.current.set(session.callSessionId, session);
      const bridge = window.GrowthoraAndroidCalls;
      if (bridge?.postMessage) {
        postNativeCallMessage('startCall', { session: data.session });
        toast('Call session saved. Returning from the phone will start call-log sync.');
      } else {
        setCallLead(lead);
        setDialed(false);
        setFollowUpNeeded(false);
        setSyncMessage('Automatic call-log sync requires the Growthora Android app. You can still call and enter the result manually.');
        openDialer(lead);
      }
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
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
    const callStatus = nativeCall?.callStatus || String(form.get('callStatus') || 'Manual');
    const startValue = nativeCall?.callStartTime || String(form.get('callStartTime') || '');
    const endValue = nativeCall?.callEndTime || String(form.get('callEndTime') || '');
    const payload = {
      callStatus,
      callSource: 'web-manual',
      callStartTime: startValue ? new Date(startValue).toISOString() : '',
      callEndTime: endValue ? new Date(endValue).toISOString() : '',
      callDurationSeconds: nativeCall ? nativeCall.callDurationSeconds : callStatus === 'Connected' ? duration : 0,
      ...(activeSession ? { callSessionId: activeSession.callSessionId } : {}),
      disposition: String(form.get('disposition') || ''),
      remarks: String(form.get('remarks') || ''),
      followUpDate: String(form.get('followUpDate') || ''),
      followUpTime: String(form.get('followUpTime') || ''),
      nextAction: String(form.get('nextAction') || ''),
    };
    setBusy(true);
    try {
      await api.post(`/calling/my/leads/${callLead.id}/calls`, payload);
      if (activeSession) postNativeCallMessage('completeManualSession', { callSessionId: activeSession.callSessionId });
      setCallLead(null); setDialed(false); setActiveSession(null); setNativeCall(null); setSyncMessage('');
      if (activeSession) pendingSessions.current.delete(activeSession.callSessionId);
      await Promise.all([leadsFetch.reload(), historyFetch.reload(), followUps.reload()]);
      toast('Call record and disposition saved.');
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const queueLead = leadsFetch.data?.items[0] || null;
  const renderLead = (lead: Lead) => <div key={lead.id} className="rounded-lg border border-slate-200 p-3">
    <h3 className="font-semibold">{lead.companyName || lead.customerName}</h3>
    <p className="text-sm text-slate-600">{lead.mobileNumber} · {lead.nextFollowUpAt ? new Date(lead.nextFollowUpAt).toLocaleString() : 'No follow-up time'}</p>
  </div>;

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-extrabold">Calls</h1><p className="mt-1 text-sm text-slate-500">Manage assigned campaigns, call leads, and follow-ups using your Android phone's SIM.</p></div>
      {activeSession && !callLead && <section className="card flex flex-wrap items-center justify-between gap-3 border border-amber-200 bg-amber-50 p-4">
        <div><p className="font-semibold text-amber-900">A call session needs attention.</p><p className="text-sm text-amber-800">{activeSession.lead.companyName || activeSession.lead.customerName} · {activeSession.customerNumber}</p></div>
        <button className="btn btn-primary" onClick={() => setCallLead(activeSession.lead)}>Open call disposition</button>
      </section>}
      {campaignsFetch.error && <ErrorBox text={campaignsFetch.error} onRetry={campaignsFetch.reload} />}
      {campaignsFetch.loading && !campaignsFetch.data ? <Skeleton className="h-20 w-full" /> : <>
        <section className="card p-4"><label className="label" htmlFor="calling-campaign">Campaign</label><select id="calling-campaign" className="input" value={campaignId} onChange={(event) => setCampaignId(event.target.value)}><option value="">Select an assigned campaign</option>{campaignsFetch.data?.items.map((campaign) => <option key={campaign.id || campaign._id} value={campaign.id || campaign._id}>{campaign.campaignName}</option>)}</select></section>
        {!campaignsFetch.data?.items.length && <section className="card"><Empty text="No campaigns have been assigned to you yet." /></section>}
      </>}
      {campaignId && <>
        <section className="card p-2"><div className="flex flex-wrap gap-1">{(['leads', 'history', 'followups'] as const).map((item) => <button key={item} className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === item ? 'bg-crimson-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`} onClick={() => setTab(item)}>{item === 'leads' ? 'Assigned Leads' : item === 'history' ? 'Call History' : 'Follow-ups'}</button>)}</div></section>
        {tab === 'leads' && <>
          <div><label className="sr-only" htmlFor="lead-search">Search leads</label><input id="lead-search" className="input" placeholder="Search customer, mobile, or company" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
            <section className="card p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div><h2 className="font-bold">Next Contact</h2><p className="text-xs text-slate-500">{leadsFetch.data?.total || 0} assigned lead{leadsFetch.data?.total === 1 ? '' : 's'} remaining · {historyFetch.data?.total || 0} calls logged</p></div>
                {queueLead && !leadsFetch.loading && !leadsFetch.error && <button className="btn !bg-emerald-600 !text-white hover:!bg-emerald-700" disabled={busy || !!activeSession} onClick={() => void callNow(queueLead)}><FiPhoneCall /> Dial Now</button>}
              </div>
              {leadsFetch.loading ? <Skeleton className="h-48 w-full" /> : leadsFetch.error ? <ErrorBox text={leadsFetch.error} onRetry={leadsFetch.reload} /> : queueLead ? (
                <div className="space-y-3">
                  <div><h3 className="text-xl font-bold">{queueLead.companyName || queueLead.customerName}</h3><p className="text-sm text-slate-600">{queueLead.customerName}{queueLead.directorName ? ` · Director: ${queueLead.directorName}` : ''}</p></div>
                  <p className="text-lg font-semibold text-emerald-700">{queueLead.mobileNumber}</p>
                  <dl className="grid gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-slate-500">Nature of Business</dt><dd>{queueLead.natureOfBusiness || '—'}</dd></div>
                    <div><dt className="text-xs text-slate-500">Email</dt><dd>{queueLead.email || '—'}</dd></div>
                    <div><dt className="text-xs text-slate-500">Paid-up Capital</dt><dd>{queueLead.paidUpCapital || '—'}</dd></div>
                    <div><dt className="text-xs text-slate-500">Incorporated</dt><dd>{queueLead.incorporationDate || '—'}</dd></div>
                    <div><dt className="text-xs text-slate-500">Location</dt><dd>{[queueLead.city, queueLead.state].filter(Boolean).join(', ') || '—'}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Address</dt><dd>{queueLead.address || '—'}</dd></div>
                  </dl>
                </div>
              ) : <Empty text={search ? 'No pending leads match your search.' : 'All assigned leads have been dispositioned. Check Follow-ups or wait for more assignments.'} />}
            </section>
            <aside className="card p-4">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3"><h2 className="font-bold">Recent Call History</h2><button className="text-sm font-semibold text-crimson-700 underline" onClick={() => setTab('history')}>View all</button></div>
              {historyFetch.loading ? <Skeleton className="h-24 w-full" /> : historyFetch.error ? <ErrorBox text={historyFetch.error} onRetry={historyFetch.reload} /> : historyFetch.data?.items.length ? <div className="space-y-2">{historyFetch.data.items.slice(0, 6).map((call: any) => <div key={call._id} className="rounded-lg border border-slate-100 p-3"><div className="flex items-start justify-between gap-2"><p className="font-semibold">{call.customerName}</p><span className="text-xs text-slate-500">{durationText(call.callDurationSeconds)}</span></div><p className="text-xs text-slate-600">{call.disposition || call.callStatus} · {call.callDate}</p></div>)}</div> : <Empty text="No calls recorded for this campaign yet." />}
            </aside>
          </div>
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"><div><div className="font-bold">{callLead.mobileNumber}</div><div className="text-xs text-slate-500">{callLead.companyName || 'No company'}</div></div>{!nativeCall && <button type="button" className="btn btn-primary" onClick={() => openDialer(callLead)}><FiPhoneCall /> {dialed ? 'Open Phone Dialer Again' : 'Open Phone Dialer'}</button>}</div>
          {syncMessage && <div className={`rounded-lg border px-3 py-2 text-sm ${nativeCall ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><span>{syncMessage}</span>{activeSession && nativeCallSyncSupported() && !nativeCall && <button type="button" className="font-semibold underline" onClick={() => postNativeCallMessage('retrySync', { callSessionId: activeSession.callSessionId })}>Retry Synchronization</button>}</div>
          </div>}
          {nativeCall?.phoneAccountId && <p className="text-xs text-slate-500">Android SIM/account: {nativeCall.phoneAccountId}</p>}
          {!nativeCall && !dialed && !nativeCallSyncSupported() && <p className="text-xs text-amber-700">This browser cannot read Android call logs. Call from your SIM, then enter only the call information you can verify.</p>}
          <form className="space-y-3" onSubmit={saveCall}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Call Status</label><select name="callStatus" className="input" defaultValue={nativeCall?.callStatus || 'Manual'} disabled={!!nativeCall}><option value="Manual">Manual / Not verified</option><option value="Connected">Connected</option><option value="Not Answered">Not Answered</option><option value="Busy">Busy</option><option value="Missed">Missed</option><option value="Unknown">Unknown</option></select></div>
              <div><label className="label">Disposition</label><select name="disposition" className="input" required defaultValue="" onChange={(event) => setFollowUpNeeded(['Call Back', 'Follow-up Required'].includes(event.target.value))}><option value="">Select disposition</option>{dispositions.data?.items.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select></div>
              <div><label className="label">{nativeCall ? 'Android Call-Log Duration (HH:MM:SS)' : 'Connected Duration (HH:MM:SS)'}</label><input name="duration" className="input" placeholder="00:02:45" pattern="\d{1,2}:\d{2}:\d{2}" defaultValue={nativeCall ? durationText(nativeCall.callDurationSeconds) : ''} disabled={!!nativeCall} /></div>
              <div><label className="label">Next Action</label><input name="nextAction" className="input" maxLength={200} /></div>
              <div><label className="label">Call Start Time</label><input name="callStartTime" type="datetime-local" className="input" defaultValue={localDateTimeValue(nativeCall?.callStartTime || null)} readOnly={!!nativeCall} /></div>
              <div><label className="label">Call End Time</label><input name="callEndTime" type="datetime-local" className="input" defaultValue={localDateTimeValue(nativeCall?.callEndTime || null)} readOnly={!!nativeCall} /></div>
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
