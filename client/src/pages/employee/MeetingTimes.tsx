import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { FiEdit2, FiPlus, FiRefreshCw } from 'react-icons/fi';
import { api, errMsg } from '../../api';
import { Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';
import { useFetch } from '../../components/useFetch';
import { fmtDate, fmtMinutes } from '../../utils/format';

type Meeting = {
  id: string;
  dateKey: string;
  meetingType: string;
  fromTime: string;
  toTime: string;
  durationMinutes: number;
  companyName: string;
  clientName: string;
  submittedBy: { name: string } | null;
  attendees: string[];
  createdAt: string;
  editableUntil: string;
  editable: boolean;
};
type MeetingInput = {
  dateKey: string;
  meetingType: string;
  fromTime: string;
  toTime: string;
  companyName: string;
  clientName: string;
  attendeeNames: string[];
};
const meetingTypes = ['G-Meet', 'Physical Meet', 'Conference', 'Company Meeting'];
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const duration = (fromTime: string, toTime: string) => {
  if (!fromTime || !toTime) return 0;
  const minutes = (time: string) => { const [hours, mins] = time.split(':').map(Number); return hours * 60 + mins; };
  return Math.max(0, minutes(toTime) - minutes(fromTime));
};

function MeetingForm({ initial, busy, onClose, onSubmit }: {
  initial?: Meeting;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: MeetingInput) => Promise<void>;
}) {
  const [dateKey, setDateKey] = useState(initial?.dateKey || todayKey());
  const [meetingType, setMeetingType] = useState(initial?.meetingType || meetingTypes[0]);
  const [fromTime, setFromTime] = useState(initial?.fromTime || '');
  const [toTime, setToTime] = useState(initial?.toTime || '');
  const [companyName, setCompanyName] = useState(initial?.companyName || '');
  const [clientName, setClientName] = useState(initial?.clientName || '');
  const [attendeeNames, setAttendeeNames] = useState((initial?.attendees || []).join(', '));
  const totalMinutes = duration(fromTime, toTime);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!totalMinutes) {
      toast('End time must be after start time.', 'err');
      return;
    }
    const names = attendeeNames.split(',').map((name) => name.trim()).filter(Boolean);
    void onSubmit({ dateKey, meetingType, fromTime, toTime, companyName: companyName.trim(), clientName: clientName.trim(), attendeeNames: names });
  };
  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="meeting-date">Date</label><input id="meeting-date" type="date" max={todayKey()} required className="input" value={dateKey} onChange={(event) => setDateKey(event.target.value)} /></div>
        <div><label className="label" htmlFor="meeting-type">Meeting type</label><select id="meeting-type" className="input" value={meetingType} onChange={(event) => setMeetingType(event.target.value)}>{meetingTypes.map((type) => <option key={type}>{type}</option>)}</select></div>
        <div><label className="label" htmlFor="meeting-from">From</label><input id="meeting-from" type="time" required className="input" value={fromTime} onChange={(event) => setFromTime(event.target.value)} /></div>
        <div><label className="label" htmlFor="meeting-to">To</label><input id="meeting-to" type="time" required className="input" value={toTime} onChange={(event) => setToTime(event.target.value)} /></div>
        <div className="sm:col-span-2"><p className="rounded-lg bg-slate-50 p-3 text-sm font-semibold">Total time spent: {totalMinutes ? fmtMinutes(totalMinutes) : '—'}</p></div>
        <div><label className="label" htmlFor="meeting-company">Company name</label><input id="meeting-company" required maxLength={150} className="input" value={companyName} onChange={(event) => setCompanyName(event.target.value)} /></div>
        <div><label className="label" htmlFor="meeting-client">Client name</label><input id="meeting-client" required maxLength={100} className="input" value={clientName} onChange={(event) => setClientName(event.target.value)} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="meeting-attendees">Attended by</label><input id="meeting-attendees" className="input" placeholder="Enter names separated by commas" value={attendeeNames} onChange={(event) => setAttendeeNames(event.target.value)} /><p className="mt-1 text-xs text-slate-500">Enter attendee names separated by commas.</p></div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Submit meeting'}</button>
      </div>
    </form>
  );
}

export default function MeetingTimes() {
  const meetings = useFetch<{ items: Meeting[] }>('/employee-meetings/my');
  const [entering, setEntering] = useState(false);
  const [editing, setEditing] = useState<Meeting | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const sortedItems = useMemo(() => [...(meetings.data?.items || [])].sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt)), [meetings.data]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const save = async (input: MeetingInput, initial?: Meeting) => {
    setBusy(true);
    try {
      if (initial) await api.put(`/employee-meetings/${initial.id}`, input);
      else await api.post('/employee-meetings', input);
      setEntering(false);
      setEditing(null);
      toast(initial ? 'Meeting details updated.' : 'Meeting submitted successfully.');
      await meetings.reload();
    } catch (error) {
      toast(errMsg(error), 'err');
    } finally {
      setBusy(false);
    }
  };
  const canEdit = (item: Meeting) => !!item.editableUntil && now < new Date(item.editableUntil).getTime() && item.editable;

  if (meetings.loading && !meetings.data) return <Skeleton className="h-40 w-full" />;
  if (meetings.error) return <ErrorBox text={meetings.error} onRetry={() => void meetings.reload()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">Update Meet Times</h1><p className="text-sm text-slate-500">Record client and company meetings with attendees and time spent.</p></div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" disabled={meetings.loading} onClick={() => void meetings.reload()}><FiRefreshCw />Refresh</button>
          <button type="button" className="btn btn-primary" onClick={() => setEntering(true)}><FiPlus />Enter meeting</button>
        </div>
      </div>
      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3"><h2 className="font-bold">My submitted meetings</h2><p className="text-xs text-slate-500">{sortedItems.length} meetings submitted</p></div>
        {!sortedItems.length ? <Empty text="No meetings submitted yet. Select Enter meeting to add one." /> : <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px]"><thead><tr>{['Date', 'Meeting', 'From', 'To', 'Time spent', 'Company', 'Client', 'Attendees', 'Edit'].map((heading) => <th key={heading} className="th">{heading}</th>)}</tr></thead>
            <tbody>{sortedItems.map((item) => {
              const editable = canEdit(item);
              return <tr key={item.id}>
                <td className="td font-semibold">{fmtDate(item.dateKey)}</td><td className="td">{item.meetingType}</td><td className="td">{item.fromTime}</td><td className="td">{item.toTime}</td>
                <td className="td">{fmtMinutes(item.durationMinutes)}</td><td className="td">{item.companyName}</td><td className="td">{item.clientName}</td>
                <td className="td">{item.attendees.join(', ') || '—'}</td>
                <td className="td"><button type="button" className="btn btn-ghost !min-h-[34px] !px-2.5 text-xs" disabled={!editable || busy} title={editable ? 'Editable for one hour after submission' : 'The one-hour edit period has ended'} onClick={() => setEditing(item)}><FiEdit2 />Edit</button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      </section>
      {entering && <Modal title="Enter meeting details" wide onClose={() => setEntering(false)}><MeetingForm busy={busy} onClose={() => setEntering(false)} onSubmit={(input) => save(input)} /></Modal>}
      {editing && <Modal title={`Edit meeting · ${fmtDate(editing.dateKey)}`} wide onClose={() => setEditing(null)}><MeetingForm key={editing.id} initial={editing} busy={busy} onClose={() => setEditing(null)} onSubmit={(input) => save(input, editing)} /></Modal>}
    </div>
  );
}
