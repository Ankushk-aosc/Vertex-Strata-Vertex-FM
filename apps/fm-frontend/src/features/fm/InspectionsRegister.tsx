import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Plus, X } from 'lucide-react';
import { useCan } from '../../lib/myPermissions';
import { apiGet, problemText } from '../../lib/apiClient';
import type { PropertyOption } from '../../lib/fmApi';
import {
  answeredText,
  createInspection,
  createTemplate,
  fetchInspections,
  fetchTemplates,
  pendingFollowUps,
  raiseFollowUps,
  recordResults,
  type Inspection,
  type InspectionTemplate,
  type ItemOutcome,
} from '../../lib/fmInspectionsApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const labelCls = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';
const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2 px-2 text-xs text-[#334B68]';
const OUTCOME_BADGE: Record<string, string> = { pass: 'bg-emerald-50 text-emerald-700 border-emerald-200', fail: 'bg-rose-50 text-rose-700 border-rose-200', open: 'bg-slate-50 text-slate-700 border-slate-200' };

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/50 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label={title}>
    <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-[#E5EEF5] my-8">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[#F0F5FA]">
        <h3 className="text-sm font-bold text-[#102747]">{title}</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600 p-1">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 space-y-3 text-xs">{children}</div>
    </div>
  </div>
);

/**
 * FM inspections (FX-07, FE-08) on /fm/inspections: templates, inspection work orders, results recorded by the
 * assignee, and one follow-up reactive work order per failed item. Actions follow GET /me permissions.
 */
export const InspectionsRegister: React.FC = () => {
  const [filter, setFilter] = useState<'all' | 'open' | 'fail' | 'pass'>('all');
  const [rows, setRows] = useState<Inspection[] | null>(null);
  const [templates, setTemplates] = useState<InspectionTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [modal, setModal] = useState<'template' | 'inspection' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { can } = useCan();
  const canManage = can('fm.workorder.manage');
  const canTemplates = can('fm.maintenanceplan.manage');
  const canExecute = can('fm.workorder.execute');

  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all([fetchInspections(filter === 'all' ? undefined : filter), fetchTemplates()])
      .then(([i, t]) => {
        if (!active) return;
        setRows(i);
        setTemplates(t);
      })
      .catch((e) => active && setError(problemText(e, 'Inspections could not be loaded.')));
    return () => {
      active = false;
    };
  }, [filter, tick]);

  const reload = () => setTick((n) => n + 1);
  const open = rows?.find((r) => r.id === openId) ?? null;
  const counts = useMemo(() => ({ total: rows?.length ?? 0, fail: rows?.filter((r) => r.outcome === 'fail').length ?? 0, followUps: rows?.reduce((s, r) => s + pendingFollowUps(r).length, 0) ?? 0 }), [rows]);

  return (
    <div className="max-w-[1440px] mx-auto space-y-4 font-sans">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
          <div>
            <h1 className="flex items-center gap-2 text-base sm:text-lg font-bold text-[#102747]">
              <CheckSquare className="w-5 h-5 text-[#00B5A4]" /> Inspections
            </h1>
            <p className="text-xs text-[#71849A] mt-0.5">Inspection work orders with a checklist template. A failed item can raise a follow-up work order.</p>
          </div>
          <div className="flex gap-2">
            {canTemplates && (
              <button type="button" className={secondary} onClick={() => setModal('template')}>
                New Template
              </button>
            )}
            {canManage && (
              <button type="button" className={primary} disabled={!templates.length} title={templates.length ? undefined : 'Create a template first'} onClick={() => setModal('inspection')}>
                <Plus className="w-4 h-4" /> New Inspection
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3">
          {(['all', 'open', 'fail', 'pass'] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded-lg text-[11px] font-bold border ${filter === f ? 'bg-[#102747] text-white border-[#102747]' : 'bg-white text-[#102747] border-[#D5E5F2]'}`}>
              {f === 'all' ? 'All' : f === 'open' ? 'In progress' : f === 'fail' ? 'Failed' : 'Passed'}
            </button>
          ))}
          {rows && (
            <span className="text-[11px] text-[#71849A] ml-auto">
              {counts.total} shown · {counts.fail} failed · {counts.followUps} failed item{counts.followUps === 1 ? '' : 's'} without a follow-up · {templates.length} template{templates.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="pt-3 space-y-3">
          <Alert text={error} />
          {!rows && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
          {rows && rows.length === 0 && <p className="text-xs text-[#334B68]">No inspections{filter === 'all' ? ' yet' : ' with this outcome'}.</p>}
          {rows && rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                    {['Work order', 'Template', 'Description', 'Status', 'Answered', 'Outcome', ''].map((h) => (
                      <th key={h} className={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F5FA]">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className={td + ' font-mono font-bold text-[#102747] whitespace-nowrap'}>
                        <Link to={`/app/fm/work-orders/${r.workOrder.id}`} className="hover:underline">
                          {r.workOrder.number}
                        </Link>
                      </td>
                      <td className={td}>{r.template?.name ?? '—'}</td>
                      <td className={td}>{r.workOrder.description}</td>
                      <td className={td + ' capitalize whitespace-nowrap'}>{r.workOrder.status.replace(/_/g, ' ')}</td>
                      <td className={td + ' whitespace-nowrap'}>{answeredText(r)}</td>
                      <td className={td}>
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${OUTCOME_BADGE[r.outcome ?? 'open']}`}>{r.outcome ?? 'open'}</span>
                      </td>
                      <td className={td}>
                        <button type="button" className={small} onClick={() => setOpenId(r.id)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modal === 'template' && <TemplateModal onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {modal === 'inspection' && <InspectionModal templates={templates} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {open && <DetailModal inspection={open} canExecute={canExecute} canManage={canManage} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  );
};

const TemplateModal: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [name, setName] = useState('');
  const [items, setItems] = useState<Array<{ label: string; critical: boolean }>>([{ label: '', critical: false }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const filled = items.filter((i) => i.label.trim());
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createTemplate(name.trim(), filled.map((i) => ({ label: i.label.trim(), critical: i.critical })));
      onDone();
    } catch (err) {
      setError(problemText(err, 'The template could not be saved.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="New inspection template" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div>
          <label htmlFor="it-name" className={labelCls}>
            Template name
          </label>
          <input id="it-name" required maxLength={200} className={input} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <fieldset className="space-y-2">
          <legend className={labelCls}>Checklist items</legend>
          {items.map((it, i) => (
            <div key={i} className="flex items-center gap-2">
              <input aria-label={`Item ${i + 1}`} maxLength={200} className={input} value={it.label} onChange={(e) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <label className="flex items-center gap-1 text-[11px] whitespace-nowrap">
                <input type="checkbox" checked={it.critical} onChange={(e) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, critical: e.target.checked } : x)))} /> Critical
              </label>
              {items.length > 1 && (
                <button type="button" aria-label={`Remove item ${i + 1}`} className={small} onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
          <button type="button" className={small} disabled={items.length >= 100} onClick={() => setItems((xs) => [...xs, { label: '', critical: false }])}>
            + Add item
          </button>
        </fieldset>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !name.trim() || !filled.length}>
            {busy ? 'Saving…' : 'Save template'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const InspectionModal: React.FC<{ templates: InspectionTemplate[]; onClose: () => void; onDone: () => void }> = ({ templates, onClose, onDone }) => {
  const [properties, setProperties] = useState<PropertyOption[] | null>(null);
  const [propertyId, setPropertyId] = useState('');
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [priority, setPriority] = useState<'P1' | 'P2' | 'P3' | 'P4'>('P3');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    apiGet<{ data?: PropertyOption[] }>('/fm/work-orders/property-options', { purpose: 'create' })
      .then((r) => {
        const list = r.data ?? [];
        setProperties(list);
        setPropertyId(list[0]?.id ?? '');
      })
      .catch((e) => setError(problemText(e, 'Properties could not be loaded.')));
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createInspection({ propertyId, templateId, priority, ...(description.trim() ? { description: description.trim() } : {}) });
      onDone();
    } catch (err) {
      setError(problemText(err, 'The inspection could not be created.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="New inspection" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="in-prop" className={labelCls}>
              Property
            </label>
            <select id="in-prop" className={input} value={propertyId} onChange={(e) => setPropertyId(e.target.value)} disabled={!properties}>
              {(properties ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="in-tpl" className={labelCls}>
              Template
            </label>
            <select id="in-tpl" className={input} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.items.length} items)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="in-pri" className={labelCls}>
              Priority
            </label>
            <select id="in-pri" className={input} value={priority} onChange={(e) => setPriority(e.target.value as 'P1' | 'P2' | 'P3' | 'P4')}>
              {['P1', 'P2', 'P3', 'P4'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="in-desc" className={labelCls}>
            Description (optional; defaults to the template name)
          </label>
          <input id="in-desc" maxLength={4000} className={input} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <p className="text-[11px] text-[#71849A]">Creates an inspection work order. Assign and start it on the work order; the assignee records the results here.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !propertyId || !templateId}>
            {busy ? 'Creating…' : 'Create inspection'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const DetailModal: React.FC<{ inspection: Inspection; canExecute: boolean; canManage: boolean; onClose: () => void; onChanged: () => void }> = ({ inspection, canExecute, canManage, onClose, onChanged }) => {
  const [answers, setAnswers] = useState<Record<string, { outcome: ItemOutcome | ''; note: string }>>(() => Object.fromEntries(inspection.items.map((i) => [i.id, { outcome: i.outcome ?? '', note: i.note ?? '' }])));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inProgress = inspection.workOrder.status === 'in_progress';
  const changed = inspection.items.filter((i) => answers[i.id]?.outcome && (answers[i.id]!.outcome !== i.outcome || answers[i.id]!.note !== (i.note ?? '')));
  const pending = pendingFollowUps(inspection);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await recordResults(inspection.id, changed.map((i) => ({ itemId: i.id, outcome: answers[i.id]!.outcome as ItemOutcome, note: answers[i.id]!.note.trim() || null })));
      setNotice('Results saved.');
      onChanged();
    } catch (err) {
      setError(problemText(err, 'The results could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  const followUps = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await raiseFollowUps(inspection.id);
      setNotice(`${r.created.length} follow-up work order${r.created.length === 1 ? '' : 's'} raised.`);
      onChanged();
    } catch (err) {
      setError(problemText(err, 'The follow-ups could not be raised.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`${inspection.workOrder.number} · ${inspection.template?.name ?? 'Inspection'}`} onClose={onClose}>
      <p className="text-[#334B68]">
        {inspection.workOrder.description} · work order <span className="capitalize">{inspection.workOrder.status.replace(/_/g, ' ')}</span> · outcome <strong>{inspection.outcome ?? 'open'}</strong>
      </p>
      {canExecute && !inProgress && <p className="text-[11px] text-[#71849A]">Results can be recorded once the work order is in progress.</p>}
      <ul className="divide-y divide-[#F0F5FA]">
        {inspection.items.map((it) => (
          <li key={it.id} className="py-2 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#102747]">
                {it.label}
                {it.critical && <span className="ml-1 text-[10px] text-rose-700">critical</span>}
              </span>
              {canExecute && inProgress ? (
                <div className="flex gap-1">
                  {(['pass', 'fail', 'na'] as const).map((o) => (
                    <button key={o} type="button" aria-pressed={answers[it.id]?.outcome === o} onClick={() => setAnswers((a) => ({ ...a, [it.id]: { ...a[it.id]!, outcome: o } }))} className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${answers[it.id]?.outcome === o ? 'bg-[#102747] text-white border-[#102747]' : 'bg-white border-[#D5E5F2] text-[#102747]'}`}>
                      {o}
                    </button>
                  ))}
                </div>
              ) : (
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${OUTCOME_BADGE[it.outcome === 'fail' ? 'fail' : it.outcome === 'pass' ? 'pass' : 'open']}`}>{it.outcome ?? 'not answered'}</span>
              )}
            </div>
            {canExecute && inProgress ? (
              <input aria-label={`Note for ${it.label}`} maxLength={1000} placeholder="Note (optional)" className={input} value={answers[it.id]?.note ?? ''} onChange={(e) => setAnswers((a) => ({ ...a, [it.id]: { ...a[it.id]!, note: e.target.value } }))} />
            ) : (
              it.note && <p className="text-[11px] text-[#334B68]">{it.note}</p>
            )}
            {it.followUpWorkOrderId && (
              <Link to={`/app/fm/work-orders/${it.followUpWorkOrderId}`} className="text-[11px] font-bold text-[#00B5A4] hover:underline">
                Follow-up work order →
              </Link>
            )}
          </li>
        ))}
      </ul>
      <Alert text={error} />
      {notice && <p role="status" className="text-[11px] text-emerald-700">{notice}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {canManage && pending.length > 0 && (
          <button type="button" className={secondary} disabled={busy} onClick={() => void followUps()}>
            Raise {pending.length} follow-up work order{pending.length === 1 ? '' : 's'}
          </button>
        )}
        {canExecute && inProgress && (
          <button type="button" className={primary} disabled={busy || changed.length === 0} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save results'}
          </button>
        )}
      </div>
    </Modal>
  );
};
