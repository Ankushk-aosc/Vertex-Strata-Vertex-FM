import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, UserPlus, X, Mail, Phone, Inbox, Search } from 'lucide-react';
import { DataTable } from '../../components/ui/DataTable';
import { Toast } from '../../components/ui/Toast';
import { problemText } from '../../lib/apiClient';
import { CONTACT_ROLES, contactName, createContact, fetchContacts, type ApiContact, type ContactRole } from '../../lib/contactsApi';
import { fetchServiceRequests, type ApiServiceRequest } from '../../lib/fmWorkApi';
import { useCan } from '../../lib/myPermissions';

const inputCls = 'w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]';
const labelCls = 'block text-[11px] font-bold text-[#102747] mb-1';
const cell = 'font-sans font-bold text-[#102747] text-xs';
const roleWord = (r: string) => r.charAt(0).toUpperCase() + r.slice(1);

/**
 * Contacts directory (GET/POST /contacts, strata.contact.manage). The drawer lists the service requests a contact
 * raised (GET /fm/service-requests, fm.request.triage) — the only FM record the API links to a contact.
 */
export const CRMContacts: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('strata.contact.manage');
  const canSeeRequests = can('fm.request.triage');
  const [contacts, setContacts] = useState<ApiContact[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [q, setQ] = useState('');
  /** The search actually sent: applied on submit, not on every keystroke. */
  const [applied, setApplied] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ApiContact | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const load = useCallback(
    async (more?: string) => {
      setError(null);
      try {
        const page = await fetchContacts({ q: applied || undefined, cursor: more });
        setContacts((prev) => (more && prev ? [...prev, ...page.data] : page.data));
        setCursor(page.nextCursor);
      } catch (e) {
        setError(problemText(e, 'Contacts could not be loaded.'));
      }
    },
    [applied],
  );

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (loaded && !allowed) {
    return (
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-6 text-xs text-[#4A6585] max-w-7xl mx-auto" role="status">
        You do not have access to the contacts directory. It needs the strata.contact.manage permission.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">CRM Contacts & Directory</h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">People and companies on record for this organisation</p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(q.trim());
            }}
          >
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <input aria-label="Search contacts" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-8 pr-3 py-2 border border-[#CBD5E1] rounded-lg text-xs w-52" />
          </form>
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Contact</span>
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}
      {!contacts && !error && <p className="text-xs text-[#71849A]">Loading contacts…</p>}

      {contacts && (
        <DataTable
          data={contacts}
          keyExtractor={(c) => c.id}
          onRowClick={(c) => setSelected(c)}
          emptyState={<span className="text-xs text-[#71849A]">No contacts yet.</span>}
          columns={[
            { key: 'name', header: 'Contact Name', render: (c) => <span className={cell}>{contactName(c)}</span> },
            { key: 'kind', header: 'Type', render: (c) => <span className={cell}>{c.kind === 'company' ? 'Company' : 'Person'}</span> },
            { key: 'roles', header: 'Roles', render: (c) => <span className={cell}>{c.roles?.length ? c.roles.map(roleWord).join(', ') : '—'}</span> },
            { key: 'email', header: 'Email', render: (c) => <span className={cell}>{c.email ?? '—'}</span> },
            { key: 'phone', header: 'Phone', render: (c) => <span className={cell}>{c.phone ?? '—'}</span> },
          ]}
        />
      )}
      {cursor && (
        <button type="button" onClick={() => void load(cursor)} className="px-3 py-1.5 border border-[#CBD5E1] rounded-lg text-xs font-bold text-[#102747]">
          Load more
        </button>
      )}

      {isAddOpen && (
        <AddContactModal
          onClose={() => setIsAddOpen(false)}
          onCreated={(c) => {
            setIsAddOpen(false);
            setContacts((prev) => [c, ...(prev ?? [])]);
            setToastMessage(`Contact "${contactName(c)}" added.`);
          }}
        />
      )}

      {selected && <ContactDrawer contact={selected} canSeeRequests={canSeeRequests} onClose={() => setSelected(null)} />}

      {toastMessage && <Toast message={toastMessage} type="success" onClose={() => setToastMessage(null)} />}
    </div>
  );
};

const AddContactModal: React.FC<{ onClose: () => void; onCreated: (c: ApiContact) => void }> = ({ onClose, onCreated }) => {
  const [kind, setKind] = useState<'person' | 'company'>('person');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<ContactRole | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onCreated(await createContact({ kind, firstName, lastName, companyName, email, phone, roles: role ? [role] : [] }));
    } catch (err) {
      setError(problemText(err, 'The contact could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Add contact">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] overflow-hidden my-8">
        <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[#00B5A4]" />
            <h3 className="font-bold text-sm">Add New Contact</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-white/70 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4 text-xs">
          <div className="flex gap-2">
            {(['person', 'company'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-lg border font-bold ${kind === k ? 'bg-[#102747] text-white border-[#102747]' : 'border-[#CBD5E1] text-[#102747]'}`}>
                {k === 'person' ? 'Person' : 'Company'}
              </button>
            ))}
          </div>

          {kind === 'person' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="c-first" className={labelCls}>First Name</label>
                <input id="c-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor="c-last" className={labelCls}>Last Name</label>
                <input id="c-last" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputCls} />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="c-company" className={labelCls}>Company Name</label>
              <input id="c-company" required value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputCls} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-email" className={labelCls}>Email Address</label>
              <input id="c-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="c-phone" className={labelCls}>Phone</label>
              <input id="c-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div>
            <label htmlFor="c-role" className={labelCls}>Role</label>
            <select id="c-role" value={role} onChange={(e) => setRole(e.target.value as ContactRole | '')} className={inputCls}>
              <option value="">None</option>
              {CONTACT_ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleWord(r)}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p role="alert" className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-end gap-2.5">
            <button type="button" onClick={onClose} className="px-4 py-2 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold hover:bg-[#F4F8FC]">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-2xs disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ContactDrawer: React.FC<{ contact: ApiContact; canSeeRequests: boolean; onClose: () => void }> = ({ contact, canSeeRequests, onClose }) => {
  const [requests, setRequests] = useState<ApiServiceRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canSeeRequests) return;
    let active = true;
    fetchServiceRequests()
      .then((r) => active && setRequests(r.data.filter((sr) => sr.requesterContactId === contact.id)))
      .catch((e) => active && setError(problemText(e, 'Service requests could not be loaded.')));
    return () => {
      active = false;
    };
  }, [contact.id, canSeeRequests]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end" role="dialog" aria-modal="true" aria-label={contactName(contact)}>
      <div className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-[#E5EEF5] flex flex-col">
        <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">{contactName(contact)}</h3>
            <p className="text-[11px] text-[#27C6B8] font-medium">{contact.roles?.length ? contact.roles.map(roleWord).join(', ') : contact.kind === 'company' ? 'Company' : 'Person'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close contact history" className="p-1 rounded hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-[#F9FBFD] border-b border-[#E5EEF5] flex items-center gap-4 text-xs text-[#71849A]">
          <span className="inline-flex items-center gap-1">
            <Mail className="w-3.5 h-3.5" /> {contact.email ?? '—'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Phone className="w-3.5 h-3.5" /> {contact.phone ?? '—'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
          <h4 className="font-bold text-[#102747] flex items-center gap-1.5">
            <Inbox className="w-3.5 h-3.5 text-[#008F87]" /> Service requests raised
          </h4>
          {!canSeeRequests && <p className="text-[#71849A]">You do not have access to service requests.</p>}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {canSeeRequests && !requests && !error && <p className="text-[#71849A]">Loading…</p>}
          {requests && requests.length === 0 && <p className="text-[#71849A]">This contact has not raised any service requests.</p>}
          {requests?.map((sr) => (
            <div key={sr.id} className="p-3 rounded-lg border border-[#E5EEF5] space-y-1">
              <div className="flex justify-between font-bold text-[#102747]">
                <span>{sr.number}</span>
                <span className="text-[10px] uppercase text-[#008F87]">{sr.status}</span>
              </div>
              <p className="text-[#4A6585]">{sr.description}</p>
              {sr.workOrderId && (
                <Link to={`/app/fm/work-orders/${sr.workOrderId}`} className="font-bold text-[#1493B8] hover:underline">
                  Open work order →
                </Link>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
