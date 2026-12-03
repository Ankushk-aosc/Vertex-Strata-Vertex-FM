import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, FileText, Hammer, RefreshCw, XCircle } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import { fetchInvoices, type SupplierInvoice } from '../../services/api/strataFinanceMore';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import {
  DECIDE_PERMISSION,
  SUBJECT_LINK,
  SUBJECT_TEXT,
  decideApproval,
  fetchMyApprovals,
  fetchOpenWorks,
  invoiceNextStep,
  invoicesToDo,
  type Approval,
  type StrataWorkOrder,
} from '../../services/api/myWorkApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50 inline-flex items-center gap-1';
const link = 'text-[11px] font-bold text-[#00B5A4] hover:underline';
const WORK_STATUS_TEXT: Record<string, string> = { draft: 'Draft', issued: 'Issued', accepted: 'Accepted', completed: 'Completed' };
const dateText = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

type Section<T> = { rows: T[] | null; error: string | null };
const empty = <T,>(): Section<T> => ({ rows: null, error: null });

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
      {text}
    </p>
  ) : null;

const Column: React.FC<{ title: string; icon: React.ReactNode; count: number | null; children: React.ReactNode }> = ({ title, icon, count, children }) => (
  <section className="bg-[#F7FAFD] rounded-2xl border border-[#E5EEF5] p-3 space-y-2.5 min-h-[200px]" aria-label={title}>
    <h2 className="flex items-center justify-between text-xs font-bold text-[#102747] px-1">
      <span className="flex items-center gap-2">
        {icon} {title}
      </span>
      {count !== null && <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5EEF5] text-[10px]">{count}</span>}
    </h2>
    {children}
  </section>
);

/**
 * "My Work & Tasks" (no tasks API): approvals this user may decide, supplier invoices still to code, submit or approve,
 * and works orders still open. Each card links to the screen where the work is done; approvals can be decided here.
 */
export const TasksBoard: React.FC = () => {
  const { can, loaded } = useCan();
  const canInvoices = can('strata.invoice.code');
  const canWorks = can('strata.workorder.manage');
  const [tick, setTick] = useState(0);
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [approvals, setApprovals] = useState<Section<Approval>>(empty());
  const [invoices, setInvoices] = useState<Section<SupplierInvoice>>(empty());
  const [works, setWorks] = useState<Section<StrataWorkOrder>>(empty());
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setApprovals(empty());
    fetchMyApprovals()
      .then((rows) => active && setApprovals({ rows, error: null }))
      .catch((e) => active && setApprovals({ rows: null, error: apiErrorMessage(e, 'Approvals could not be loaded.') }));
    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => {
    if (!loaded) return;
    let active = true;
    const schemesP = fetchSchemes();
    schemesP.then((s) => active && setSchemes(s)).catch(() => active && setSchemes([]));
    if (canInvoices) {
      setInvoices(empty());
      schemesP
        .then((s) => Promise.all(s.map((x) => fetchInvoices(x.id))))
        .then((lists) => active && setInvoices({ rows: invoicesToDo(lists.flat()), error: null }))
        .catch((e) => active && setInvoices({ rows: null, error: apiErrorMessage(e, 'Invoices could not be loaded.') }));
    }
    if (canWorks) {
      setWorks(empty());
      fetchOpenWorks()
        .then((rows) => active && setWorks({ rows, error: null }))
        .catch((e) => active && setWorks({ rows: null, error: apiErrorMessage(e, 'Works orders could not be loaded.') }));
    }
    return () => {
      active = false;
    };
  }, [loaded, canInvoices, canWorks, tick]);

  const schemeName = (id: string) => schemes.find((s) => s.id === id)?.name ?? '';

  const decide = async (a: Approval, decision: 'approve' | 'reject') => {
    if (!window.confirm(`${decision === 'approve' ? 'Approve' : 'Reject'} "${a.title}"?`)) return;
    setBusy(a.id);
    setActionError(null);
    setNotice(null);
    try {
      await decideApproval(a.id, decision);
      setNotice(`"${a.title}" ${decision === 'approve' ? 'approved' : 'rejected'}.`);
      setTick((t) => t + 1);
    } catch (e) {
      setActionError(unkeyedWriteError(e, 'The decision could not be recorded.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102747]">My Work &amp; Tasks</h1>
          <p className="text-xs text-slate-500 mt-0.5">Approvals waiting for you, supplier invoices to progress and open works orders, from the live records.</p>
        </div>
        <button type="button" className={small} onClick={() => setTick((t) => t + 1)}>
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>
      <Alert text={actionError} />
      {notice && (
        <p role="status" className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Column title="Approvals for me" icon={<CheckCircle2 className="w-4 h-4 text-[#00B5A4]" />} count={approvals.rows?.length ?? null}>
          <Alert text={approvals.error} />
          {!approvals.rows && !approvals.error && <p role="status" className="text-[11px] text-[#71849A] px-1">Loading…</p>}
          {approvals.rows?.length === 0 && <p className="text-[11px] text-[#71849A] px-1">Nothing is waiting for your approval.</p>}
          {approvals.rows?.map((a) => {
            const mayDecide = can(DECIDE_PERMISSION[a.subjectType] ?? '__none__');
            const to = SUBJECT_LINK[a.subjectType];
            return (
              <article key={a.id} className={card}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#71849A]">{SUBJECT_TEXT[a.subjectType] ?? a.subjectType}</p>
                <p className="text-xs font-bold text-[#102747] mt-0.5">{a.title}</p>
                <p className="text-[11px] text-[#334B68] mt-1">
                  {a.amount && <MoneyText cents={a.amount.amountCents} currency={a.amount.currency} />} · expires {dateText(a.expiresAt)}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  {mayDecide && (
                    <>
                      <button type="button" className={small} disabled={busy !== null} onClick={() => decide(a, 'approve')}>
                        <CheckCircle2 className="w-3 h-3" /> Approve
                      </button>
                      <button type="button" className={small} disabled={busy !== null} onClick={() => decide(a, 'reject')}>
                        <XCircle className="w-3 h-3" /> Reject
                      </button>
                    </>
                  )}
                  {to && (
                    <Link to={to} className={link}>
                      Open
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </Column>

        <Column title="Supplier invoices" icon={<FileText className="w-4 h-4 text-[#00B5A4]" />} count={canInvoices ? (invoices.rows?.length ?? null) : null}>
          {loaded && !canInvoices ? (
            <p role="note" className="text-[11px] text-[#71849A] px-1">
              Your role does not work on supplier invoices.
            </p>
          ) : (
            <>
              <Alert text={invoices.error} />
              {!invoices.rows && !invoices.error && <p role="status" className="text-[11px] text-[#71849A] px-1">Loading…</p>}
              {invoices.rows?.length === 0 && <p className="text-[11px] text-[#71849A] px-1">No invoices need coding, submitting or approval.</p>}
              {invoices.rows?.map((i) => (
                <article key={i.id} className={card}>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#71849A]">{schemeName(i.schemeId)}</p>
                  <p className="text-xs font-bold text-[#102747] mt-0.5 font-mono">{i.invoiceNo}</p>
                  <p className="text-[11px] text-[#334B68] mt-1">
                    <MoneyText cents={i.amountCents} /> · {invoiceNextStep(i.status)}
                  </p>
                  <Link to="/app/finance/invoices" className={`${link} inline-block mt-2`}>
                    Open invoices
                  </Link>
                </article>
              ))}
            </>
          )}
        </Column>

        <Column title="Open works orders" icon={<Hammer className="w-4 h-4 text-[#00B5A4]" />} count={canWorks ? (works.rows?.length ?? null) : null}>
          {loaded && !canWorks ? (
            <p role="note" className="text-[11px] text-[#71849A] px-1">
              Your role does not manage works orders.
            </p>
          ) : (
            <>
              <Alert text={works.error} />
              {!works.rows && !works.error && <p role="status" className="text-[11px] text-[#71849A] px-1">Loading…</p>}
              {works.rows?.length === 0 && <p className="text-[11px] text-[#71849A] px-1">No open works orders.</p>}
              {works.rows?.map((w) => (
                <article key={w.id} className={card}>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#71849A]">
                    {w.number} · {WORK_STATUS_TEXT[w.status] ?? w.status}
                  </p>
                  <p className="text-xs font-bold text-[#102747] mt-0.5 line-clamp-2">{w.scope}</p>
                  <p className="text-[11px] text-[#334B68] mt-1">
                    {[schemeName(w.schemeId), w.supplierName].filter(Boolean).join(' · ')}
                    {w.approvedAmount && (
                      <>
                        {' · '}
                        <MoneyText cents={w.approvedAmount.amountCents} currency={w.approvedAmount.currency} />
                      </>
                    )}
                  </p>
                  <Link to="/app/operations/works" className={`${link} inline-block mt-2`}>
                    Open works
                  </Link>
                </article>
              ))}
            </>
          )}
        </Column>
      </div>
      {loaded && approvals.rows?.length === 0 && (!canInvoices || invoices.rows?.length === 0) && (!canWorks || works.rows?.length === 0) && (
        <p className="text-xs text-[#71849A] flex items-center gap-2">
          <ClipboardList className="w-4 h-4" /> You are all caught up.
        </p>
      )}
    </div>
  );
};

export default TasksBoard;
