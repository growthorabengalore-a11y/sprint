import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { FiCheckCircle, FiDollarSign, FiDownload, FiEdit2, FiPlus, FiRefreshCw, FiTrash2 } from 'react-icons/fi';
import { useAuth } from '../../auth';
import { api, errMsg } from '../../api';
import { Combo, Confirm, Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';
import { useFetch } from '../../components/useFetch';
import EmployeeLeadUpdatesPng from '../../reports/EmployeeLeadUpdatesPng';
import { downloadPng } from '../../utils/exportPng';
import { fmtDate } from '../../utils/format';

type Document = { id: string; name: string; mimeType: string; url: string };
type LeadDetail = {
  clientName: string;
  phone: string;
  companyName: string;
  email: string;
  scopeOfWork: string;
  paidUpCapital: string;
  requirement: string;
  assignedTo: string;
  remarks: string;
  leaderRemarks: string;
  leadStatus: 'Cold' | 'Warm' | 'Hot';
  paymentStatus: string;
  documents: Document[];
};
type LeadUpdate = {
  id: string;
  employeeName: string;
  employeeCode: string;
  dateKey: string;
  leadCount: number;
  leads: LeadDetail[];
  createdAt: string;
  editableUntil: string | null;
};
type LeadInput = {
  dateKey: string;
  lead: Omit<LeadDetail, 'leaderRemarks' | 'documents' | 'leadStatus' | 'paymentStatus'>;
  files: File[];
  keepDocumentIds: string[];
};
type DateAvailability = 'idle' | 'checking' | 'available' | 'taken' | 'error';

const ASSIGNEES = ['Fazil', 'Nanda', 'Jayshree', 'Bhargavi', 'Sohail', 'Self', 'Other'];
const MAX_FILES = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_FILES = '.png,.jpg,.jpeg,.pdf,.doc,.docx';
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const submittedAt = (value: string) => new Date(value).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
});

function LeadForm({ employeeName, initial, busy, onClose, onSubmit }: {
  employeeName: string;
  initial?: LeadUpdate;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: LeadInput) => Promise<void>;
}) {
  const initialLead = initial?.leads[0];
  const [dateKey, setDateKey] = useState(initial?.dateKey || todayKey());
  const [clientName, setClientName] = useState(initialLead?.clientName || '');
  const [phone, setPhone] = useState(initialLead?.phone || '');
  const [companyName, setCompanyName] = useState(initialLead?.companyName || '');
  const [email, setEmail] = useState(initialLead?.email || '');
  const [scopeOfWork, setScopeOfWork] = useState(initialLead?.scopeOfWork || '');
  const [paidUpCapital, setPaidUpCapital] = useState(initialLead?.paidUpCapital || '');
  const [requirement, setRequirement] = useState(initialLead?.requirement || '');
  const [remarks, setRemarks] = useState(initialLead?.remarks || '');
  const [files, setFiles] = useState<File[]>([]);
  const [keepDocumentIds, setKeepDocumentIds] = useState((initialLead?.documents || []).map((document) => document.id));
  const selectedAssignee = initialLead?.assignedTo || '';
  const [assignee, setAssignee] = useState(ASSIGNEES.includes(selectedAssignee) ? selectedAssignee : selectedAssignee ? 'Other' : '');
  const [otherName, setOtherName] = useState(selectedAssignee && !ASSIGNEES.includes(selectedAssignee) ? selectedAssignee : '');
  const [availability, setAvailability] = useState<DateAvailability>('idle');
  const [availabilityError, setAvailabilityError] = useState('');
  const existingDocuments = initialLead?.documents || [];

  useEffect(() => {
    const company = companyName.trim();
    if (company.length < 2) {
      setAvailability('idle');
      setAvailabilityError('');
      return;
    }
    let active = true;
    setAvailability('checking');
    const timer = window.setTimeout(() => {
      api.get('/lead-updates/company-availability', {
        params: { companyName: company, ...(initial ? { excludeId: initial.id } : {}) },
      }).then(({ data }) => {
        if (active) setAvailability(data.available ? 'available' : 'taken');
      }).catch((error) => {
        if (!active) return;
        setAvailability('error');
        setAvailabilityError(errMsg(error));
      });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [companyName, initial?.id]);

  const onFilesSelected = (selectedFiles: FileList | null) => {
    if (!selectedFiles) return;
    const next = [...files, ...Array.from(selectedFiles)];
    if (keepDocumentIds.length + next.length > MAX_FILES) {
      toast(`You can attach up to ${MAX_FILES} documents.`, 'err');
      return;
    }
    if (next.some((file) => file.size > MAX_FILE_SIZE)) {
      toast('Each document must be 10 MB or smaller.', 'err');
      return;
    }
    setFiles(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (availability !== 'available') {
      toast(availability === 'taken' ? 'This company already has a submitted lead.' : 'Wait for the company name check to finish.', 'err');
      return;
    }
    const leadsSharedTo = assignee === 'Other' ? otherName.trim() : assignee;
    if (!leadsSharedTo) {
      toast('Select who the lead is shared to, or enter a name for Other.', 'err');
      return;
    }
    void onSubmit({
      dateKey,
      lead: {
        clientName: clientName.trim(),
        phone: phone.trim(),
        companyName: companyName.trim(),
        email: email.trim(),
        scopeOfWork: scopeOfWork.trim(),
        paidUpCapital: paidUpCapital.trim(),
        requirement: requirement.trim(),
        assignedTo: leadsSharedTo,
        remarks: remarks.trim(),
      },
      files,
      keepDocumentIds,
    });
  };
  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="lead-shared-by">Leads Shared By</label><input id="lead-shared-by" className="input bg-slate-50" value={employeeName} readOnly /></div>
        <div><label className="label" htmlFor="lead-date">Date</label><input id="lead-date" type="date" max={todayKey()} required className="input" value={dateKey} onChange={(event) => setDateKey(event.target.value)} /></div>
        <div><label className="label" htmlFor="lead-client-name">Client name</label><input id="lead-client-name" required maxLength={100} className="input" value={clientName} onChange={(event) => setClientName(event.target.value)} /></div>
        <div><label className="label" htmlFor="lead-phone">Client phone number</label><input id="lead-phone" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" required maxLength={10} className="input" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10-digit mobile number" /></div>
        <div>
          <label className="label" htmlFor="lead-company">Company name</label>
          <input id="lead-company" required maxLength={150} className="input" value={companyName} onChange={(event) => setCompanyName(event.target.value)} />
          {availability === 'checking' && <p className="mt-1 text-xs text-slate-500">Checking company name…</p>}
          {availability === 'available' && <p className="mt-1 text-xs text-emerald-700">Company name is available.</p>}
          {availability === 'taken' && <p className="mt-1 text-xs text-red-600">This company already has a submitted lead.</p>}
          {availabilityError && <p className="mt-1 text-xs text-red-600">Unable to verify company name: {availabilityError}</p>}
        </div>
        <div><label className="label" htmlFor="lead-email">Client email</label><input id="lead-email" type="email" required maxLength={200} className="input" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
        <div><label className="label" htmlFor="lead-capital">Paid-up capital</label><input id="lead-capital" required maxLength={100} className="input" value={paidUpCapital} onChange={(event) => setPaidUpCapital(event.target.value)} placeholder="e.g. ₹10,00,000" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="lead-scope">Scope of work</label><textarea id="lead-scope" required maxLength={1000} rows={2} className="input resize-y" value={scopeOfWork} onChange={(event) => setScopeOfWork(event.target.value)} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="lead-requirement">What is the requirement?</label><textarea id="lead-requirement" required maxLength={2000} rows={3} className="input resize-y" value={requirement} onChange={(event) => setRequirement(event.target.value)} /></div>
        <div>
          <label className="label">Leads Shared To</label>
          <Combo options={ASSIGNEES.map((name) => ({ value: name, label: name }))} value={assignee || null} onChange={(value) => setAssignee(value || '')} placeholder="Search or select a name" />
          {assignee === 'Other' && <input aria-label="Other lead recipient name" required maxLength={100} className="input mt-2" value={otherName} onChange={(event) => setOtherName(event.target.value)} placeholder="Enter recipient name" />}
        </div>
        <div><label className="label" htmlFor="lead-remarks">Remarks</label><textarea id="lead-remarks" maxLength={1000} rows={2} className="input resize-y" value={remarks} onChange={(event) => setRemarks(event.target.value)} /></div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="lead-documents">Upload documents (PNG, JPEG, PDF, Word · up to 5 files)</label>
          <input id="lead-documents" type="file" accept={ACCEPTED_FILES} multiple className="input" onChange={(event) => { onFilesSelected(event.target.files); event.target.value = ''; }} />
          <div className="mt-2 space-y-1">
            {existingDocuments.filter((document) => keepDocumentIds.includes(document.id)).map((document) => <div key={document.id} className="flex items-center justify-between gap-2 rounded border border-slate-200 px-2 py-1 text-xs">
              <span className="truncate">{document.name} · Existing upload</span><button type="button" className="text-red-600" onClick={() => setKeepDocumentIds((current) => current.filter((id) => id !== document.id))}>Remove</button>
            </div>)}
            {files.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 rounded border border-slate-200 px-2 py-1 text-xs">
              <span className="truncate">{file.name}</span><button type="button" className="text-red-600" onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Cancel upload</button>
            </div>)}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy || availability !== 'available'}>{busy ? 'Submitting…' : initial ? 'Save changes' : 'Submit lead'}</button>
      </div>
    </form>
  );
}

export default function LeadUpdates() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch<{ items: LeadUpdate[] }>('/lead-updates/my');
  const [entering, setEntering] = useState(false);
  const [editing, setEditing] = useState<LeadUpdate | null>(null);
  const [deleting, setDeleting] = useState<LeadUpdate | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [thankYou, setThankYou] = useState('');
  const [paymentPrompt, setPaymentPrompt] = useState<'prompt' | 'lead-amount' | 'daily-total' | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const sortedItems = useMemo(() => [...(data?.items || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [data]);
  const reportRange = useMemo(() => {
    const dates = sortedItems.map((item) => item.dateKey).sort();
    return { from: dates[0] || '', to: dates[dates.length - 1] || '' };
  }, [sortedItems]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const save = async (input: LeadInput, update?: LeadUpdate) => {
    setBusy(true);
    try {
      const body = new FormData();
      body.append('input', JSON.stringify({ dateKey: input.dateKey, leads: [{
        ...input.lead,
        leadStatus: 'Warm',
        paymentStatus: '',
      }] }));
      body.append('keepDocumentIds', JSON.stringify(input.keepDocumentIds));
      input.files.forEach((file) => body.append('documents', file));
      if (update) await api.put(`/lead-updates/${update.id}`, body);
      else await api.post('/lead-updates', body);
      setEntering(false);
      setEditing(null);
      setThankYou(update ? '' : user.name);
      if (!update) {
        setPaymentAmount('');
        setPaymentPrompt('prompt');
      }
      toast(update ? 'Lead details updated.' : 'Lead submitted successfully.');
      await reload();
    } catch (requestError) {
      toast(errMsg(requestError), 'err');
    } finally {
      setBusy(false);
    }
  };
  const savePayment = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(paymentAmount);
    if (!Number.isInteger(amount) || amount < 1) {
      toast('Enter a valid payment amount.', 'err');
      return;
    }
    setPaymentBusy(true);
    try {
      await api.post('/lead-updates/payments', { amount, operation: paymentPrompt === 'lead-amount' ? 'add' : 'set' });
      setPaymentPrompt(null);
      setPaymentAmount('');
      toast('Today’s payment recorded.');
    } catch (requestError) {
      toast(errMsg(requestError), 'err');
    } finally {
      setPaymentBusy(false);
    }
  };
  const deleteUpdate = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.delete(`/lead-updates/${deleting.id}`);
      setDeleting(null);
      toast('Lead deleted.');
      await reload();
    } catch (requestError) {
      toast(errMsg(requestError), 'err');
    } finally {
      setBusy(false);
    }
  };
  const canEdit = (item: LeadUpdate) => !!item.editableUntil && now < new Date(item.editableUntil).getTime();
  const exportPng = async () => {
    if (!reportRef.current || !sortedItems.length) return;
    setExporting(true);
    try {
      await downloadPng(reportRef.current, `Lead-Updates-${user.employeeId}.png`);
    } catch (exportError) {
      toast(errMsg(exportError), 'err');
    } finally {
      setExporting(false);
    }
  };

  if (loading && !data) return <Skeleton className="h-40 w-full" />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">Lead Updates</h1><p className="text-sm text-slate-500">Record and track the client leads you share.</p></div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}><FiRefreshCw />Refresh</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setPaymentAmount(''); setPaymentPrompt('daily-total'); }}><FiDollarSign />Enter Today’s Payment</button>
          <button type="button" className="btn btn-primary" onClick={() => { setThankYou(''); setEntering(true); }}><FiPlus />Enter Leads</button>
        </div>
      </div>
      {thankYou && <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex items-center gap-3"><FiCheckCircle className="text-emerald-700" size={24} /><div><h2 className="font-bold text-emerald-900">Thank you, {thankYou} 😊</h2><p className="text-sm text-emerald-800">Very great work, {thankYou}! Your lead has been submitted.</p></div></div>
        <button type="button" className="btn btn-primary" onClick={() => setEntering(true)}><FiPlus />Submit my other lead</button>
      </section>}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div><h2 className="font-bold">My submitted leads</h2><p className="text-xs text-slate-500">{sortedItems.length} submitted leads</p></div>
          <button type="button" className="btn btn-ghost !min-h-[36px] !px-3 text-xs" disabled={!sortedItems.length || exporting} onClick={() => void exportPng()}><FiDownload />{exporting ? 'Preparing…' : 'Download PNG report'}</button>
        </div>
        {!sortedItems.length ? <Empty text="No leads submitted yet. Select Enter Leads to add one." /> : <div className="space-y-3 p-3">
          {sortedItems.map((item) => {
            const lead = item.leads[0];
            return <article key={item.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h3 className="font-bold">{lead.companyName || 'Lead'} <span className="text-xs font-normal text-slate-500">· {fmtDate(item.dateKey)}</span></h3><p className="text-xs text-slate-500">Submitted {submittedAt(item.createdAt)}</p></div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-ghost !min-h-[34px] !px-2.5 text-xs" disabled={!canEdit(item) || busy} title={canEdit(item) ? 'Editable for one hour after submission' : 'The one-hour edit period has ended'} onClick={() => setEditing(item)}><FiEdit2 />Edit</button>
                  <button type="button" className="btn btn-ghost !min-h-[34px] !px-2.5 text-xs text-red-600" disabled={!canEdit(item) || busy} title={canEdit(item) ? 'Available for one hour after submission' : 'The one-hour edit period has ended'} onClick={() => setDeleting(item)}><FiTrash2 />Delete</button>
                </div>
              </div>
              <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ['Client name', lead.clientName], ['Client phone', lead.phone], ['Client email', lead.email], ['Paid-up capital', lead.paidUpCapital],
                  ['Scope of work', lead.scopeOfWork], ['Requirement', lead.requirement], ['Leads shared to', lead.assignedTo], ['Remarks', lead.remarks],
                ].map(([label, value]) => <div key={label}><dt className="text-xs font-semibold text-slate-500">{label}</dt><dd className="whitespace-pre-wrap break-words">{value || '—'}</dd></div>)}
              </dl>
              {!!lead.documents.length && <div className="mt-3 flex flex-wrap gap-2">{lead.documents.map((document) => <span key={document.id} className="rounded bg-slate-100 px-2 py-1 text-xs">{document.name}</span>)}</div>}
              {canEdit(item) && <p className="mt-2 text-xs text-amber-700">You can edit or remove this lead within one hour of submission.</p>}
            </article>;
          })}
        </div>}
      </section>
      <div className="pointer-events-none fixed -left-[12000px] top-0" aria-hidden="true"><EmployeeLeadUpdatesPng ref={reportRef} name={user.name} from={reportRange.from} to={reportRange.to} items={sortedItems} /></div>
      {entering && <Modal title="Enter lead" wide onClose={() => setEntering(false)}><LeadForm employeeName={user.name} busy={busy} onClose={() => setEntering(false)} onSubmit={(input) => save(input)} /></Modal>}
      {editing && <Modal title={`Edit lead · ${fmtDate(editing.dateKey)}`} wide onClose={() => setEditing(null)}><LeadForm key={editing.id} employeeName={user.name} initial={editing} busy={busy} onClose={() => setEditing(null)} onSubmit={(input) => save(input, editing)} /></Modal>}
      {deleting && <Confirm title="Delete lead?" text={`Delete the lead for ${deleting.leads[0]?.companyName || 'this company'}? This cannot be undone.`} busy={busy} onNo={() => setDeleting(null)} onYes={() => void deleteUpdate()} />}
      {paymentPrompt === 'prompt' && <Modal title="Any payment done today?" onClose={() => setPaymentPrompt(null)}>
        <p className="mb-4 text-sm text-slate-600">Did you receive any payment today?</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setPaymentPrompt(null)}>No</button>
          <button type="button" className="btn btn-primary" onClick={() => setPaymentPrompt('lead-amount')}>Yes</button>
        </div>
      </Modal>}
      {(paymentPrompt === 'lead-amount' || paymentPrompt === 'daily-total') && <Modal title={paymentPrompt === 'lead-amount' ? 'Enter payment for this lead' : 'Enter today’s payment total'} onClose={() => setPaymentPrompt(null)}>
        <form className="space-y-4" onSubmit={(event) => void savePayment(event)}>
          <div>
            <label className="label" htmlFor="daily-payment-amount">{paymentPrompt === 'lead-amount' ? 'Payment received for this lead (₹)' : 'Total payment received today (₹)'}</label>
            <input id="daily-payment-amount" type="number" min="1" step="1" required className="input" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} />
            {paymentPrompt === 'daily-total' && <p className="mt-1 text-xs text-slate-500">This replaces the current payment total for today.</p>}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" disabled={paymentBusy} onClick={() => setPaymentPrompt(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={paymentBusy}>{paymentBusy ? 'Saving…' : 'Save payment'}</button>
          </div>
        </form>
      </Modal>}
    </div>
  );
}
