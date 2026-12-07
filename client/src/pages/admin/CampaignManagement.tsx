import { FormEvent, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { FiPlus, FiUpload, FiUsers, FiEdit2, FiTrash2, FiPhone, FiDownload } from 'react-icons/fi';
import { api, errMsg } from '../../api';
import { useFetch } from '../../components/useFetch';
import { Confirm, Empty, ErrorBox, Modal, Skeleton, toast } from '../../components/ui';

type Campaign = { id: string; _id?: string; campaignName: string; description: string; startDate: string; endDate: string; status: string; totalLeads: number };
type Lead = { id: string; customerName: string; mobileNumber: string; companyName: string; directorName: string; paidUpCapital: string; incorporationDate: string; natureOfBusiness: string; email: string; state: string; city: string; address: string; assignedBDE: { name: string; employeeId: string } | null; leadStatus: string };
type PreviewLead = Record<string, unknown>;

const aliases: Record<string, string[]> = {
  customerName: ['customer name', 'name', 'lead name', 'customer'],
  mobileNumber: ['mobile number', 'mobile', 'phone', 'phone number', 'mobile no'],
  alternateNumber: ['alternate number', 'alternate mobile', 'alternate phone'],
  companyName: ['company name', 'company', 'organisation', 'organization'],
  directorName: ['director name', 'director'],
  paidUpCapital: ['paid up capital', 'paid-up capital', 'paid of capital', 'capital'],
  incorporationDate: ['date of incorporation', 'incorporation date', 'date incorporated'],
  natureOfBusiness: ['nature of business', 'business nature', 'nature'],
  email: ['email id', 'email', 'email address'],
  city: ['city'],
  state: ['state'],
  address: ['address', 'company address'],
  industry: ['industry'],
  leadSource: ['lead source', 'source'],
};
const normalizeMobile = (value: unknown) => {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return '';
};
const getMapped = (row: PreviewLead, key: string) => {
  const candidates = [key, ...aliases[key]];
  const foundKey = Object.keys(row).find((name) => candidates.includes(name.trim().toLowerCase()));
  return foundKey ? row[foundKey] : '';
};

export default function CampaignManagement() {
  const campaignsFetch = useFetch<{ items: Campaign[] }>('/calling/campaigns');
  const campaigns = campaignsFetch.data?.items || [];
  const [selectedId, setSelectedId] = useState('');
  const selected = campaigns.find((item) => (item.id || item._id) === selectedId);
  const [campaignEditor, setCampaignEditor] = useState<{ campaign?: Campaign } | null>(null);
  const [campaignDelete, setCampaignDelete] = useState<Campaign | null>(null);
  const [upload, setUpload] = useState(false);
  const [preview, setPreview] = useState<PreviewLead[]>([]);
  const [fileName, setFileName] = useState('');
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);
  const [assignment, setAssignment] = useState(false);
  const [assignmentMethod, setAssignmentMethod] = useState<'manual' | 'automatic'>('automatic');
  const [bdeIds, setBdeIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ page, limit: 25 }), [page]);
  const leadsFetch = useFetch<{ items: Lead[]; total: number }>(selectedId ? `/calling/campaigns/${selectedId}/leads` : null, params);
  const bdesFetch = useFetch<{ items: { id: string; name: string; employeeId: string }[] }>(assignment ? '/calling/bdes' : null);

  const stats = useMemo(() => {
    const seen = new Set<string>();
    let valid = 0, duplicate = 0, invalid = 0;
    preview.forEach((row) => {
      const mobile = normalizeMobile(getMapped(row, 'mobileNumber'));
      if (!mobile) invalid++;
      else if (seen.has(mobile)) duplicate++;
      else { seen.add(mobile); valid++; }
    });
    return { total: preview.length, valid, duplicate, invalid };
  }, [preview]);

  const saveCampaign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      campaignName: String(form.get('campaignName') || '').trim(),
      description: String(form.get('description') || '').trim(),
      startDate: String(form.get('startDate') || ''),
      endDate: String(form.get('endDate') || ''),
      status: String(form.get('status') || 'Draft'),
    };
    setBusy(true);
    try {
      const response = campaignEditor?.campaign
        ? await api.put(`/calling/campaigns/${campaignEditor.campaign.id || campaignEditor.campaign._id}`, payload)
        : await api.post('/calling/campaigns', payload);
      setCampaignEditor(null);
      await campaignsFetch.reload();
      if (!campaignEditor?.campaign) setSelectedId(String(response.data.campaign._id));
      toast(campaignEditor?.campaign ? 'Campaign updated.' : 'Campaign created.');
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const removeCampaign = async () => {
    if (!campaignDelete) return;
    setBusy(true);
    try {
      await api.delete(`/calling/campaigns/${campaignDelete.id || campaignDelete._id}`);
      setCampaignDelete(null);
      setSelectedId('');
      await campaignsFetch.reload();
      toast('Campaign and its leads deleted.');
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const readFile = async (file?: File) => {
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) { toast('Choose an .xlsx or .xls file.', 'err'); return; }
    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<PreviewLead>(sheet, { defval: '' });
      setPreview(rows);
      setFileName(file.name);
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const downloadSample = () => {
    const headers = [
      'Company Name',
      'Director Name',
      'Mobile Number',
      'Paid Up Capital',
      'Date of Incorporation',
      'Nature of Business',
      'Email',
      'State',
      'City',
      'Address',
    ];
    const sheet = XLSX.utils.json_to_sheet([{
      'Company Name': 'Example Private Limited',
      'Director Name': 'Example Director',
      'Mobile Number': '9876543210',
      'Paid Up Capital': '1000000',
      'Date of Incorporation': '2024-01-15',
      'Nature of Business': 'Software Development',
      'Email': 'director@example.com',
      'State': 'Karnataka',
      'City': 'Bengaluru',
      'Address': 'Example Address',
    }], { header: headers });
    sheet['!cols'] = headers.map((header) => ({ wch: Math.max(18, header.length + 4) }));
    sheet['!autofilter'] = { ref: sheet['!ref'] || 'A1:J2' };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Lead Sample');
    XLSX.writeFile(workbook, 'Growthora-Leads-Sample.xlsx');
  };

  const confirmImport = async () => {
    if (!selectedId || !preview.length) return;
    const records = preview.map((row) => {
      const customFields: Record<string, unknown> = {};
      const known = new Set(Object.values(aliases).flat());
      Object.keys(row).forEach((key) => { if (!known.has(key.trim().toLowerCase())) customFields[key] = row[key]; });
      const directorName = String(getMapped(row, 'directorName') || '').trim();
      const companyName = String(getMapped(row, 'companyName') || '').trim();
      return {
        customerName: String(getMapped(row, 'customerName') || directorName || companyName).trim(),
        mobileNumber: String(getMapped(row, 'mobileNumber') || '').trim(),
        alternateNumber: String(getMapped(row, 'alternateNumber') || '').trim(),
        companyName,
        directorName,
        paidUpCapital: String(getMapped(row, 'paidUpCapital') || '').trim(),
        incorporationDate: String(getMapped(row, 'incorporationDate') || '').trim(),
        natureOfBusiness: String(getMapped(row, 'natureOfBusiness') || '').trim(),
        email: String(getMapped(row, 'email') || '').trim(),
        city: String(getMapped(row, 'city') || '').trim(),
        state: String(getMapped(row, 'state') || '').trim(),
        industry: String(getMapped(row, 'industry') || '').trim(),
        leadSource: String(getMapped(row, 'leadSource') || '').trim(),
        address: String(getMapped(row, 'address') || '').trim(),
        customFields,
      };
    });
    setBusy(true);
    try {
      const { data } = await api.post(`/calling/campaigns/${selectedId}/leads/import`, { records });
      setUpload(false); setPreview([]); setFileName('');
      await Promise.all([campaignsFetch.reload(), leadsFetch.reload()]);
      toast(`Imported ${data.imported} leads; ${data.duplicate} duplicates and ${data.invalid} invalid records skipped.`);
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const assignLeads = async () => {
    if (!selectedId) { toast('Select a campaign before assigning leads.', 'err'); return; }
    if (!selectedLeads.length) { toast('Select at least one lead in the table before assigning.', 'err'); return; }
    if (!bdeIds.length) { toast('Select at least one BDE before assigning.', 'err'); return; }
    setBusy(true);
    try {
      const { data } = await api.post(`/calling/campaigns/${selectedId}/assign`, { leadIds: selectedLeads, bdeIds, method: assignmentMethod });
      setAssignment(false); setSelectedLeads([]); setBdeIds([]);
      await leadsFetch.reload();
      const distribution = (data.distribution || []).map((item: { name: string; leads: number }) => `${item.name}: ${item.leads}`).join(', ');
      toast(`${data.assigned} assigned; ${data.unchanged} unchanged${data.skipped ? `; ${data.skipped} converted/Do Not Call lead${data.skipped === 1 ? '' : 's'} skipped` : ''}.${distribution ? ` Distribution — ${distribution}.` : ''}`);
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  const selectAllCampaignLeads = async () => {
    if (!selectedId) return;
    if (leadsFetch.data && selectedLeads.length === leadsFetch.data.total) {
      setSelectedLeads([]);
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.get(`/calling/campaigns/${selectedId}/leads`, { params: { idsOnly: 'true' } });
      setSelectedLeads((data.items || []).map((lead: { id: string }) => lead.id));
      toast(`${data.total} leads selected across this campaign.`);
    } catch (e) { toast(errMsg(e), 'err'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">Campaign Management</h1><p className="mt-1 text-sm text-slate-500">Create campaigns, import leads, and assign them to BDE accounts.</p></div>
        <button className="btn btn-primary" onClick={() => setCampaignEditor({})}><FiPlus /> Create Campaign</button>
      </div>
      {campaignsFetch.error && <ErrorBox text={campaignsFetch.error} onRetry={campaignsFetch.reload} />}
      {campaignsFetch.loading && !campaignsFetch.data ? <Skeleton className="h-32 w-full" /> : (
        <section className="card p-4">
          <div className="flex flex-wrap gap-2">
            {campaigns.map((campaign) => {
              const id = campaign.id || campaign._id || '';
              return <button key={id} onClick={() => { setSelectedId(id); setSelectedLeads([]); setPage(1); }} className={`rounded-lg border px-3 py-2 text-left ${selectedId === id ? 'border-crimson-500 bg-crimson-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                <div className="text-sm font-bold">{campaign.campaignName}</div><div className="text-xs text-slate-500">{campaign.status} · {campaign.totalLeads} leads</div>
              </button>;
            })}
          </div>
          {!campaigns.length && <Empty text="No campaigns created yet." />}
        </section>
      )}
      {selected && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div><h2 className="font-bold">{selected.campaignName}</h2><p className="text-xs text-slate-500">{selected.startDate} to {selected.endDate} · {selected.status}</p></div>
            <div className="flex gap-2">
              <button className="btn btn-ghost !px-3 text-xs" disabled={busy || !leadsFetch.data?.total} onClick={() => selectedLeads.length ? setSelectedLeads([]) : void selectAllCampaignLeads()}>{selectedLeads.length ? 'Clear Selection' : 'Select All Leads'}</button>
              <button className="btn btn-ghost !px-3 text-xs" onClick={() => setUpload(true)}><FiUpload /> Upload Excel</button>
              <button className="btn btn-primary !px-3 text-xs" disabled={!selectedLeads.length || busy} onClick={() => setAssignment(true)}><FiUsers /> Assign BDE{selectedLeads.length ? ` (${selectedLeads.length})` : ''}</button>
              <button aria-label="Edit campaign" className="btn btn-ghost !px-3 text-xs" onClick={() => setCampaignEditor({ campaign: selected })}><FiEdit2 /></button>
              <button aria-label="Delete campaign" className="btn btn-ghost !px-3 text-xs text-red-600" onClick={() => setCampaignDelete(selected)}><FiTrash2 /></button>
            </div>
          </div>
          {leadsFetch.loading ? <Skeleton className="m-4 h-24 w-full" /> : leadsFetch.error ? <ErrorBox text={leadsFetch.error} onRetry={leadsFetch.reload} /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1500px]"><thead><tr><th className="th"><input type="checkbox" aria-label="Select all leads in this campaign" title="Select all leads across every page" disabled={busy || !leadsFetch.data?.total} checked={!!leadsFetch.data?.total && selectedLeads.length === leadsFetch.data.total} onChange={() => void selectAllCampaignLeads()} /></th>{['Director / Customer', 'Mobile Number', 'Company Name', 'Director Name', 'Paid Up Capital', 'Date of Incorporation', 'Nature of Business', 'Email', 'State', 'City', 'Address', 'Campaign', 'Assigned BDE', 'Lead Status'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{(leadsFetch.data?.items || []).map((lead) => <tr key={lead.id}>
                  <td className="td"><input type="checkbox" checked={selectedLeads.includes(lead.id)} onChange={(event) => setSelectedLeads((current) => event.target.checked ? [...current, lead.id] : current.filter((id) => id !== lead.id))} /></td>
                  <td className="td font-semibold">{lead.customerName || lead.directorName || '—'}</td><td className="td">{lead.mobileNumber}</td><td className="td">{lead.companyName || '—'}</td><td className="td">{lead.directorName || '—'}</td><td className="td">{lead.paidUpCapital || '—'}</td><td className="td">{lead.incorporationDate || '—'}</td><td className="td">{lead.natureOfBusiness || '—'}</td><td className="td">{lead.email || '—'}</td><td className="td">{lead.state || '—'}</td><td className="td">{lead.city || '—'}</td><td className="td">{lead.address || '—'}</td><td className="td">{selected.campaignName}</td><td className="td">{lead.assignedBDE ? `${lead.assignedBDE.name} (${lead.assignedBDE.employeeId})` : 'Unassigned'}</td><td className="td">{lead.leadStatus}</td>
                </tr>)}</tbody>
              </table>
              {!leadsFetch.data?.items?.length && <Empty text="No leads uploaded for this campaign." />}
            </div>
          )}
          {leadsFetch.data && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-sm text-slate-600">Showing {leadsFetch.data.total ? (page - 1) * 25 + 1 : 0}–{Math.min(page * 25, leadsFetch.data.total)} of {leadsFetch.data.total} leads · {selectedLeads.length} selected</p>
            <div className="flex items-center gap-2">
              <button className="btn btn-ghost !px-3 text-xs" disabled={page <= 1 || leadsFetch.loading} onClick={() => setPage((current) => current - 1)}>Previous</button>
              <span className="text-sm text-slate-600">Page {page} of {Math.max(1, Math.ceil(leadsFetch.data.total / 25))}</span>
              <button className="btn btn-ghost !px-3 text-xs" disabled={page * 25 >= leadsFetch.data.total || leadsFetch.loading} onClick={() => setPage((current) => current + 1)}>Next</button>
            </div>
          </div>}
        </section>
      )}

      {campaignEditor && <Modal title={campaignEditor.campaign ? 'Edit Campaign' : 'Create Campaign'} onClose={() => setCampaignEditor(null)}>
        <form className="space-y-3" onSubmit={saveCampaign}>
          <div><label className="label">Campaign Name</label><input name="campaignName" className="input" required defaultValue={campaignEditor.campaign?.campaignName} /></div>
          <div><label className="label">Campaign Description</label><textarea name="description" className="input min-h-24" defaultValue={campaignEditor.campaign?.description} /></div>
          <div className="grid gap-3 sm:grid-cols-2"><div><label className="label">Start Date</label><input name="startDate" type="date" className="input" required defaultValue={campaignEditor.campaign?.startDate} /></div><div><label className="label">End Date</label><input name="endDate" type="date" className="input" required defaultValue={campaignEditor.campaign?.endDate} /></div></div>
          <div><label className="label">Status</label><select name="status" className="input" defaultValue={campaignEditor.campaign?.status || 'Draft'}>{['Draft', 'Active', 'Paused', 'Completed'].map((status) => <option key={status}>{status}</option>)}</select></div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className="btn btn-ghost" onClick={() => setCampaignEditor(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save Campaign'}</button></div>
        </form>
      </Modal>}

      {campaignDelete && <Confirm title="Delete campaign" text={`Delete ${campaignDelete.campaignName}, all leads, assignments, and call records?`} busy={busy} onNo={() => setCampaignDelete(null)} onYes={() => void removeCampaign()} />}

      {upload && <Modal title="Upload Excel Leads" wide onClose={() => setUpload(false)}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">Upload .xlsx or .xls using the standard field names shown in the sample.</p>
            <button type="button" className="btn btn-ghost !px-3 text-xs" onClick={downloadSample}><FiDownload /> Download Sample Excel</button>
          </div>
          <input type="file" accept=".xlsx,.xls" className="input" onChange={(event) => void readFile(event.target.files?.[0])} />
          {preview.length > 0 && <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Total', stats.total], ['Valid', stats.valid], ['Duplicates', stats.duplicate], ['Invalid', stats.invalid]].map(([label, value]) => <div key={String(label)} className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">{label}</div><div className="text-xl font-bold">{value}</div></div>)}</div>
            <p className="text-xs text-slate-500">{fileName} · Fields are mapped by standard column names. Custom columns are preserved.</p>
            <div className="max-h-72 overflow-auto border border-slate-100"><table className="w-full min-w-[900px]"><thead><tr>{Object.keys(preview[0]).slice(0, 10).map((key) => <th key={key} className="th">{key}</th>)}</tr></thead><tbody>{preview.slice(0, 50).map((row, index) => <tr key={index}>{Object.keys(preview[0]).slice(0, 10).map((key) => <td key={key} className="td">{String(row[key] ?? '')}</td>)}</tr>)}</tbody></table></div>
          </>}
          <div className="flex justify-end gap-2"><button className="btn btn-ghost" onClick={() => setUpload(false)}>Cancel</button><button className="btn btn-primary" disabled={!preview.length || busy} onClick={() => void confirmImport()}>{busy ? 'Importing…' : 'Confirm Upload'}</button></div>
        </div>
      </Modal>}

      {assignment && <Modal title="Assign Leads to BDE" onClose={() => setAssignment(false)}>
        <div className="space-y-4">
          <p className={`text-sm ${selectedLeads.length ? 'text-slate-600' : 'font-semibold text-amber-700'}`}>{selectedLeads.length ? `${selectedLeads.length} lead${selectedLeads.length === 1 ? '' : 's'} selected.` : 'No leads selected. Close this dialog and select lead rows first.'}</p>
          <div><label className="label">Assignment Method</label><select className="input" value={assignmentMethod} onChange={(event) => setAssignmentMethod(event.target.value as 'manual' | 'automatic')}><option value="automatic">Distribute selected leads across selected BDEs</option><option value="manual">Assign all selected leads to one BDE</option></select></div>
          <p className="text-xs text-slate-500">{assignmentMethod === 'automatic' ? 'Select multiple BDEs to share the selected leads as evenly as possible.' : 'Manual assignment selects one BDE. Selecting a second BDE switches to equal distribution.'}</p>
          {bdesFetch.loading ? <Skeleton className="h-16 w-full" />
            : bdesFetch.error ? <ErrorBox text={bdesFetch.error} onRetry={bdesFetch.reload} />
              : bdesFetch.data?.items.length ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>{bdeIds.length} of {bdesFetch.data.items.length} BDEs selected</span>
                    <button type="button" className="font-semibold text-crimson-700 underline" onClick={() => {
                      const allSelected = bdeIds.length === bdesFetch.data!.items.length;
                      const next = allSelected ? [] : bdesFetch.data!.items.map((bde) => bde.id);
                      setBdeIds(next);
                      setAssignmentMethod(next.length > 1 ? 'automatic' : 'manual');
                    }}>{bdeIds.length === bdesFetch.data.items.length ? 'Clear selection' : 'Select all BDEs'}</button>
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto">{bdesFetch.data.items.map((bde) => <label key={bde.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <input type="checkbox" checked={bdeIds.includes(bde.id)} onChange={(event) => {
                      const checked = event.target.checked;
                      const next = checked ? [...bdeIds, bde.id] : bdeIds.filter((id) => id !== bde.id);
                      if (checked && assignmentMethod === 'manual' && bdeIds.length > 0) setAssignmentMethod('automatic');
                      if (!checked && assignmentMethod === 'automatic' && next.length <= 1) setAssignmentMethod('manual');
                      setBdeIds(next);
                    }} /><FiPhone /><span className="font-semibold">{bde.name}</span><span className="text-slate-500">{bde.employeeId}</span>
                  </label>)}</div>
                </div>
              ) : <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">No active BDE accounts are available. Add an employee with <b>Role = BDE</b>, or activate an existing BDE, in <a className="font-semibold underline" href="/admin/champs">Bangalore Champs</a>.</div>}
          <div className="flex justify-end gap-2"><button type="button" className="btn btn-ghost" onClick={() => setAssignment(false)}>Cancel</button><button type="button" className="btn btn-primary" disabled={!selectedLeads.length || !bdeIds.length || busy} onClick={() => void assignLeads()}>{busy ? 'Assigning…' : 'Done'}</button></div>
        </div>
      </Modal>}
    </div>
  );
}
