import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, X, ChevronDown, ChevronRight } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { StatusBadge, type StatusFamily } from '../../components/common/StatusBadge';
import { ApiProblemError, apiErrorMessage, apiWriteErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import { useCan } from '../../services/api/myPermissions';
import { centsFromText, fetchGlAccounts, type GlAccount, RECEIVABLE_CODES } from '../../services/api/strataFinanceWrites';
import { Modal, todayText, useAttemptKey } from './StrataFinanceActions';
import {
  approveBudget,
  type ArrearsCase,
  type ArrearsPolicy,
  type Budget,
  type BudgetLineInput,
  CASE_STATUS_TEXT,
  codeInvoice,
  createBudget,
  createInvoice,
  createPaymentPlan,
  evaluateArrears,
  fetchArrearsCases,
  fetchArrearsPolicy,
  fetchBudgets,
  fetchFunds,
  fetchInvoices,
  fetchLevyPreview,
  fetchSupplierNames,
  FUND_TEXT,
  type Fund,
  type FundRef,
  fundTotals,
  holdCase,
  INVOICE_STATUS_TEXT,
  type LevyPreview,
  proposeBudget,
  referCase,
  releaseCase,
  splitInstalments,
  submitInvoice,
  type SubmitResult,
  type SupplierInvoice,
} from '../../services/api/strataFinanceMore';

export type MoreFinanceTab = 'budgets' | 'arrears' | 'invoices';

/** `permission` is what the API checks to read the tab (and for its main action); docs/04-shared-platform/RBAC.md. */
const HEAD: Record<MoreFinanceTab, { title: string; description: string; action: string; permission: string }> = {
  budgets: {
    title: 'Budgets & Funds',
    description: 'Annual budgets per fund: draft, propose and approve. Approving a budget replaces the scheme’s levy schedule.',
    action: 'New Draft Budget',
    permission: 'strata.budget.edit',
  },
  arrears: {
    title: 'Arrears & Recovery',
    description: 'Lots in arrears by escalation level under the scheme’s arrears policy: holds, payment plans and referral to collections.',
    action: 'Evaluate Arrears Now',
    permission: 'strata.arrears.manage',
  },
  invoices: {
    title: 'Supplier Invoices & Accounts Payable',
    description: 'Supplier invoices received for the scheme: code each to a fund and account, then submit it for approval.',
    action: 'Record Invoice',
    permission: 'strata.invoice.code',
  },
};

const BUDGET_FAMILY: Record<string, StatusFamily> = { approved: 'done', proposed: 'active', draft: 'draft', superseded: 'info' };
const CASE_FAMILY: Record<string, StatusFamily> = { open: 'warning', on_hold: 'info', referred: 'error', resolved: 'done' };
const INVOICE_FAMILY: Record<string, StatusFamily> = { received: 'draft', coded: 'info', pending_approval: 'warning', approved: 'active', paid: 'done', rejected: 'error', void: 'info' };

const th = 'py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2.5 px-3 text-xs text-[#102747]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const label = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';

/**
 * Error text for a write with no Idempotency-Key: unlike apiWriteErrorMessage, it does not promise that a retry is
 * safe when the answer was lost; it asks the person to reload and check first.
 */
export function unkeyedWriteError(e: unknown, fallback: string): string {
  if (e instanceof ApiProblemError && e.status < 500) return apiWriteErrorMessage(e, fallback);
  return 'No answer from the Vertex API. Reload this page and check whether the change was made before trying again.';
}

export const StrataFinanceMore: React.FC<{ tab: MoreFinanceTab }> = ({ tab }) => {
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [schemeId, setSchemeId] = useState('');
  const [schemesError, setSchemesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modal, setModal] = useState<'action' | null>(null);
  const { can, loaded: permsLoaded } = useCan();

  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [openBudget, setOpenBudget] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, LevyPreview | string>>({});
  const [glAccounts, setGlAccounts] = useState<GlAccount[]>([]);
  const [cases, setCases] = useState<ArrearsCase[]>([]);
  const [policy, setPolicy] = useState<ArrearsPolicy | null>(null);
  const [planFor, setPlanFor] = useState<ArrearsCase | null>(null);
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [funds, setFunds] = useState<FundRef[]>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; status: string }> | null>(null);
  const [coding, setCoding] = useState<SupplierInvoice | null>(null);
  const [submitted, setSubmitted] = useState<Record<string, SubmitResult>>({});
  const refer = useAttemptKey();

  useEffect(() => {
    let active = true;
    fetchSchemes()
      .then((list) => {
        if (!active) return;
        setSchemes(list);
        setSchemeId((cur) => (list.some((s) => s.id === cur) ? cur : list[0]?.id ?? ''));
        if (list.length === 0) setLoading(false);
      })
      .catch((e) => {
        if (!active) return;
        setSchemesError(apiErrorMessage(e, 'Schemes could not be loaded.'));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!schemeId) return;
    setLoading(true);
    setError(null);
    try {
      if (tab === 'budgets') {
        const [b, gl] = await Promise.all([fetchBudgets(schemeId), fetchGlAccounts(schemeId).catch(() => [] as GlAccount[])]);
        setBudgets(b.sort((x, y) => y.fiscalYear - x.fiscalYear || y.version - x.version));
        setGlAccounts(gl);
      } else if (tab === 'arrears') {
        const [c, p] = await Promise.all([fetchArrearsCases(schemeId), fetchArrearsPolicy(schemeId).catch(() => null)]);
        setCases(c);
        setPolicy(p);
      } else {
        const [inv, gl, f] = await Promise.all([
          fetchInvoices(schemeId),
          fetchGlAccounts(schemeId).catch(() => [] as GlAccount[]),
          fetchFunds(schemeId).catch(() => [] as FundRef[]),
        ]);
        setInvoices(inv);
        setGlAccounts(gl);
        setFunds(f);
      }
    } catch (e) {
      setError(apiErrorMessage(e, 'The records could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [schemeId, tab]);

  useEffect(() => {
    setNotice(null);
    setActionError(null);
    void load();
  }, [load]);

  useEffect(() => {
    if (tab !== 'invoices' || suppliers !== null || !permsLoaded) return;
    if (!can('supplier.manage')) {
      setSuppliers([]);
      return;
    }
    fetchSupplierNames()
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, [tab, suppliers, permsLoaded, can]);

  /** Runs one write: locks the buttons, shows the outcome, reloads the list. */
  const run = async (id: string, fn: () => Promise<string>, fallback: string, keyed = false) => {
    setBusy(id);
    setActionError(null);
    setNotice(null);
    try {
      setNotice(await fn());
      await load();
    } catch (e) {
      setActionError(keyed ? apiWriteErrorMessage(e, fallback) : unkeyedWriteError(e, fallback));
    } finally {
      setBusy(null);
    }
  };

  const toggleBudget = async (b: Budget) => {
    if (openBudget === b.id) {
      setOpenBudget(null);
      return;
    }
    setOpenBudget(b.id);
    if (previews[b.id] || !b.lines.length) return;
    try {
      const p = await fetchLevyPreview(b.id);
      setPreviews((prev) => ({ ...prev, [b.id]: p }));
    } catch (e) {
      setPreviews((prev) => ({ ...prev, [b.id]: apiErrorMessage(e, 'The levy preview could not be loaded.') }));
    }
  };

  const glName = (code: string) => glAccounts.find((a) => a.code === code)?.name ?? '—';
  const glById = (id: string | null) => (id ? glAccounts.find((a) => a.id === id) : undefined);
  const supplierName = (id: string) => suppliers?.find((s) => s.id === id)?.name ?? (can('supplier.manage') ? 'Supplier not found' : 'Supplier (name needs supplier access)');

  const q = searchQuery.trim().toLowerCase();
  const shownBudgets = useMemo(() => budgets.filter((b) => !q || [String(b.fiscalYear), b.status].some((v) => v.toLowerCase().includes(q))), [budgets, q]);
  const shownCases = useMemo(() => cases.filter((c) => !q || [c.lotNumber, c.unitLabel ?? '', c.status, `l${c.level}`].some((v) => v.toLowerCase().includes(q))), [cases, q]);
  const shownInvoices = useMemo(
    () => invoices.filter((i) => !q || [i.invoiceNo, i.status, suppliers?.find((s) => s.id === i.supplierId)?.name ?? ''].some((v) => v.toLowerCase().includes(q))),
    [invoices, q, suppliers],
  );
  const count = tab === 'budgets' ? shownBudgets.length : tab === 'arrears' ? shownCases.length : shownInvoices.length;

  const head = HEAD[tab];
  const canAct = can(head.permission);
  const scheme = schemes.find((s) => s.id === schemeId);

  const mainAction = () => {
    if (tab === 'arrears') {
      if (!window.confirm('Evaluate every lot of this scheme against the arrears policy now? Cases escalate or resolve, and any fee set in the policy is charged to the lot.')) return;
      void run(
        'evaluate',
        async () => {
          const r = await evaluateArrears(schemeId);
          return `Evaluated: ${r.escalated} case${r.escalated === 1 ? '' : 's'} escalated, ${r.resolved} resolved.`;
        },
        'Arrears could not be evaluated.',
      );
    } else setModal('action');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#F0F5FA]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102747] font-sans">{head.title}</h2>
            <p className="text-xs text-[#71849A] font-medium mt-0.5 font-sans">{head.description}</p>
          </div>
          {canAct ? (
            <button
              type="button"
              disabled={!schemeId || busy !== null || (tab === 'invoices' && !can('supplier.manage'))}
              title={tab === 'invoices' && !can('supplier.manage') ? 'Recording an invoice needs the supplier list (supplier access)' : undefined}
              onClick={mainAction}
              className="bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow-xs flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              <span>{busy === 'evaluate' ? 'Evaluating…' : head.action}</span>
            </button>
          ) : (
            permsLoaded && (
              <p role="note" className="text-[11px] text-[#71849A] font-medium sm:text-right sm:max-w-[16rem]">
                View only: your role cannot make changes here.
              </p>
            )
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="more-scheme" className="font-bold text-[#334B68]">
              Scheme
            </label>
            <select
              id="more-scheme"
              value={schemeId}
              onChange={(e) => setSchemeId(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs font-semibold text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]"
            >
              {schemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.registrationNo})
                </option>
              ))}
            </select>
          </div>
          <div className="relative w-full md:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search the loaded records…"
              aria-label="Search the loaded records"
              className="w-full bg-[#F4F8FC] border border-[#D5E5F2] focus:bg-white focus:border-[#00B5A4] focus:ring-1 focus:ring-[#00B5A4] rounded-lg pl-9 pr-8 py-1.5 text-xs text-[#102747] placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} title="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#71849A] pt-1 pb-3 border-t border-[#F0F5FA]">
          <span className="font-medium">
            Showing <strong className="text-[#102747]">{count}</strong> records{scheme ? ` for ${scheme.name}` : ''}
          </span>
        </div>

        {(schemesError || error || actionError) && (
          <p role="alert" className="p-3 mb-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
            {schemesError || error || actionError}
          </p>
        )}
        {notice && (
          <p role="status" className="p-3 mb-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
            {notice}
          </p>
        )}
        {loading && (
          <p role="status" className="text-xs text-[#334B68] font-medium pb-3">
            Loading…
          </p>
        )}
        {!loading && !schemesError && schemes.length === 0 && (
          <p role="status" className="text-xs text-[#334B68] font-medium pb-3">
            No schemes are in your reach.
          </p>
        )}

        <div className="overflow-x-auto border-t-2 border-[#CBD5E1]">
          {tab === 'budgets' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th} />
                  <th className={th}>Fiscal Year</th>
                  <th className={th}>Version</th>
                  <th className={th}>Admin Fund</th>
                  <th className={th}>Capital Works Fund</th>
                  <th className={th}>Lines</th>
                  <th className={th}>Approved</th>
                  <th className={th}>Status</th>
                  <th className={th}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownBudgets.map((b) => {
                  const totals = fundTotals(b.lines);
                  const p = previews[b.id];
                  return (
                    <React.Fragment key={b.id}>
                      <tr className="hover:bg-[#F4F8FC] cursor-pointer" onClick={() => void toggleBudget(b)}>
                        <td className={td}>{openBudget === b.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</td>
                        <td className={`${td} font-bold`}>FY {b.fiscalYear}</td>
                        <td className={td}>v{b.version}</td>
                        <td className={td}>
                          <MoneyText cents={totals.admin ?? 0} />
                        </td>
                        <td className={td}>
                          <MoneyText cents={totals.capital_works ?? 0} />
                        </td>
                        <td className={td}>{b.lines.length}</td>
                        <td className={td}>{b.approvedAt ? b.approvedAt.slice(0, 10) : '—'}</td>
                        <td className={td}>
                          <StatusBadge status={b.status} family={BUDGET_FAMILY[b.status] ?? 'info'} />
                        </td>
                        <td className={td} onClick={(e) => e.stopPropagation()}>
                          {b.status === 'draft' && can('strata.budget.edit') && (
                            <button
                              type="button"
                              disabled={busy !== null || b.lines.length === 0}
                              title={b.lines.length === 0 ? 'Add budget lines before proposing' : undefined}
                              className={small}
                              onClick={() => void run(b.id, async () => (await proposeBudget(b.id), `FY ${b.fiscalYear} budget proposed.`), 'The budget could not be proposed.')}
                            >
                              Propose
                            </button>
                          )}
                          {b.status === 'proposed' && can('strata.budget.approve') && (
                            <button
                              type="button"
                              disabled={busy !== null}
                              className={small}
                              onClick={() => {
                                if (!window.confirm(`Approve the FY ${b.fiscalYear} budget? It replaces the scheme’s approved budget and its levy schedule.`)) return;
                                void run(b.id, async () => (await approveBudget(b.id), `FY ${b.fiscalYear} budget approved; the levy schedule was created.`), 'The budget could not be approved.');
                              }}
                            >
                              Approve
                            </button>
                          )}
                        </td>
                      </tr>
                      {openBudget === b.id && (
                        <tr>
                          <td colSpan={9} className="bg-[#F9FBFE] px-6 py-3 space-y-3">
                            {b.lines.length === 0 ? (
                              <p className="text-xs text-[#334B68]">This budget has no lines.</p>
                            ) : (
                              <table className="w-full">
                                <thead>
                                  <tr>
                                    <th className={th}>Account</th>
                                    <th className={th}>Name</th>
                                    <th className={th}>Fund</th>
                                    <th className={th}>Budget</th>
                                    <th className={th}>Note</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#F0F5FA]">
                                  {b.lines.map((l) => (
                                    <tr key={l.id}>
                                      <td className={`${td} font-mono`}>{l.accountCode}</td>
                                      <td className={td}>{glName(l.accountCode)}</td>
                                      <td className={td}>{FUND_TEXT[l.fund] ?? l.fund}</td>
                                      <td className={td}>
                                        <MoneyText cents={l.amount.amountCents} currency={l.amount.currency} />
                                      </td>
                                      <td className={td}>{l.note ?? '—'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                            {b.lines.length > 0 && !p && <p className="text-xs text-[#334B68]">Loading levy preview…</p>}
                            {typeof p === 'string' && <p className="text-xs text-red-700">{p}</p>}
                            {p && typeof p !== 'string' && (
                              <p className="text-xs text-[#334B68]">
                                Levy preview ({p.frequency}, first due {p.firstDueDate}):{' '}
                                {p.funds.map((f) => (
                                  <span key={f.fund} className="mr-3 font-bold">
                                    {FUND_TEXT[f.fund] ?? f.fund} <MoneyText cents={f.total.amountCents} currency={f.total.currency} /> over {f.items.length} instalments
                                  </span>
                                ))}
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === 'arrears' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th}>Lot</th>
                  <th className={th}>Level</th>
                  <th className={th}>Balance in Arrears</th>
                  <th className={th}>Status</th>
                  <th className={th}>Last Change</th>
                  <th className={th}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownCases.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F4F8FC]">
                    <td className={`${td} font-bold`}>
                      Lot {c.lotNumber}
                      {c.unitLabel ? <span className="font-normal text-[#71849A]"> · {c.unitLabel}</span> : null}
                    </td>
                    <td className={td}>L{c.level}</td>
                    <td className={td}>
                      <MoneyText cents={c.balanceCents} />
                    </td>
                    <td className={td}>
                      <StatusBadge status={CASE_STATUS_TEXT[c.status] ?? c.status} family={CASE_FAMILY[c.status] ?? 'info'} />
                      {c.holdReason && <span className="block text-[10.5px] text-[#71849A] mt-0.5">{c.holdReason}</span>}
                    </td>
                    <td className={td}>{c.updatedAt.slice(0, 10)}</td>
                    <td className={`${td} whitespace-nowrap space-x-1`}>
                      {can('strata.arrears.manage') && c.status === 'open' && (
                        <>
                          <button
                            type="button"
                            disabled={busy !== null}
                            className={small}
                            onClick={() => {
                              const reason = window.prompt('Reason for the hold (optional):') ?? undefined;
                              void run(c.id, async () => (await holdCase(c.id, reason || undefined), `Lot ${c.lotNumber} put on hold.`), 'The case could not be put on hold.');
                            }}
                          >
                            Hold
                          </button>
                          <button type="button" disabled={busy !== null} className={small} onClick={() => setPlanFor(c)}>
                            Payment Plan
                          </button>
                        </>
                      )}
                      {can('strata.arrears.manage') && c.status === 'on_hold' && (
                        <button type="button" disabled={busy !== null} className={small} onClick={() => void run(c.id, async () => (await releaseCase(c.id), `Lot ${c.lotNumber} released from hold.`), 'The hold could not be released.')}>
                          Release
                        </button>
                      )}
                      {can('strata.arrears.refer') && c.status === 'open' && c.level >= 3 && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          className={small}
                          onClick={() => {
                            if (!window.confirm(`Refer Lot ${c.lotNumber} to the collections provider? (This demo uses the mock collections provider.)`)) return;
                            void run(
                              c.id,
                              async () => {
                                try {
                                  const r = await referCase(c.id, refer.current());
                                  refer.settle();
                                  return `Lot ${c.lotNumber} referred to collections (${r.status}).`;
                                } catch (e) {
                                  refer.settle(e);
                                  throw e;
                                }
                              },
                              'The case could not be referred.',
                              true,
                            );
                          }}
                        >
                          Refer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'invoices' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th}>Invoice</th>
                  <th className={th}>Supplier</th>
                  <th className={th}>Invoice Date</th>
                  <th className={th}>Due</th>
                  <th className={th}>Amount (incl. GST)</th>
                  <th className={th}>GST</th>
                  <th className={th}>Coded To</th>
                  <th className={th}>Status</th>
                  <th className={th}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownInvoices.map((i) => {
                  const acct = glById(i.accountId);
                  const fund = funds.find((f) => f.id === i.fundId);
                  const sub = submitted[i.id];
                  return (
                    <tr key={i.id} className="hover:bg-[#F4F8FC]">
                      <td className={`${td} font-bold font-mono`}>{i.invoiceNo}</td>
                      <td className={td}>{supplierName(i.supplierId)}</td>
                      <td className={td}>{i.invoiceDate}</td>
                      <td className={td}>{i.dueDate ?? '—'}</td>
                      <td className={td}>
                        <MoneyText cents={i.amountCents} />
                      </td>
                      <td className={td}>{i.gstCents != null ? <MoneyText cents={i.gstCents} /> : '—'}</td>
                      <td className={td}>{acct ? `${acct.code} ${acct.name}${fund ? ` · ${fund.name}` : ''}` : '—'}</td>
                      <td className={td}>
                        <StatusBadge status={INVOICE_STATUS_TEXT[i.status] ?? i.status} family={INVOICE_FAMILY[i.status] ?? 'info'} />
                        {i.approvalRoute && <span className="block text-[10.5px] text-[#71849A] mt-0.5">Route: {i.approvalRoute}</span>}
                        {sub?.budgetRemaining && (
                          <span className="block text-[10.5px] text-[#71849A] mt-0.5">
                            Budget left FY {sub.budgetRemaining.fiscalYear}: <MoneyText cents={sub.budgetRemaining.remainingCents} />
                          </span>
                        )}
                      </td>
                      <td className={`${td} whitespace-nowrap space-x-1`}>
                        {can('strata.invoice.code') && (i.status === 'received' || i.status === 'coded') && (
                          <button type="button" disabled={busy !== null} className={small} onClick={() => setCoding(i)}>
                            {i.status === 'coded' ? 'Recode' : 'Code'}
                          </button>
                        )}
                        {can('strata.invoice.code') && i.status === 'coded' && (
                          <button
                            type="button"
                            disabled={busy !== null}
                            className={small}
                            onClick={() => {
                              if (!window.confirm(`Submit invoice ${i.invoiceNo} for approval? If it falls within the auto-approval limit it is approved and posted to the ledger straight away.`)) return;
                              void run(
                                i.id,
                                async () => {
                                  const r = await submitInvoice(i.id);
                                  setSubmitted((prev) => ({ ...prev, [i.id]: r }));
                                  return r.route === 'auto' ? `Invoice ${i.invoiceNo} auto-approved and posted.` : `Invoice ${i.invoiceNo} sent for approval (${r.route}).`;
                                },
                                'The invoice could not be submitted.',
                              );
                            }}
                          >
                            Submit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {!loading && !error && schemeId && count === 0 && (
          <p role="status" className="text-xs text-[#334B68] font-medium pt-3">
            {searchQuery ? 'No loaded records match the search.' : tab === 'arrears' ? 'No lots of this scheme are in arrears.' : 'No records for this scheme yet.'}
          </p>
        )}
      </div>

      {tab === 'arrears' && policy && (
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
          <h3 className="text-sm font-bold text-[#102747] pb-2 border-b border-[#F0F5FA]">
            Arrears Policy{policy.isDefault ? ' (default, not yet set for this scheme)' : ''}
          </h3>
          <table className="w-full border-collapse mt-2">
            <thead>
              <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                <th className={th}>Level</th>
                <th className={th}>Days Overdue</th>
                <th className={th}>Minimum Balance</th>
                <th className={th}>Fee</th>
                <th className={th}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {policy.levels.map((l) => (
                <tr key={l.level}>
                  <td className={td}>L{l.level}</td>
                  <td className={td}>{l.daysOverdue}</td>
                  <td className={td}>
                    <MoneyText cents={l.minBalanceCents} />
                  </td>
                  <td className={td}>{l.feeCents ? <MoneyText cents={l.feeCents} /> : 'None'}</td>
                  <td className={td}>{l.action.replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && schemeId && tab === 'budgets' && (
        <NewBudgetModal
          schemeId={schemeId}
          glAccounts={glAccounts}
          onClose={() => setModal(null)}
          onDone={(b) => {
            setNotice(`Draft FY ${b.fiscalYear} budget created.`);
            void load();
          }}
        />
      )}
      {modal && schemeId && tab === 'invoices' && suppliers && (
        <RecordInvoiceModal
          schemeId={schemeId}
          suppliers={suppliers.filter((s) => s.status === 'active')}
          onClose={() => setModal(null)}
          onDone={(inv) => {
            setNotice(`Invoice ${inv.invoiceNo} recorded. Code it to a fund and account next.`);
            void load();
          }}
        />
      )}
      {coding && (
        <CodeInvoiceModal
          invoice={coding}
          funds={funds}
          glAccounts={glAccounts}
          onClose={() => setCoding(null)}
          onDone={() => {
            setNotice(`Invoice ${coding.invoiceNo} coded.`);
            void load();
          }}
        />
      )}
      {planFor && (
        <PaymentPlanModal
          arrearsCase={planFor}
          onClose={() => setPlanFor(null)}
          onDone={(n) => {
            setNotice(`Payment plan of ${n} instalment${n === 1 ? '' : 's'} set up for Lot ${planFor.lotNumber}.`);
            void load();
          }}
        />
      )}
    </div>
  );
};

// ---- Modals ------------------------------------------------------------------------------------------------------------

interface DraftLine {
  fund: Fund;
  accountCode: string;
  amount: string;
  note: string;
}

const NewBudgetModal: React.FC<{ schemeId: string; glAccounts: GlAccount[]; onClose: () => void; onDone: (b: Budget) => void }> = ({ schemeId, glAccounts, onClose, onDone }) => {
  const [fiscalYear, setFiscalYear] = useState(String(new Date().getFullYear() + 1));
  const usable = glAccounts.filter((a) => !RECEIVABLE_CODES.has(a.code) && /^\d{4}$/.test(a.code));
  const [lines, setLines] = useState<DraftLine[]>([{ fund: 'admin', accountCode: usable[0]?.code ?? '', amount: '', note: '' }]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const parsed = lines.map((l) => ({ ...l, cents: centsFromText(l.amount) }));
  const year = Number(fiscalYear);
  const valid = Number.isInteger(year) && year >= 2000 && year <= 2100 && parsed.every((l) => l.accountCode && l.cents !== null);

  const save = async () => {
    if (!valid) return;
    setSaving(true);
    setErr(null);
    try {
      const body: BudgetLineInput[] = parsed.map((l) => ({ fund: l.fund, accountCode: l.accountCode, amountCents: l.cents!, ...(l.note.trim() ? { note: l.note.trim() } : {}) }));
      const b = await createBudget(schemeId, { fiscalYear: year, lines: body });
      onDone(b);
      onClose();
    } catch (e) {
      setErr(unkeyedWriteError(e, 'The budget could not be created.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="New Draft Budget" onClose={onClose} wide>
      <div className="w-32">
        <label htmlFor="bud-year" className={label}>
          Fiscal Year *
        </label>
        <input id="bud-year" type="number" min={2000} max={2100} value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} className={input} />
      </div>
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Fund</th>
            <th className={th}>Account</th>
            <th className={th}>Amount ($)</th>
            <th className={th}>Note</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="pr-2 py-1">
                <select aria-label={`Line ${i + 1} fund`} value={l.fund} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, fund: e.target.value as Fund } : x)))} className={input}>
                  <option value="admin">Admin Fund</option>
                  <option value="capital_works">Capital Works Fund</option>
                </select>
              </td>
              <td className="pr-2 py-1">
                <select aria-label={`Line ${i + 1} account`} value={l.accountCode} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, accountCode: e.target.value } : x)))} className={input}>
                  {usable.map((a) => (
                    <option key={a.id} value={a.code}>
                      {a.code} {a.name}
                    </option>
                  ))}
                </select>
              </td>
              <td className="pr-2 py-1">
                <input aria-label={`Line ${i + 1} amount`} inputMode="decimal" value={l.amount} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} className={input} placeholder="0.00" />
              </td>
              <td className="pr-2 py-1">
                <input aria-label={`Line ${i + 1} note`} maxLength={200} value={l.note} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} className={input} />
              </td>
              <td className="py-1">
                {lines.length > 1 && (
                  <button type="button" className={small} onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className={small} disabled={lines.length >= 200} onClick={() => setLines([...lines, { fund: 'admin', accountCode: usable[0]?.code ?? '', amount: '', note: '' }])}>
        Add line
      </button>
      {usable.length === 0 && <p className="text-amber-700">This scheme has no chart of accounts to budget against.</p>}
      {err && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className={secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primary} disabled={!valid || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Create Draft'}
        </button>
      </div>
    </Modal>
  );
};

const RecordInvoiceModal: React.FC<{ schemeId: string; suppliers: Array<{ id: string; name: string }>; onClose: () => void; onDone: (inv: SupplierInvoice) => void }> = ({ schemeId, suppliers, onClose, onDone }) => {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayText());
  const [dueDate, setDueDate] = useState('');
  const [amount, setAmount] = useState('');
  const [gst, setGst] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const cents = centsFromText(amount);
  const gstCents = gst.trim() ? (gst.trim() === '0' ? 0 : centsFromText(gst)) : undefined;
  const valid = !!supplierId && invoiceNo.trim() !== '' && /^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) && cents !== null && gstCents !== null && (gstCents === undefined || gstCents <= cents);

  const save = async () => {
    if (!valid || cents === null) return;
    setSaving(true);
    setErr(null);
    try {
      const inv = await createInvoice(schemeId, {
        supplierId,
        invoiceNo: invoiceNo.trim(),
        invoiceDate,
        amountCents: cents,
        ...(dueDate ? { dueDate } : {}),
        ...(gstCents !== undefined ? { gstCents } : {}),
      });
      onDone(inv);
      onClose();
    } catch (e) {
      setErr(unkeyedWriteError(e, 'The invoice could not be recorded.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Record Supplier Invoice" onClose={onClose}>
      <div>
        <label htmlFor="inv-supplier" className={label}>
          Supplier *
        </label>
        <select id="inv-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={input}>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {suppliers.length === 0 && <p className="mt-1 text-amber-700">No active suppliers. Add one in Suppliers & Trades first.</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="inv-no" className={label}>
            Invoice Number *
          </label>
          <input id="inv-no" maxLength={80} value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="inv-date" className={label}>
            Invoice Date *
          </label>
          <input id="inv-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="inv-amount" className={label}>
            Amount incl. GST ($) *
          </label>
          <input id="inv-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} placeholder="0.00" />
        </div>
        <div>
          <label htmlFor="inv-gst" className={label}>
            GST ($)
          </label>
          <input id="inv-gst" inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value)} className={input} placeholder="0.00" />
        </div>
        <div>
          <label htmlFor="inv-due" className={label}>
            Due Date
          </label>
          <input id="inv-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={input} />
        </div>
      </div>
      {err && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className={secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primary} disabled={!valid || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Record Invoice'}
        </button>
      </div>
    </Modal>
  );
};

const CodeInvoiceModal: React.FC<{ invoice: SupplierInvoice; funds: FundRef[]; glAccounts: GlAccount[]; onClose: () => void; onDone: () => void }> = ({ invoice, funds, glAccounts, onClose, onDone }) => {
  const expense = glAccounts.filter((a) => a.type === 'expense');
  const [fundId, setFundId] = useState(invoice.fundId ?? funds[0]?.id ?? '');
  const [accountId, setAccountId] = useState(invoice.accountId ?? expense[0]?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await codeInvoice(invoice.id, { fundId, accountId });
      onDone();
      onClose();
    } catch (e) {
      setErr(unkeyedWriteError(e, 'The invoice could not be coded.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Code Invoice ${invoice.invoiceNo}`} onClose={onClose}>
      <div>
        <label htmlFor="code-fund" className={label}>
          Fund *
        </label>
        <select id="code-fund" value={fundId} onChange={(e) => setFundId(e.target.value)} className={input}>
          {funds.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="code-account" className={label}>
          Expense Account *
        </label>
        <select id="code-account" value={accountId} onChange={(e) => setAccountId(e.target.value)} className={input}>
          {expense.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} {a.name}
            </option>
          ))}
        </select>
      </div>
      {err && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className={secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primary} disabled={!fundId || !accountId || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save Coding'}
        </button>
      </div>
    </Modal>
  );
};

const PaymentPlanModal: React.FC<{ arrearsCase: ArrearsCase; onClose: () => void; onDone: (count: number) => void }> = ({ arrearsCase, onClose, onDone }) => {
  const [count, setCount] = useState('3');
  const [firstDue, setFirstDue] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const n = Number(count);
  const okCount = Number.isInteger(n) && n >= 1 && n <= 24;
  const instalments = okCount && /^\d{4}-\d{2}-\d{2}$/.test(firstDue) && arrearsCase.balanceCents > 0 ? splitInstalments(arrearsCase.balanceCents, n, firstDue) : [];

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await createPaymentPlan(arrearsCase.lotId, instalments);
      onDone(instalments.length);
      onClose();
    } catch (e) {
      setErr(unkeyedWriteError(e, 'The payment plan could not be set up.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Payment Plan for Lot ${arrearsCase.lotNumber}`} onClose={onClose}>
      <p className="text-[#334B68]">
        Splits the current arrears balance of <MoneyText cents={arrearsCase.balanceCents} /> into equal monthly instalments. While the plan is kept, the lot is not escalated.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="plan-count" className={label}>
            Instalments (1–24) *
          </label>
          <input id="plan-count" type="number" min={1} max={24} value={count} onChange={(e) => setCount(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="plan-first" className={label}>
            First Due Date *
          </label>
          <input id="plan-first" type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} className={input} />
        </div>
      </div>
      {instalments.length > 0 && (
        <ul className="text-[#334B68] space-y-0.5">
          {instalments.map((x) => (
            <li key={x.dueDate}>
              {x.dueDate}: <MoneyText cents={x.amountCents} />
            </li>
          ))}
        </ul>
      )}
      {err && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className={secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primary} disabled={instalments.length === 0 || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Set Up Plan'}
        </button>
      </div>
    </Modal>
  );
};
