import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { StatusBadge, type StatusFamily } from '../../components/common/StatusBadge';
import { Modal } from '../finance/StrataFinanceActions';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, apiWriteErrorMessage } from '../../services/api/vertexApi';
import { centsFromText } from '../../services/api/strataFinanceWrites';
import {
  addOwner,
  completeComplianceItem,
  createComplianceItem,
  createLot,
  createPolicy,
  createScheme,
  entitlementPct,
  fetchAllSchemes,
  fetchComplianceItems,
  fetchLots,
  fetchPolicies,
  fetchRoll,
  lotLabel,
  renewPolicy,
  type ComplianceItem,
  type Lot,
  type NewScheme,
  type Policy,
  type Roll,
  type Scheme,
} from '../../services/api/strataPropertyApi';

export type PropertyTab = 'schemes' | 'roll' | 'compliance';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const labelCls = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';
const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2 px-2 text-xs text-[#334B68] align-top';
const today = () => new Date().toISOString().slice(0, 10);

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

const Field: React.FC<{ id: string; label: string; children: React.ReactNode }> = ({ id, label, children }) => (
  <div>
    <label htmlFor={id} className={labelCls}>
      {label}
    </label>
    {children}
  </div>
);

const HEAD: Record<PropertyTab, { title: string; description: string }> = {
  schemes: { title: 'Schemes Register', description: 'Strata schemes you manage: registration, jurisdiction, levy frequency, lots and unit entitlement.' },
  roll: { title: 'Strata Roll & Lots', description: 'The statutory roll of each scheme: lots, unit entitlement, owners and occupiers today.' },
  compliance: { title: 'Insurance & Compliance', description: 'Insurance policies with renewal status, and statutory compliance items with due dates.' },
};

/**
 * Strata property screens (FE-07): every figure comes from the API (scheme register, roll, lots, ownerships,
 * insurance and compliance). Create buttons show only when GET /me grants the permission the API checks.
 */
export const StrataPropertyLive: React.FC<{ tab: PropertyTab }> = ({ tab }) => {
  const [params, setParams] = useSearchParams();
  const [schemes, setSchemes] = useState<Scheme[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const { can } = useCan();
  const schemeId = params.get('scheme') ?? schemes?.[0]?.id ?? '';
  const setSchemeId = (id: string) => setParams((p) => {
    const n = new URLSearchParams(p);
    n.set('scheme', id);
    return n;
  });

  useEffect(() => {
    let active = true;
    fetchAllSchemes()
      .then((s) => active && setSchemes(s.sort((a, b) => a.name.localeCompare(b.name))))
      .catch((e) => active && setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
    return () => {
      active = false;
    };
  }, [tick]);

  const head = HEAD[tab];
  const schemePicker = schemes && schemes.length > 0 && tab !== 'schemes' && (
    <div className="flex items-center gap-2 text-xs">
      <label htmlFor="prop-scheme" className="font-bold text-[#334B68]">
        Scheme
      </label>
      <select id="prop-scheme" className={input + ' w-72'} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
        {schemes.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({s.registrationNo})
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102747] font-sans">{head.title}</h2>
            <p className="text-xs text-[#71849A] font-medium mt-0.5 font-sans">{head.description}</p>
          </div>
          {schemePicker}
        </div>
        <div className="pt-3 space-y-3">
          <Alert text={error} />
          {!schemes && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
          {schemes && tab === 'schemes' && <SchemesView schemes={schemes} canCreate={can('strata.scheme.manage')} onChanged={() => setTick((n) => n + 1)} />}
          {schemes && schemes.length === 0 && tab !== 'schemes' && <p className="text-xs text-[#334B68]">No schemes yet. Create one on the Schemes page.</p>}
          {schemes && schemeId && tab === 'roll' && <RollView key={schemeId} schemeId={schemeId} canAddLot={can('strata.scheme.manage')} canAddOwner={can('strata.contact.manage')} />}
          {schemes && schemeId && tab === 'compliance' && <ComplianceView key={schemeId} schemeId={schemeId} allowed={can('strata.insurance.manage')} />}
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------------------------------------------- schemes

const SchemesView: React.FC<{ schemes: Scheme[]; canCreate: boolean; onChanged: () => void }> = ({ schemes, canCreate, onChanged }) => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? schemes.filter((s) => `${s.name} ${s.registrationNo} ${s.jurisdiction} ${s.address?.suburb ?? ''}`.toLowerCase().includes(t)) : schemes;
  }, [schemes, q]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden />
          <input aria-label="Search schemes" className={input + ' pl-8'} placeholder="Search name, registration, suburb…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {canCreate && (
          <button type="button" className={primary} onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" /> New Scheme
          </button>
        )}
      </div>
      <p className="text-[11px] text-[#71849A]">
        Showing {shown.length} of {schemes.length} schemes
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
              {['Scheme', 'Registration', 'Jurisdiction', 'Lots', 'Entitlement', 'Levies', 'Status', ''].map((h) => (
                <th key={h} className={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {shown.map((s) => (
              <tr key={s.id}>
                <td className={td}>
                  <div className="font-bold text-[#102747]">{s.name}</div>
                  <div className="text-[11px] text-[#71849A]">{[s.address?.line1, s.address?.suburb, s.address?.state].filter(Boolean).join(', ') || '—'}</div>
                </td>
                <td className={td + ' font-mono'}>{s.registrationNo}</td>
                <td className={td}>{s.jurisdiction}</td>
                <td className={td}>{s.lotCount ?? '—'}</td>
                <td className={td}>{s.totalEntitlement ?? '—'}</td>
                <td className={td + ' capitalize'}>{s.levyFrequency.replace('_', ' ')}</td>
                <td className={td}>
                  <StatusBadge status={s.status} family={s.status === 'active' ? 'done' : 'info'} />
                </td>
                <td className={td + ' whitespace-nowrap space-x-1'}>
                  <button type="button" className={small} onClick={() => navigate(`/app/property/roll?scheme=${s.id}`)}>
                    Roll
                  </button>
                  <button type="button" className={small} onClick={() => navigate(`/app/property/compliance?scheme=${s.id}`)}>
                    Compliance
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="text-xs text-[#334B68] py-3">{schemes.length ? 'No scheme matches the search.' : 'No schemes yet.'}</p>}
      </div>
      {creating && (
        <NewSchemeModal
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            onChanged();
          }}
        />
      )}
    </>
  );
};

const JURISDICTIONS = ['AU-NSW', 'AU-QLD', 'AU-VIC', 'AU-WA', 'AU-SA', 'AU-TAS', 'AU-ACT', 'AU-NT', 'NZ'];

const NewSchemeModal: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [f, setF] = useState({ name: '', registrationNo: '', jurisdiction: 'AU-QLD', line1: '', suburb: '', state: 'QLD', postcode: '', levyFrequency: 'quarterly' as NewScheme['levyFrequency'], firstDueDate: today() });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createScheme({
        name: f.name.trim(),
        registrationNo: f.registrationNo.trim(),
        jurisdiction: f.jurisdiction,
        address: { line1: f.line1.trim() || undefined, suburb: f.suburb.trim() || undefined, state: f.state.trim() || undefined, postcode: f.postcode.trim() || undefined, country: f.jurisdiction.slice(0, 2) },
        levyFrequency: f.levyFrequency,
        firstDueDate: f.firstDueDate,
      });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The scheme could not be created.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="New scheme" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="ns-name" label="Scheme name">
            <input id="ns-name" required maxLength={200} className={input} value={f.name} onChange={set('name')} />
          </Field>
          <Field id="ns-reg" label="Registration no. (e.g. SP 12345)">
            <input id="ns-reg" required maxLength={40} className={input} value={f.registrationNo} onChange={set('registrationNo')} />
          </Field>
          <Field id="ns-jur" label="Jurisdiction">
            <select id="ns-jur" className={input} value={f.jurisdiction} onChange={set('jurisdiction')}>
              {JURISDICTIONS.map((j) => (
                <option key={j}>{j}</option>
              ))}
            </select>
          </Field>
          <Field id="ns-freq" label="Levy frequency">
            <select id="ns-freq" className={input} value={f.levyFrequency} onChange={set('levyFrequency')}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="half_yearly">Half-yearly</option>
              <option value="annual">Annual</option>
            </select>
          </Field>
          <Field id="ns-line1" label="Street address">
            <input id="ns-line1" maxLength={200} className={input} value={f.line1} onChange={set('line1')} />
          </Field>
          <Field id="ns-suburb" label="Suburb">
            <input id="ns-suburb" maxLength={100} className={input} value={f.suburb} onChange={set('suburb')} />
          </Field>
          <Field id="ns-state" label="State">
            <input id="ns-state" maxLength={50} className={input} value={f.state} onChange={set('state')} />
          </Field>
          <Field id="ns-postcode" label="Postcode">
            <input id="ns-postcode" maxLength={10} className={input} value={f.postcode} onChange={set('postcode')} />
          </Field>
          <Field id="ns-due" label="First levy due date">
            <input id="ns-due" type="date" required className={input} value={f.firstDueDate} onChange={set('firstDueDate')} />
          </Field>
        </div>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !f.name.trim() || !f.registrationNo.trim()}>
            {busy ? 'Creating…' : 'Create scheme'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------------------------------------- roll

const RollView: React.FC<{ schemeId: string; canAddLot: boolean; canAddOwner: boolean }> = ({ schemeId, canAddLot, canAddOwner }) => {
  const [roll, setRoll] = useState<Roll | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);
  const [addingLot, setAddingLot] = useState(false);
  const [ownerFor, setOwnerFor] = useState<{ lotId: string; label: string } | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all([fetchRoll(schemeId), fetchLots(schemeId)])
      .then(([r, l]) => {
        if (!active) return;
        setRoll(r);
        setLots(l);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'The strata roll could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, tick]);

  const lotById = useMemo(() => new Map(lots.map((l) => [l.id, l])), [lots]);
  const total = roll ? roll.lots.reduce((s, l) => s + l.entitlement, 0) : 0;
  const owners = roll ? new Set(roll.lots.flatMap((l) => l.owners.map((o) => o.contactId))).size : 0;
  const occupied = roll ? roll.lots.filter((l) => l.occupiers.length > 0).length : 0;
  const shown = useMemo(() => {
    const rows = [...(roll?.lots ?? [])].sort((a, b) => a.lotNumber.localeCompare(b.lotNumber, 'en', { numeric: true }));
    const t = q.trim().toLowerCase();
    return t ? rows.filter((l) => `${l.lotNumber} ${l.unitLabel ?? ''} ${l.owners.map((o) => o.name).join(' ')} ${l.occupiers.map((o) => o.name).join(' ')} ${lotById.get(l.lotId)?.crn ?? ''}`.toLowerCase().includes(t)) : rows;
  }, [roll, q, lotById]);

  if (error) return <Alert text={error} />;
  if (!roll) return <p role="status" className="text-xs text-[#334B68]">Loading…</p>;
  return (
    <>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['Lots', roll.lots.length],
          ['Unit entitlement', total],
          ['Owners', owners],
          ['Lots with an occupier', occupied],
        ].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl border border-[#E5EEF5] p-3">
            <dt className="text-[11px] font-semibold text-[#71849A]">{k}</dt>
            <dd className="text-xl font-black text-[#102747] font-mono">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden />
          <input aria-label="Search the roll" className={input + ' pl-8'} placeholder="Search lot, owner, CRN…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {canAddLot && (
          <button type="button" className={primary} onClick={() => setAddingLot(true)}>
            <Plus className="w-4 h-4" /> Add Lot
          </button>
        )}
      </div>
      <p className="text-[11px] text-[#71849A]">
        Roll as at {roll.asAt} · {shown.length} of {roll.lots.length} lots
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
              {['Lot', 'Owners', 'Occupiers', 'Entitlement', 'CRN', 'Type', ''].map((h) => (
                <th key={h} className={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {shown.map((l) => {
              const lot = lotById.get(l.lotId);
              return (
                <tr key={l.lotId}>
                  <td className={td + ' font-bold text-[#102747] whitespace-nowrap'}>{lotLabel(l)}</td>
                  <td className={td}>{l.owners.length ? l.owners.map((o) => `${o.name}${o.sharePct < 100 ? ` (${o.sharePct}%)` : ''}`).join(', ') : <span className="text-amber-700">No owner recorded</span>}</td>
                  <td className={td}>{l.occupiers.length ? l.occupiers.map((o) => o.name).join(', ') : '—'}</td>
                  <td className={td + ' whitespace-nowrap'}>
                    {l.entitlement} <span className="text-[#71849A]">({entitlementPct(l.entitlement, total)}%)</span>
                  </td>
                  <td className={td + ' font-mono'}>{lot?.crn ?? '—'}</td>
                  <td className={td + ' capitalize'}>{lot?.lotType ?? '—'}</td>
                  <td className={td + ' whitespace-nowrap space-x-1'}>
                    <Link className={small} to={`/app/property/lots/${l.lotId}/ledger`}>
                      Ledger
                    </Link>
                    {canAddOwner && (
                      <button type="button" className={small} onClick={() => setOwnerFor({ lotId: l.lotId, label: lotLabel(l) })}>
                        {l.owners.length ? 'Change owner' : 'Add owner'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="text-xs text-[#334B68] py-3">{roll.lots.length ? 'No lot matches the search.' : 'No lots in this scheme yet.'}</p>}
      </div>
      {addingLot && (
        <NewLotModal
          schemeId={schemeId}
          onClose={() => setAddingLot(false)}
          onDone={() => {
            setAddingLot(false);
            setTick((n) => n + 1);
          }}
        />
      )}
      {ownerFor && (
        <OwnerModal
          lot={ownerFor}
          onClose={() => setOwnerFor(null)}
          onDone={() => {
            setOwnerFor(null);
            setTick((n) => n + 1);
          }}
        />
      )}
    </>
  );
};

const NewLotModal: React.FC<{ schemeId: string; onClose: () => void; onDone: () => void }> = ({ schemeId, onClose, onDone }) => {
  const [f, setF] = useState({ lotNumber: '', unitLabel: '', floorLabel: '', entitlement: '', lotType: 'residential' as 'residential' | 'commercial' | 'parking' | 'storage' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const entitlement = Number(f.entitlement);
  const valid = /^\d{1,4}$/.test(f.lotNumber) && Number.isInteger(entitlement) && entitlement >= 1;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createLot(schemeId, { lotNumber: f.lotNumber, unitLabel: f.unitLabel.trim() || undefined, floorLabel: f.floorLabel.trim() || undefined, entitlement, lotType: f.lotType });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The lot could not be added.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="Add lot" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="nl-no" label="Lot number">
            <input id="nl-no" required inputMode="numeric" maxLength={4} className={input} value={f.lotNumber} onChange={set('lotNumber')} />
          </Field>
          <Field id="nl-ent" label="Unit entitlement">
            <input id="nl-ent" required inputMode="numeric" className={input} value={f.entitlement} onChange={set('entitlement')} />
          </Field>
          <Field id="nl-unit" label="Unit (optional)">
            <input id="nl-unit" maxLength={40} className={input} value={f.unitLabel} onChange={set('unitLabel')} />
          </Field>
          <Field id="nl-floor" label="Floor (optional)">
            <input id="nl-floor" maxLength={40} className={input} value={f.floorLabel} onChange={set('floorLabel')} />
          </Field>
          <Field id="nl-type" label="Lot type">
            <select id="nl-type" className={input} value={f.lotType} onChange={set('lotType')}>
              <option value="residential">Residential</option>
              <option value="commercial">Commercial</option>
              <option value="parking">Parking</option>
              <option value="storage">Storage</option>
            </select>
          </Field>
        </div>
        <p className="text-[11px] text-[#71849A]">The customer reference number (CRN) is generated by the system.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Adding…' : 'Add lot'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const OwnerModal: React.FC<{ lot: { lotId: string; label: string }; onClose: () => void; onDone: () => void }> = ({ lot, onClose, onDone }) => {
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', validFrom: today(), ownershipType: 'owner_occupier' as 'owner_occupier' | 'investor' | 'company', endCurrent: true });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addOwner(lot.lotId, { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim() || undefined, phone: f.phone.trim() || undefined, validFrom: f.validFrom, ownershipType: f.ownershipType, endCurrentOwnership: f.endCurrent });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The owner could not be recorded.'));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Owner of ${lot.label}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="ow-first" label="First name">
            <input id="ow-first" required maxLength={100} className={input} value={f.firstName} onChange={set('firstName')} />
          </Field>
          <Field id="ow-last" label="Last name">
            <input id="ow-last" required maxLength={100} className={input} value={f.lastName} onChange={set('lastName')} />
          </Field>
          <Field id="ow-email" label="Email (optional)">
            <input id="ow-email" type="email" maxLength={254} className={input} value={f.email} onChange={set('email')} />
          </Field>
          <Field id="ow-phone" label="Phone (optional)">
            <input id="ow-phone" maxLength={30} className={input} value={f.phone} onChange={set('phone')} />
          </Field>
          <Field id="ow-from" label="Owner from">
            <input id="ow-from" type="date" required className={input} value={f.validFrom} onChange={set('validFrom')} />
          </Field>
          <Field id="ow-type" label="Ownership">
            <select id="ow-type" className={input} value={f.ownershipType} onChange={set('ownershipType')}>
              <option value="owner_occupier">Owner-occupier</option>
              <option value="investor">Investor</option>
              <option value="company">Company</option>
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#334B68]">
          <input type="checkbox" checked={f.endCurrent} onChange={(e) => setF((x) => ({ ...x, endCurrent: e.target.checked }))} />
          End the current ownership the day before (a sale)
        </label>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !f.firstName.trim() || !f.lastName.trim()}>
            {busy ? 'Saving…' : 'Record owner'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------------------------------- compliance

const POLICY_FAMILY: Record<Policy['status'], StatusFamily> = { active: 'done', pending: 'info', expiring: 'warning', expired: 'error', renewed: 'info' };
const ITEM_FAMILY: Record<ComplianceItem['status'], StatusFamily> = { open: 'info', due_soon: 'warning', overdue: 'error', completed: 'done' };

const ComplianceView: React.FC<{ schemeId: string; allowed: boolean }> = ({ schemeId, allowed }) => {
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [items, setItems] = useState<ComplianceItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<'policy' | 'item' | null>(null);
  const [renewing, setRenewing] = useState<Policy | null>(null);
  const [completing, setCompleting] = useState<ComplianceItem | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setError(null);
    Promise.all([fetchPolicies(schemeId), fetchComplianceItems(schemeId)])
      .then(([p, i]) => {
        if (!active) return;
        setPolicies(p);
        setItems(i);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'Insurance and compliance could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, allowed, tick]);

  if (!allowed) return <p role="note" className="text-xs text-[#71849A]">Insurance and compliance are managed by strata managers; your role cannot view them.</p>;
  if (error) return <Alert text={error} />;
  if (!policies || !items) return <p role="status" className="text-xs text-[#334B68]">Loading…</p>;

  const current = policies.filter((p) => p.status === 'active' || p.status === 'expiring');
  const sumInsured = current.reduce((s, p) => s + (p.sumInsuredCents ?? 0), 0);
  const premiums = current.reduce((s, p) => s + (p.premiumCents ?? 0), 0);
  const attention = policies.filter((p) => p.status === 'expiring' || p.status === 'expired').length + items.filter((i) => i.status === 'due_soon' || i.status === 'overdue').length;

  return (
    <>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#E5EEF5] p-3">
          <dt className="text-[11px] font-semibold text-[#71849A]">Current policies</dt>
          <dd className="text-xl font-black text-[#102747] font-mono">{current.length}</dd>
        </div>
        <div className="rounded-xl border border-[#E5EEF5] p-3">
          <dt className="text-[11px] font-semibold text-[#71849A]">Sum insured (current)</dt>
          <dd className="text-xl font-black text-[#102747]">
            <MoneyText cents={sumInsured} />
          </dd>
        </div>
        <div className="rounded-xl border border-[#E5EEF5] p-3">
          <dt className="text-[11px] font-semibold text-[#71849A]">Premiums (current)</dt>
          <dd className="text-xl font-black text-[#102747]">
            <MoneyText cents={premiums} />
          </dd>
        </div>
        <div className="rounded-xl border border-[#E5EEF5] p-3">
          <dt className="text-[11px] font-semibold text-[#71849A]">Needing attention</dt>
          <dd className={`text-xl font-black font-mono ${attention ? 'text-amber-700' : 'text-[#102747]'}`}>{attention}</dd>
        </div>
      </dl>

      <section aria-labelledby="pol-h" className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 id="pol-h" className="text-sm font-bold text-[#102747]">
            Insurance policies
          </h3>
          <button type="button" className={primary} onClick={() => setModal('policy')}>
            <Plus className="w-4 h-4" /> New Policy
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                {['Policy', 'Type', 'Insurer', 'Sum insured', 'Premium', 'Period', 'Status', ''].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {policies.map((p) => (
                <tr key={p.id}>
                  <td className={td + ' font-mono font-bold text-[#102747]'}>{p.policyNo}</td>
                  <td className={td}>{p.type}</td>
                  <td className={td}>{p.insurer}</td>
                  <td className={td}>{p.sumInsuredCents == null ? '—' : <MoneyText cents={p.sumInsuredCents} />}</td>
                  <td className={td}>{p.premiumCents == null ? '—' : <MoneyText cents={p.premiumCents} />}</td>
                  <td className={td + ' whitespace-nowrap'}>
                    {p.startDate} → {p.endDate}
                    {(p.status === 'active' || p.status === 'expiring') && <div className="text-[10px] text-[#71849A]">{p.daysToExpiry} days to expiry</div>}
                  </td>
                  <td className={td}>
                    <StatusBadge status={p.status} family={POLICY_FAMILY[p.status]} />
                  </td>
                  <td className={td}>
                    {(p.status === 'active' || p.status === 'expiring' || p.status === 'expired') && (
                      <button type="button" className={small} onClick={() => setRenewing(p)}>
                        Renew
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {policies.length === 0 && <p className="text-xs text-[#334B68] py-2">No insurance policies recorded for this scheme.</p>}
        </div>
      </section>

      <section aria-labelledby="ci-h" className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 id="ci-h" className="text-sm font-bold text-[#102747]">
            Statutory compliance
          </h3>
          <button type="button" className={primary} onClick={() => setModal('item')}>
            <Plus className="w-4 h-4" /> New Item
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                {['Item', 'Due', 'Status', 'Notes', ''].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className={td + ' font-bold text-[#102747]'}>{i.type}</td>
                  <td className={td + ' whitespace-nowrap'}>
                    {i.dueDate}
                    {i.status !== 'completed' && <div className={`text-[10px] ${i.daysToDue < 0 ? 'text-rose-700' : 'text-[#71849A]'}`}>{i.daysToDue < 0 ? `${-i.daysToDue} days overdue` : `in ${i.daysToDue} days`}</div>}
                  </td>
                  <td className={td}>
                    <StatusBadge status={i.status.replace('_', ' ')} family={ITEM_FAMILY[i.status]} />
                  </td>
                  <td className={td}>{i.notes ?? '—'}</td>
                  <td className={td}>
                    {i.status !== 'completed' && (
                      <button type="button" className={small} onClick={() => setCompleting(i)}>
                        Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.length === 0 && <p className="text-xs text-[#334B68] py-2">No compliance items recorded for this scheme.</p>}
        </div>
      </section>
      <div className="flex justify-end">
        <button type="button" className={small + ' flex items-center gap-1'} onClick={reload}>
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      {modal === 'policy' && <PolicyModal schemeId={schemeId} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {modal === 'item' && <ItemModal schemeId={schemeId} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {renewing && <RenewModal policy={renewing} onClose={() => setRenewing(null)} onDone={() => { setRenewing(null); reload(); }} />}
      {completing && <CompleteModal item={completing} onClose={() => setCompleting(null)} onDone={() => { setCompleting(null); reload(); }} />}
    </>
  );
};

/** "" stays null; otherwise whole cents or NaN (invalid). */
const optionalCents = (text: string): number | null => (text.trim() ? (centsFromText(text) ?? Number.NaN) : null);

const PolicyModal: React.FC<{ schemeId: string; onClose: () => void; onDone: () => void }> = ({ schemeId, onClose, onDone }) => {
  const [f, setF] = useState({ insurer: '', policyNo: '', type: 'Building', sumInsured: '', premium: '', startDate: today(), endDate: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const sum = optionalCents(f.sumInsured);
  const prem = optionalCents(f.premium);
  const valid = f.insurer.trim() && f.policyNo.trim() && f.type.trim() && f.endDate > f.startDate && !Number.isNaN(sum) && !Number.isNaN(prem);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createPolicy(schemeId, { insurer: f.insurer.trim(), policyNo: f.policyNo.trim(), type: f.type.trim(), sumInsuredCents: sum, premiumCents: prem, startDate: f.startDate, endDate: f.endDate, notes: f.notes.trim() || undefined });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The policy could not be saved.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="New insurance policy" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="np-ins" label="Insurer">
            <input id="np-ins" required maxLength={200} className={input} value={f.insurer} onChange={set('insurer')} />
          </Field>
          <Field id="np-no" label="Policy number">
            <input id="np-no" required maxLength={100} className={input} value={f.policyNo} onChange={set('policyNo')} />
          </Field>
          <Field id="np-type" label="Type (e.g. Building, Public liability)">
            <input id="np-type" required maxLength={100} className={input} value={f.type} onChange={set('type')} />
          </Field>
          <Field id="np-sum" label="Sum insured ($, optional)">
            <input id="np-sum" inputMode="decimal" className={input} value={f.sumInsured} onChange={set('sumInsured')} />
          </Field>
          <Field id="np-prem" label="Premium ($, optional)">
            <input id="np-prem" inputMode="decimal" className={input} value={f.premium} onChange={set('premium')} />
          </Field>
          <div />
          <Field id="np-start" label="Start">
            <input id="np-start" type="date" required className={input} value={f.startDate} onChange={set('startDate')} />
          </Field>
          <Field id="np-end" label="End">
            <input id="np-end" type="date" required className={input} value={f.endDate} onChange={set('endDate')} />
          </Field>
        </div>
        <Field id="np-notes" label="Notes (optional)">
          <input id="np-notes" maxLength={2000} className={input} value={f.notes} onChange={set('notes')} />
        </Field>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Saving…' : 'Save policy'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const RenewModal: React.FC<{ policy: Policy; onClose: () => void; onDone: () => void }> = ({ policy, onClose, onDone }) => {
  const [f, setF] = useState({ policyNo: policy.policyNo, startDate: policy.endDate, endDate: '', premium: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const prem = optionalCents(f.premium);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await renewPolicy(policy.id, { policyNo: f.policyNo.trim(), startDate: f.startDate, endDate: f.endDate, ...(prem !== null ? { premiumCents: prem } : {}) });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The policy could not be renewed.'));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Renew ${policy.policyNo}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="rp-no" label="New policy number">
            <input id="rp-no" required maxLength={100} className={input} value={f.policyNo} onChange={set('policyNo')} />
          </Field>
          <Field id="rp-prem" label="New premium ($, optional)">
            <input id="rp-prem" inputMode="decimal" className={input} value={f.premium} onChange={set('premium')} />
          </Field>
          <Field id="rp-start" label="Start">
            <input id="rp-start" type="date" required className={input} value={f.startDate} onChange={set('startDate')} />
          </Field>
          <Field id="rp-end" label="End">
            <input id="rp-end" type="date" required className={input} value={f.endDate} onChange={set('endDate')} />
          </Field>
        </div>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !f.policyNo.trim() || !(f.endDate > f.startDate) || Number.isNaN(prem)}>
            {busy ? 'Renewing…' : 'Renew policy'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const ItemModal: React.FC<{ schemeId: string; onClose: () => void; onDone: () => void }> = ({ schemeId, onClose, onDone }) => {
  const [f, setF] = useState({ type: '', dueDate: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createComplianceItem(schemeId, { type: f.type.trim(), dueDate: f.dueDate, notes: f.notes.trim() || undefined });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The item could not be saved.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="New compliance item" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field id="ci-type" label="Item (e.g. Annual fire safety statement)">
          <input id="ci-type" required maxLength={200} className={input} value={f.type} onChange={set('type')} />
        </Field>
        <Field id="ci-due" label="Due date">
          <input id="ci-due" type="date" required className={input} value={f.dueDate} onChange={set('dueDate')} />
        </Field>
        <Field id="ci-notes" label="Notes (optional)">
          <input id="ci-notes" maxLength={2000} className={input} value={f.notes} onChange={set('notes')} />
        </Field>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !f.type.trim() || !f.dueDate}>
            {busy ? 'Saving…' : 'Save item'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const CompleteModal: React.FC<{ item: ComplianceItem; onClose: () => void; onDone: () => void }> = ({ item, onClose, onDone }) => {
  const [nextDueDate, setNext] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await completeComplianceItem(item.id, { ...(nextDueDate ? { nextDueDate } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The item could not be completed.'));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Complete: ${item.type}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field id="cc-next" label="Next due date (optional: creates the next occurrence)">
          <input id="cc-next" type="date" className={input} value={nextDueDate} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field id="cc-notes" label="Notes (optional)">
          <input id="cc-notes" maxLength={2000} className={input} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy}>
            {busy ? 'Saving…' : 'Mark complete'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
