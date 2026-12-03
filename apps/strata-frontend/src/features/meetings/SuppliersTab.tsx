import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { StatusBadge, type StatusFamily } from '../../components/common/StatusBadge';
import { Modal } from '../finance/StrataFinanceActions';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import { apiErrorMessage } from '../../services/api/vertexApi';
import { createSupplier, fetchSuppliers, setSupplierStatus, tradesFromText, tradeText, type Supplier } from '../../services/api/operationsApi';
import { Alert, NoAccess, Notice, SearchBox, card, input, labelCls, primary, secondary, small, statusText, td, th } from './opsShared';

const complianceFamily = (s: string | null): StatusFamily => (s === 'compliant' ? 'done' : s === 'non_compliant' ? 'error' : s === 'expiring' ? 'warning' : 'draft');

/** Suppliers (GET/POST/PATCH /suppliers). Every route needs supplier.manage. */
export const SuppliersTab: React.FC<{ can: (p: string) => boolean; loaded: boolean }> = ({ can, loaded }) => {
  const allowed = can('supplier.manage');
  const [list, setList] = useState<Supplier[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive' | 'attention'>('all');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setList(null);
    setError(null);
    fetchSuppliers()
      .then((s) => active && setList(s))
      .catch((e) => active && setError(apiErrorMessage(e, 'The suppliers could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, tick]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (list ?? []).filter((s) => {
      if (filter === 'active' && s.status !== 'active') return false;
      if (filter === 'inactive' && s.status === 'active') return false;
      if (filter === 'attention' && s.complianceStatus === 'compliant') return false;
      if (!term) return true;
      return [s.name, s.taxId ?? '', s.email ?? '', ...(s.trades ?? [])].some((v) => v.toLowerCase().includes(term));
    });
  }, [list, q, filter]);

  const toggle = async (s: Supplier) => {
    setBusyId(s.id);
    setActionError(null);
    setNotice(null);
    try {
      const to = s.status === 'active' ? 'inactive' : 'active';
      await setSupplierStatus(s.id, to);
      setNotice(`${s.name} is now ${to}.`);
      setTick((n) => n + 1);
    } catch (e) {
      setActionError(unkeyedWriteError(e, 'The supplier could not be updated.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={card}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#102747]">Suppliers</h2>
          <p className="text-xs text-[#71849A] mt-0.5">Contractors you can invite to quote. Only active suppliers that are not non-compliant can be invited or awarded work (BR-SUP-01).</p>
        </div>
        {allowed && (
          <button type="button" className={primary} onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" /> Add supplier
          </button>
        )}
      </div>
      <div className="pt-3 space-y-3">
        {loaded && !allowed ? (
          <NoAccess />
        ) : !loaded ? (
          <p role="status" className="text-xs text-[#334B68]">Loading…</p>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['active', 'Active'],
                    ['inactive', 'Inactive'],
                    ['attention', 'Compliance needs attention'],
                  ] as const
                ).map(([id, text]) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`px-3 py-1 rounded-lg text-xs font-semibold ${filter === id ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40' : 'text-[#71849A] hover:bg-[#F4F8FC]'}`}>
                    {text}
                  </button>
                ))}
              </div>
              <SearchBox label="Search suppliers" value={q} onChange={setQ} placeholder="Name, ABN, email or trade" />
            </div>
            <Alert text={error ?? actionError} />
            <Notice text={notice} />
            {!list && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
            {list && list.length === 0 && <p className="text-xs text-[#334B68]">No suppliers yet.</p>}
            {list && list.length > 0 && shown.length === 0 && <p className="text-xs text-[#334B68]">No suppliers match.</p>}
            {shown.length > 0 && (
              <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                      {['Name', 'Trades', 'ABN', 'Contact', 'Compliance', 'Status', ''].map((h) => (
                        <th key={h} className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F5FA]">
                    {shown.map((s) => (
                      <tr key={s.id}>
                        <td className={td + ' font-bold text-[#102747]'}>{s.name}</td>
                        <td className={td}>{s.trades?.length ? s.trades.map(tradeText).join(', ') : '—'}</td>
                        <td className={td + ' font-mono'}>{s.taxId ?? '—'}</td>
                        <td className={td}>{[s.email, s.phone].filter(Boolean).join(' · ') || '—'}</td>
                        <td className={td}>
                          <StatusBadge status={s.complianceStatus ? statusText(s.complianceStatus) : 'Unknown'} family={complianceFamily(s.complianceStatus)} />
                        </td>
                        <td className={td}>
                          <StatusBadge status={statusText(s.status)} family={s.status === 'active' ? 'active' : 'draft'} />
                        </td>
                        <td className={td}>
                          <button type="button" className={small} disabled={busyId === s.id} onClick={() => void toggle(s)}>
                            {s.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      {creating && (
        <CreateSupplierModal
          onClose={() => setCreating(false)}
          onDone={(name) => {
            setCreating(false);
            setNotice(`${name} added.`);
            setTick((n) => n + 1);
          }}
        />
      )}
    </div>
  );
};

const CreateSupplierModal: React.FC<{ onClose: () => void; onDone: (name: string) => void }> = ({ onClose, onDone }) => {
  const [f, setF] = useState({ name: '', taxId: '', trades: '', email: '', phone: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const abn = f.taxId.replace(/\s/g, '');
  const valid = f.name.trim().length > 0 && (abn === '' || /^\d{11}$/.test(abn));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    const trades = tradesFromText(f.trades);
    try {
      await createSupplier({
        name: f.name.trim(),
        ...(abn ? { taxId: abn } : {}),
        ...(trades.length ? { trades } : {}),
        ...(f.email.trim() ? { email: f.email.trim() } : {}),
        ...(f.phone.trim() ? { phone: f.phone.trim() } : {}),
      });
      onDone(f.name.trim());
    } catch (err) {
      setError(unkeyedWriteError(err, 'The supplier could not be added.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="Add a supplier" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div>
          <label htmlFor="sup-name" className={labelCls}>
            Name
          </label>
          <input id="sup-name" required maxLength={200} className={input} value={f.name} onChange={set('name')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="sup-abn" className={labelCls}>
              ABN (11 digits, optional)
            </label>
            <input id="sup-abn" inputMode="numeric" className={input} value={f.taxId} onChange={set('taxId')} />
          </div>
          <div>
            <label htmlFor="sup-trades" className={labelCls}>
              Trades (comma separated)
            </label>
            <input id="sup-trades" placeholder="plumbing, electrical" className={input} value={f.trades} onChange={set('trades')} />
          </div>
          <div>
            <label htmlFor="sup-email" className={labelCls}>
              Email (optional)
            </label>
            <input id="sup-email" type="email" maxLength={254} className={input} value={f.email} onChange={set('email')} />
          </div>
          <div>
            <label htmlFor="sup-phone" className={labelCls}>
              Phone (optional)
            </label>
            <input id="sup-phone" maxLength={30} className={input} value={f.phone} onChange={set('phone')} />
          </div>
        </div>
        <p className="text-[11px] text-[#71849A]">A new supplier starts as non-compliant until its compliance records (insurance, licences) are recorded and verified; a non-compliant supplier cannot be invited to quote.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Adding…' : 'Add supplier'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
