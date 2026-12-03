import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { StatusBadge, type StatusFamily } from '../../components/common/StatusBadge';
import { Modal } from '../finance/StrataFinanceActions';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import { apiErrorMessage } from '../../services/api/vertexApi';
import { centsFromText } from '../../services/api/strataFinanceWrites';
import {
  WORK_ORDER_MOVE_TEXT,
  WORK_ORDER_NEXT,
  acceptQuote,
  cancelQuoteRequest,
  createQuoteRequest,
  fetchQuoteRequest,
  fetchQuoteRequests,
  fetchSuppliers,
  fetchWorkOrders,
  moveWorkOrder,
  recordQuote,
  type QuoteRequest,
  type QuoteRequestDetail,
  type Supplier,
  type WorkOrder,
  type WorkOrderStatus,
} from '../../services/api/operationsApi';
import { Alert, NoAccess, Notice, SchemePicker, SearchBox, card, input, labelCls, primary, secondary, small, statusText, td, th, useSchemes } from './opsShared';

const woFamily = (s: string): StatusFamily => (s === 'closed' ? 'done' : s === 'cancelled' ? 'error' : s === 'draft' ? 'draft' : s === 'completed' || s === 'invoiced' ? 'info' : 'active');
const reqFamily = (s: string): StatusFamily => (s === 'awarded' ? 'done' : s === 'cancelled' ? 'error' : 'active');

/**
 * Strata works (apps/api/src/strata/works): quote requests to invited suppliers, quotes, acceptance (committee
 * approval above the scheme threshold) and works orders. Every route needs strata.workorder.manage.
 */
export const WorksTab: React.FC<{ can: (p: string) => boolean; loaded: boolean }> = ({ can, loaded }) => {
  const allowed = can('strata.workorder.manage');
  const canSuppliers = can('supplier.manage');
  const { schemes, schemeId, setSchemeId, error: schemesError } = useSchemes(allowed);
  const [requests, setRequests] = useState<QuoteRequest[] | null>(null);
  const [orders, setOrders] = useState<WorkOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [openRequest, setOpenRequest] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed || !schemeId) return;
    let active = true;
    setRequests(null);
    setOrders(null);
    setError(null);
    Promise.all([fetchQuoteRequests(schemeId), fetchWorkOrders(schemeId)])
      .then(([r, o]) => {
        if (!active) return;
        setRequests(r);
        setOrders(o);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'The works could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, schemeId, tick]);

  const term = q.trim().toLowerCase();
  const shownOrders = useMemo(() => (orders ?? []).filter((o) => !term || [o.number, o.scope, o.supplierName ?? '', o.status].some((v) => v.toLowerCase().includes(term))), [orders, term]);
  const shownRequests = useMemo(() => (requests ?? []).filter((r) => !term || [r.title, r.scope, r.status].some((v) => v.toLowerCase().includes(term))), [requests, term]);

  const move = async (o: WorkOrder, to: WorkOrderStatus) => {
    if (to === 'cancelled' && !window.confirm(`Cancel works order ${o.number}?`)) return;
    setBusyId(o.id);
    setActionError(null);
    setNotice(null);
    try {
      await moveWorkOrder(o.id, to);
      setNotice(`Works order ${o.number} is now ${statusText(to).toLowerCase()}.`);
      setTick((n) => n + 1);
    } catch (e) {
      setActionError(unkeyedWriteError(e, 'The works order could not be updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const loading = !error && !schemesError && (schemes === null || (schemeId !== '' && (requests === null || orders === null)));

  return (
    <div className={card}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#102747]">Works &amp; Procurement</h2>
          <p className="text-xs text-[#71849A] mt-0.5">Quote requests to suppliers, quote acceptance (two quotes above the scheme threshold, BR-ST-17) and the works orders that follow.</p>
        </div>
        {allowed && canSuppliers && (
          <button type="button" className={primary} disabled={!schemeId} onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" /> Request quotes
          </button>
        )}
      </div>
      <div className="pt-3 space-y-3">
        {!loaded ? (
          <p role="status" className="text-xs text-[#334B68]">Loading…</p>
        ) : !allowed ? (
          <NoAccess />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <SchemePicker id="works-scheme" schemes={schemes} value={schemeId} onChange={setSchemeId} />
              <SearchBox label="Search works" value={q} onChange={setQ} placeholder="Number, title, supplier or status" />
            </div>
            <Alert text={schemesError ?? error ?? actionError} />
            <Notice text={notice} />
            {schemes?.length === 0 && <p className="text-xs text-[#334B68]">No schemes in your reach.</p>}
            {loading && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
            {requests && orders && (
              <>
                <section aria-labelledby="wo-heading" className="space-y-2">
                  <h3 id="wo-heading" className="text-sm font-bold text-[#102747]">
                    Works orders
                  </h3>
                  {orders.length === 0 ? (
                    <p className="text-xs text-[#334B68]">No works orders for this scheme yet. Accepting a quote creates one.</p>
                  ) : shownOrders.length === 0 ? (
                    <p className="text-xs text-[#334B68]">No works orders match.</p>
                  ) : (
                    <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                            {['Number', 'Scope', 'Supplier', 'Approved amount', 'Status', 'Created', ''].map((h) => (
                              <th key={h} className={th}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0F5FA]">
                          {shownOrders.map((o) => (
                            <tr key={o.id}>
                              <td className={td + ' font-mono font-bold text-[#102747] whitespace-nowrap'}>{o.number}</td>
                              <td className={td + ' max-w-xs'}>{o.scope}</td>
                              <td className={td}>{o.supplierName ?? '—'}</td>
                              <td className={td + ' whitespace-nowrap'}>{o.approvedAmount ? <MoneyText cents={o.approvedAmount.amountCents} currency={o.approvedAmount.currency} /> : '—'}</td>
                              <td className={td}>
                                <StatusBadge status={statusText(o.status)} family={woFamily(o.status)} />
                              </td>
                              <td className={td + ' whitespace-nowrap'}>{o.createdAt.slice(0, 10)}</td>
                              <td className={td}>
                                <div className="flex flex-wrap gap-1">
                                  {WORK_ORDER_NEXT[o.status]?.map((to) => (
                                    <button key={to} type="button" className={small} disabled={busyId === o.id} onClick={() => void move(o, to)}>
                                      {WORK_ORDER_MOVE_TEXT[to as Exclude<WorkOrderStatus, 'draft'>]}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
                <section aria-labelledby="qr-heading" className="space-y-2">
                  <h3 id="qr-heading" className="text-sm font-bold text-[#102747]">
                    Quote requests
                  </h3>
                  {requests.length === 0 ? (
                    <p className="text-xs text-[#334B68]">No quote requests for this scheme yet.</p>
                  ) : shownRequests.length === 0 ? (
                    <p className="text-xs text-[#334B68]">No quote requests match.</p>
                  ) : (
                    <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                            {['Title', 'Estimate', 'Due', 'Quotes', 'Status', 'Created', ''].map((h) => (
                              <th key={h} className={th}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0F5FA]">
                          {shownRequests.map((r) => (
                            <tr key={r.id}>
                              <td className={td + ' font-bold text-[#102747]'}>{r.title}</td>
                              <td className={td + ' whitespace-nowrap'}>{r.estimate ? <MoneyText cents={r.estimate.amountCents} currency={r.estimate.currency} /> : '—'}</td>
                              <td className={td + ' whitespace-nowrap'}>{r.dueDate ?? '—'}</td>
                              <td className={td + ' whitespace-nowrap'}>
                                {r.quotesReceived ?? 0} of {r.suppliersInvited ?? 0} received
                              </td>
                              <td className={td}>
                                <StatusBadge status={statusText(r.status)} family={reqFamily(r.status)} />
                              </td>
                              <td className={td + ' whitespace-nowrap'}>{r.createdAt.slice(0, 10)}</td>
                              <td className={td}>
                                <button type="button" className={small} onClick={() => setOpenRequest(r.id)}>
                                  Open
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
      {creating && schemeId && (
        <CreateRequestModal
          schemeId={schemeId}
          onClose={() => setCreating(false)}
          onDone={(title) => {
            setCreating(false);
            setNotice(`Quote request "${title}" sent to the invited suppliers.`);
            setTick((n) => n + 1);
          }}
        />
      )}
      {openRequest && (
        <RequestModal
          id={openRequest}
          onClose={() => setOpenRequest(null)}
          onChanged={(msg) => {
            setNotice(msg);
            setTick((n) => n + 1);
          }}
        />
      )}
    </div>
  );
};

const CreateRequestModal: React.FC<{ schemeId: string; onClose: () => void; onDone: (title: string) => void }> = ({ schemeId, onClose, onDone }) => {
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [f, setF] = useState({ title: '', scope: '', estimate: '', dueDate: '' });
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchSuppliers()
      .then((s) => setSuppliers(s.filter((x) => x.status === 'active')))
      .catch((e) => setError(apiErrorMessage(e, 'The suppliers could not be loaded.')));
  }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const estimateCents = f.estimate.trim() ? centsFromText(f.estimate) : undefined;
  const valid = f.title.trim() && f.scope.trim() && estimateCents !== null && picked.length >= 1 && picked.length <= 10;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await createQuoteRequest(schemeId, {
        title: f.title.trim(),
        scope: f.scope.trim(),
        ...(estimateCents ? { estimateCents } : {}),
        ...(f.dueDate ? { dueDate: f.dueDate } : {}),
        supplierIds: picked,
      });
      onDone(f.title.trim());
    } catch (err) {
      setError(unkeyedWriteError(err, 'The quote request could not be created.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="Request quotes" onClose={onClose} wide>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div>
          <label htmlFor="qr-title" className={labelCls}>
            Title
          </label>
          <input id="qr-title" required maxLength={200} className={input} value={f.title} onChange={set('title')} />
        </div>
        <div>
          <label htmlFor="qr-scope" className={labelCls}>
            Scope of work
          </label>
          <textarea id="qr-scope" required maxLength={4000} rows={3} className={input} value={f.scope} onChange={set('scope')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="qr-estimate" className={labelCls}>
              Estimate ($, optional)
            </label>
            <input id="qr-estimate" inputMode="decimal" className={input} value={f.estimate} onChange={set('estimate')} />
          </div>
          <div>
            <label htmlFor="qr-due" className={labelCls}>
              Quotes due (optional)
            </label>
            <input id="qr-due" type="date" className={input} value={f.dueDate} onChange={set('dueDate')} />
          </div>
        </div>
        <fieldset>
          <legend className={labelCls}>Suppliers to invite (1 to 10)</legend>
          {!suppliers && !error && <p className="text-xs text-[#334B68]">Loading suppliers…</p>}
          {suppliers && suppliers.length === 0 && <p className="text-xs text-[#334B68]">No active suppliers. Add one on the Suppliers page first.</p>}
          {suppliers && suppliers.length > 0 && (
            <div className="max-h-48 overflow-y-auto border border-[#E5EEF5] rounded-lg divide-y divide-[#F0F5FA]">
              {suppliers.map((s) => (
                <label key={s.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-[#102747]">
                  <input type="checkbox" checked={picked.includes(s.id)} onChange={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))} />
                  <span className="font-semibold">{s.name}</span>
                  <span className={s.complianceStatus === 'non_compliant' ? 'text-red-700' : 'text-[#71849A]'}>{s.complianceStatus ? statusText(s.complianceStatus) : ''}</span>
                </label>
              ))}
            </div>
          )}
          <p className="text-[11px] text-[#71849A] mt-1">Non-compliant suppliers are refused by the API (BR-SUP-01).</p>
        </fieldset>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const RequestModal: React.FC<{ id: string; onClose: () => void; onChanged: (msg: string) => void }> = ({ id, onClose, onChanged }) => {
  const [detail, setDetail] = useState<QuoteRequestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState({ supplierId: '', amount: '', gst: '', validUntil: '' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchQuoteRequest(id)
      .then((d) => active && setDetail(d))
      .catch((e) => active && setError(apiErrorMessage(e, 'The quote request could not be loaded.')));
    return () => {
      active = false;
    };
  }, [id, tick]);

  const run = async (fn: () => Promise<string>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      onChanged(msg);
      setTick((n) => n + 1);
    } catch (e) {
      setError(unkeyedWriteError(e, fallback));
    } finally {
      setBusy(false);
    }
  };

  const open = detail?.status === 'open';
  const enterable = detail?.quotes.filter((q) => q.status === 'invited' || q.status === 'received') ?? [];
  const amountCents = centsFromText(entry.amount);
  const gstCents = entry.gst.trim() ? (entry.gst.trim() === '0' ? 0 : centsFromText(entry.gst)) : undefined;
  const entryValid = entry.supplierId && amountCents !== null && gstCents !== null && (gstCents ?? 0) <= (amountCents ?? 0);

  return (
    <Modal title={detail ? detail.title : 'Quote request'} onClose={onClose} wide>
      {!detail && !error && <p role="status">Loading…</p>}
      <Alert text={error} />
      {detail && (
        <div className="space-y-3">
          <p className="text-xs text-[#334B68] whitespace-pre-wrap">{detail.scope}</p>
          <p className="text-[11px] text-[#71849A]">
            {detail.rules.quotesReceived} received, {detail.rules.quotesRequired} required to accept. Above <MoneyText cents={detail.rules.committeeThreshold.amountCents} currency={detail.rules.committeeThreshold.currency} /> acceptance goes to the committee for approval.
          </p>
          <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  {['Supplier', 'Amount', 'GST', 'Total', 'Valid until', 'Status', ''].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {detail.quotes.map((q) => (
                  <tr key={q.id}>
                    <td className={td + ' font-bold text-[#102747]'}>{q.supplierName ?? q.supplierId}</td>
                    <td className={td}>{q.amount ? <MoneyText cents={q.amount.amountCents} currency={q.amount.currency} /> : '—'}</td>
                    <td className={td}>{q.gst ? <MoneyText cents={q.gst.amountCents} currency={q.gst.currency} /> : '—'}</td>
                    <td className={td}>{q.total ? <MoneyText cents={q.total.amountCents} currency={q.total.currency} /> : '—'}</td>
                    <td className={td}>{q.validUntil ?? '—'}</td>
                    <td className={td}>{statusText(q.status)}</td>
                    <td className={td}>
                      {open && q.status === 'received' && (
                        <button
                          type="button"
                          className={small}
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const r = await acceptQuote(q.id);
                              return r.status === 'awarded' ? `Quote accepted: works order ${r.workOrder?.number ?? ''} created as a draft.` : 'Quote sent to the committee for approval.';
                            }, 'The quote could not be accepted.')
                          }
                        >
                          Accept
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {open && enterable.length > 0 && (
            <form
              className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end border-t border-[#F0F5FA] pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!entryValid) return;
                void run(async () => {
                  await recordQuote(id, { supplierId: entry.supplierId, amountCents: amountCents!, ...(gstCents !== undefined ? { gstCents: gstCents! } : {}), ...(entry.validUntil ? { validUntil: entry.validUntil } : {}) });
                  setEntry({ supplierId: '', amount: '', gst: '', validUntil: '' });
                  return 'Quote recorded.';
                }, 'The quote could not be recorded.');
              }}
            >
              <div className="col-span-2 sm:col-span-1">
                <label htmlFor="q-sup" className={labelCls}>
                  Supplier
                </label>
                <select id="q-sup" className={input} value={entry.supplierId} onChange={(e) => setEntry((x) => ({ ...x, supplierId: e.target.value }))}>
                  <option value="">Choose…</option>
                  {enterable.map((q) => (
                    <option key={q.supplierId} value={q.supplierId}>
                      {q.supplierName ?? q.supplierId}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="q-amt" className={labelCls}>
                  Amount ex GST ($)
                </label>
                <input id="q-amt" inputMode="decimal" className={input} value={entry.amount} onChange={(e) => setEntry((x) => ({ ...x, amount: e.target.value }))} />
              </div>
              <div>
                <label htmlFor="q-gst" className={labelCls}>
                  GST ($)
                </label>
                <input id="q-gst" inputMode="decimal" className={input} value={entry.gst} onChange={(e) => setEntry((x) => ({ ...x, gst: e.target.value }))} />
              </div>
              <div>
                <label htmlFor="q-valid" className={labelCls}>
                  Valid until
                </label>
                <input id="q-valid" type="date" className={input} value={entry.validUntil} onChange={(e) => setEntry((x) => ({ ...x, validUntil: e.target.value }))} />
              </div>
              <button type="submit" className={primary} disabled={busy || !entryValid}>
                Record quote
              </button>
            </form>
          )}
          <div className="flex justify-between gap-2 pt-1">
            {open ? (
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => {
                  if (!window.confirm('Cancel this quote request?')) return;
                  void run(async () => {
                    await cancelQuoteRequest(id);
                    return 'Quote request cancelled.';
                  }, 'The quote request could not be cancelled.');
                }}
              >
                Cancel request
              </button>
            ) : (
              <span />
            )}
            <button type="button" className={secondary} onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
