import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, X, ChevronDown, ChevronRight } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { StatusBadge, type StatusFamily } from '../../components/common/StatusBadge';
import { apiErrorMessage, apiWriteErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import { lockReconciliation } from '../../services/api/strataFinanceWrites';
import { useCan } from '../../services/api/myPermissions';
import { BankLinesPanel, ImportStatementModal, PostJournalModal, RecordReceiptModal, ReverseJournalModal, RunLevyModal } from './StrataFinanceActions';
import {
  accountText,
  type BankAccount,
  fetchBankAccounts,
  fetchJournals,
  fetchLevyRunNotices,
  fetchLevyRuns,
  fetchReceipts,
  fetchReconciliations,
  fetchTrialBalance,
  type JournalEntrySummary,
  type LevyNotice,
  type LevyRunSummary,
  METHOD_TEXT,
  periodText,
  type Receipt,
  type Reconciliation,
  type TrialBalance,
  unallocatedCents,
} from '../../services/api/strataFinanceApi';

export type LiveFinanceTab = 'receipts' | 'levies' | 'bank-rec' | 'gl';

/** `permission` is what the API checks for the tab's main action (docs/04-shared-platform/RBAC.md); without it the button is hidden. */
const HEAD: Record<LiveFinanceTab, { title: string; description: string; action: string; permission: string }> = {
  receipts: {
    title: 'Receipts & Payments Register',
    description: 'Owner payments received for the scheme, how much of each is allocated to levy charges, and any owner credit left over.',
    action: 'Record Receipt',
    permission: 'strata.payment.create',
  },
  levies: {
    title: 'Levy Schedules & Assessment Runs',
    description: 'Levy runs raised from the approved budget: charges, amount charged and still outstanding, and the notice issued to each lot.',
    action: 'Run Levy',
    permission: 'strata.levy.issue',
  },
  'bank-rec': {
    title: 'Trust Bank Reconciliation',
    description: 'Import statements, match each line to a receipt or lot, reconcile the month and lock it once it balances.',
    action: 'Import Statement',
    permission: 'strata.bank.reconcile',
  },
  gl: {
    title: 'Trust General Ledger & Double-Entry Journals',
    description: 'Posted journals of the scheme (levies, receipts, invoices, manual entries) and the trial balance.',
    action: 'Post General Journal',
    permission: 'strata.journal.post',
  },
};

/** Entries corrected through their own workflow (supplier invoice and payment batch), not by a journal reversal. */
const NOT_REVERSIBLE = new Set(['supplier_invoice', 'supplier_payment', 'term_deposit', 'reversal']);

const RECEIPT_FAMILY: Record<string, StatusFamily> = { succeeded: 'done', reconciled: 'done', pending: 'warning', failed: 'error', refunded: 'info', reversed: 'warning' };
const REC_FAMILY: Record<string, StatusFamily> = { locked: 'done', balanced: 'active', draft: 'draft' };

const th = 'py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2.5 px-3 text-xs text-[#102747]';

function dateText(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '—';
}

export const StrataFinanceLive: React.FC<{ tab: LiveFinanceTab }> = ({ tab }) => {
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [schemeId, setSchemeId] = useState('');
  const [schemesError, setSchemesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [journals, setJournals] = useState<JournalEntrySummary[]>([]);
  const [nextCursor, setNextCursorState] = useState<string | null>(null);
  const cursorRef = useRef<string | null>(null);
  const setNextCursor = (c: string | null) => {
    cursorRef.current = c;
    setNextCursorState(c);
  };
  const [trialBalance, setTrialBalance] = useState<TrialBalance | null>(null);
  const [tbError, setTbError] = useState<string | null>(null);
  const [levyRuns, setLevyRuns] = useState<LevyRunSummary[]>([]);
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [notices, setNotices] = useState<Record<string, LevyNotice[] | string>>({});
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [recs, setRecs] = useState<Reconciliation[]>([]);
  const [modal, setModal] = useState<'action' | null>(null);
  const [reversing, setReversing] = useState<JournalEntrySummary | null>(null);
  const [bankReload, setBankReload] = useState(0);
  const [recsTick, setRecsTick] = useState(0);
  const [lockError, setLockError] = useState<string | null>(null);
  const [locking, setLocking] = useState<string | null>(null);
  const { can, loaded: permsLoaded } = useCan();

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

  const load = useCallback(
    async (more: boolean) => {
      if (!schemeId) return;
      setLoading(true);
      setError(null);
      try {
        if (tab === 'receipts') {
          const page = await fetchReceipts(schemeId, more ? cursorRef.current ?? undefined : undefined);
          setReceipts((prev) => (more ? [...prev, ...page.data] : page.data));
          setNextCursor(page.nextCursor);
        } else if (tab === 'gl') {
          const page = await fetchJournals(schemeId, more ? cursorRef.current ?? undefined : undefined);
          setJournals((prev) => (more ? [...prev, ...page.data] : page.data));
          setNextCursor(page.nextCursor);
          if (!more) {
            fetchTrialBalance(schemeId)
              .then((tb) => {
                setTrialBalance(tb);
                setTbError(null);
              })
              .catch((e) => setTbError(apiErrorMessage(e, 'The trial balance could not be loaded.')));
          }
        } else if (tab === 'levies') {
          setLevyRuns(await fetchLevyRuns(schemeId));
          setOpenRun(null);
        } else {
          const list = await fetchBankAccounts(schemeId);
          setAccounts(list);
          setAccountId((cur) => (list.some((a) => a.id === cur) ? cur : list[0]?.id ?? ''));
          if (list.length === 0) setRecs([]);
        }
      } catch (e) {
        setError(apiErrorMessage(e, 'The finance records could not be loaded.'));
      } finally {
        setLoading(false);
      }
    },
    [schemeId, tab],
  );

  useEffect(() => {
    setReceipts([]);
    setJournals([]);
    setNextCursor(null);
    setTrialBalance(null);
    void load(false);
  }, [load]);

  useEffect(() => {
    if (tab !== 'bank-rec' || !accountId) return;
    let active = true;
    fetchReconciliations(accountId)
      .then((r) => active && setRecs(r))
      .catch((e) => active && setError(apiErrorMessage(e, 'Reconciliations could not be loaded.')));
    return () => {
      active = false;
    };
  }, [tab, accountId, recsTick]);

  /** After a write: reload the list (and, on the bank tab, the lines and reconciliations). */
  const afterWrite = () => {
    void load(false);
    setBankReload((n) => n + 1);
    setRecsTick((n) => n + 1);
  };

  const lock = async (id: string) => {
    if (!window.confirm('Lock this reconciliation? The month is then closed to postings once every trust account of the scheme is locked.')) return;
    setLocking(id);
    setLockError(null);
    try {
      await lockReconciliation(id);
      afterWrite();
    } catch (e) {
      setLockError(apiWriteErrorMessage(e, 'The reconciliation could not be locked.'));
    } finally {
      setLocking(null);
    }
  };

  const toggleRun = async (runId: string) => {
    if (openRun === runId) {
      setOpenRun(null);
      return;
    }
    setOpenRun(runId);
    if (notices[runId]) return;
    try {
      const n = await fetchLevyRunNotices(runId);
      setNotices((prev) => ({ ...prev, [runId]: n }));
    } catch (e) {
      setNotices((prev) => ({ ...prev, [runId]: apiErrorMessage(e, 'Notices could not be loaded.') }));
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const shownReceipts = useMemo(
    () => receipts.filter((r) => !q || [r.lotNumber, r.providerRef, METHOD_TEXT[r.method], r.status].some((v) => v?.toLowerCase().includes(q))),
    [receipts, q],
  );
  const shownJournals = useMemo(
    () => journals.filter((j) => !q || [j.memo, j.sourceType, j.period, j.id].some((v) => v?.toLowerCase().includes(q))),
    [journals, q],
  );
  const shownRuns = useMemo(() => levyRuns.filter((r) => !q || [r.periodDueDate, r.status].some((v) => v.toLowerCase().includes(q))), [levyRuns, q]);
  const shownRecs = useMemo(() => recs.filter((r) => !q || [r.period, r.status].some((v) => v.toLowerCase().includes(q))), [recs, q]);
  const count = tab === 'receipts' ? shownReceipts.length : tab === 'gl' ? shownJournals.length : tab === 'levies' ? shownRuns.length : shownRecs.length;

  const head = HEAD[tab];
  const canAct = can(head.permission);
  const scheme = schemes.find((s) => s.id === schemeId);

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
              disabled={!schemeId || (tab === 'bank-rec' && !accountId)}
              onClick={() => setModal('action')}
              className="bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow-xs flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              <span>{head.action}</span>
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
            <label htmlFor="fin-scheme" className="font-bold text-[#334B68]">
              Scheme
            </label>
            <select
              id="fin-scheme"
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
            {tab === 'bank-rec' && accounts.length > 0 && (
              <>
                <label htmlFor="fin-account" className="font-bold text-[#334B68] ml-2">
                  Account
                </label>
                <select
                  id="fin-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs font-semibold text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {accountText(a)}
                    </option>
                  ))}
                </select>
              </>
            )}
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
            {nextCursor && (tab === 'receipts' || tab === 'gl') ? ' (more available)' : ''}
          </span>
        </div>

        {(schemesError || error) && (
          <p role="alert" className="p-3 mb-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
            {schemesError || error}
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
          {tab === 'receipts' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th}>Received</th>
                  <th className={th}>Lot</th>
                  <th className={th}>Payment Method</th>
                  <th className={th}>Provider Ref</th>
                  <th className={th}>Amount Received</th>
                  <th className={th}>Allocated</th>
                  <th className={th}>Owner Credit</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownReceipts.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F4F8FC]">
                    <td className={td}>{dateText(r.receivedAt)}</td>
                    <td className={`${td} font-bold`}>{r.lotNumber ? `Lot ${r.lotNumber}` : 'No lot'}</td>
                    <td className={td}>{METHOD_TEXT[r.method] ?? r.method}</td>
                    <td className={`${td} font-mono text-[11px]`}>{r.providerRef ?? '—'}</td>
                    <td className={td}>
                      <MoneyText cents={r.amount.amountCents} currency={r.amount.currency} />
                    </td>
                    <td className={td}>
                      <MoneyText cents={r.allocated.amountCents} currency={r.allocated.currency} />
                    </td>
                    <td className={td}>
                      <MoneyText cents={unallocatedCents(r)} currency={r.amount.currency} />
                    </td>
                    <td className={td}>
                      <StatusBadge status={r.status} family={RECEIPT_FAMILY[r.status] ?? 'info'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'gl' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th}>Entry Date</th>
                  <th className={th}>Period</th>
                  <th className={th}>Source</th>
                  <th className={th}>Memo</th>
                  <th className={th}>Lines</th>
                  <th className={th}>Total Amount</th>
                  <th className={th}>Status</th>
                  <th className={th}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownJournals.map((j) => (
                  <tr key={j.id} className="hover:bg-[#F4F8FC]">
                    <td className={td}>{j.entryDate}</td>
                    <td className={td}>{periodText(j.period)}</td>
                    <td className={td}>{j.sourceType}</td>
                    <td className={td}>{j.memo ?? '—'}</td>
                    <td className={td}>{j.lineCount}</td>
                    <td className={td}>
                      <MoneyText cents={j.total.amountCents} currency={j.total.currency} />
                    </td>
                    <td className={td}>
                      {j.reversalOf ? (
                        <StatusBadge status="Reversal" family="info" />
                      ) : j.reversed ? (
                        <StatusBadge status="Reversed" family="warning" />
                      ) : (
                        <StatusBadge status="Posted" family="done" />
                      )}
                    </td>
                    <td className={td}>
                      {can('strata.journal.post') && !j.reversed && !j.reversalOf && !NOT_REVERSIBLE.has(j.sourceType) && (
                        <button type="button" onClick={() => setReversing(j)} className="px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px]">
                          Reverse
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'levies' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th} />
                  <th className={th}>Due Date</th>
                  <th className={th}>Charges</th>
                  <th className={th}>Charged</th>
                  <th className={th}>Outstanding</th>
                  <th className={th}>Run Finished</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownRuns.map((r) => {
                  const n = notices[r.id];
                  return (
                    <React.Fragment key={r.id}>
                      <tr className="hover:bg-[#F4F8FC] cursor-pointer" onClick={() => void toggleRun(r.id)}>
                        <td className={td}>{openRun === r.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</td>
                        <td className={`${td} font-bold`}>{r.periodDueDate}</td>
                        <td className={td}>{r.chargeCount}</td>
                        <td className={td}>
                          <MoneyText cents={r.charged.amountCents} currency={r.charged.currency} />
                        </td>
                        <td className={td}>
                          <MoneyText cents={r.outstanding.amountCents} currency={r.outstanding.currency} />
                        </td>
                        <td className={td}>{dateText(r.finishedAt)}</td>
                        <td className={td}>
                          <StatusBadge status={r.status} family={r.status === 'completed' ? 'done' : r.status === 'failed' ? 'error' : 'active'} />
                        </td>
                      </tr>
                      {openRun === r.id && (
                        <tr>
                          <td colSpan={7} className="bg-[#F9FBFE] px-6 py-3">
                            {!n && <p className="text-xs text-[#334B68]">Loading notices…</p>}
                            {typeof n === 'string' && <p className="text-xs text-red-700">{n}</p>}
                            {Array.isArray(n) && n.length === 0 && <p className="text-xs text-[#334B68]">No notices were issued in this run.</p>}
                            {Array.isArray(n) && n.length > 0 && (
                              <table className="w-full">
                                <thead>
                                  <tr>
                                    <th className={th}>Lot</th>
                                    <th className={th}>CRN</th>
                                    <th className={th}>Notice Total</th>
                                    <th className={th}>Pay Link</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#F0F5FA]">
                                  {n.map((x) => (
                                    <tr key={x.id}>
                                      <td className={td}>Lot {x.lotNumber}</td>
                                      <td className={`${td} font-mono text-[11px]`}>{x.crn ?? '—'}</td>
                                      <td className={td}>
                                        <MoneyText cents={x.total.amountCents} currency={x.total.currency} />
                                      </td>
                                      <td className={td}>
                                        {x.payLinkUrl ? (
                                          <a href={x.payLinkUrl} target="_blank" rel="noreferrer" className="text-[#00B5A4] font-bold hover:underline">
                                            Open
                                          </a>
                                        ) : (
                                          '—'
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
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

          {tab === 'bank-rec' && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th}>Period</th>
                  <th className={th}>Statement Balance</th>
                  <th className={th}>Ledger Movement</th>
                  <th className={th}>Outstanding Deposits</th>
                  <th className={th}>Locked</th>
                  <th className={th}>Status</th>
                  <th className={th}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {shownRecs.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F4F8FC]">
                    <td className={`${td} font-bold`}>{periodText(r.period)}</td>
                    <td className={td}>
                      <MoneyText cents={r.statementBalanceCents} />
                    </td>
                    <td className={td}>
                      <MoneyText cents={r.ledgerMovementCents} />
                    </td>
                    <td className={td}>
                      <MoneyText cents={r.outstandingDepositsCents} />
                    </td>
                    <td className={td}>{dateText(r.lockedAt)}</td>
                    <td className={td}>
                      <StatusBadge status={r.status} family={REC_FAMILY[r.status] ?? 'info'} />
                    </td>
                    <td className={td}>
                      {r.status === 'balanced' && can('strata.bank.reconcile') && (
                        <button type="button" disabled={locking === r.id} onClick={() => void lock(r.id)} className="px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50">
                          Lock
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {lockError && (
          <p role="alert" className="mt-3 p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
            {lockError}
          </p>
        )}
        {!loading && !error && schemeId && count === 0 && (
          <p role="status" className="text-xs text-[#334B68] font-medium pt-3">
            {tab === 'bank-rec' && accounts.length === 0
              ? 'This scheme has no trust bank account set up.'
              : searchQuery
                ? 'No loaded records match the search.'
                : 'No records for this scheme yet.'}
          </p>
        )}

        {nextCursor && (tab === 'receipts' || tab === 'gl') && (
          <div className="pt-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => void load(true)}
              className="px-3.5 py-1.5 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50"
            >
              Load more
            </button>
          </div>
        )}
      </div>

      {tab === 'bank-rec' && schemeId && accountId && <BankLinesPanel schemeId={schemeId} accountId={accountId} canEdit={can('strata.bank.reconcile')} reloadToken={bankReload} onChanged={() => setRecsTick((n) => n + 1)} />}

      {modal && schemeId && tab === 'receipts' && <RecordReceiptModal schemeId={schemeId} onClose={() => setModal(null)} onDone={afterWrite} />}
      {modal && schemeId && tab === 'levies' && <RunLevyModal schemeId={schemeId} ranDates={levyRuns.map((r) => r.periodDueDate)} onClose={() => setModal(null)} onDone={afterWrite} />}
      {modal && schemeId && tab === 'gl' && <PostJournalModal schemeId={schemeId} onClose={() => setModal(null)} onDone={afterWrite} />}
      {modal && accountId && tab === 'bank-rec' && <ImportStatementModal accountId={accountId} onClose={() => setModal(null)} onDone={afterWrite} />}
      {reversing && <ReverseJournalModal entry={reversing} onClose={() => setReversing(null)} onDone={afterWrite} />}

      {tab === 'gl' && (
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
          <div className="flex items-center justify-between pb-3 border-b border-[#F0F5FA]">
            <h3 className="text-sm font-bold text-[#102747]">Trial Balance{trialBalance?.asAt ? ` as at ${trialBalance.asAt}` : ' (all posted journals to date)'}</h3>
            {trialBalance && (
              <StatusBadge status={trialBalance.balanced ? 'Balanced (ΣDR = ΣCR)' : 'Out of balance'} family={trialBalance.balanced ? 'done' : 'error'} />
            )}
          </div>
          {tbError && <p role="alert" className="pt-3 text-xs text-red-700">{tbError}</p>}
          {trialBalance && (
            <table className="w-full border-collapse mt-2">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  <th className={th}>Account</th>
                  <th className={th}>Name</th>
                  <th className={th}>Type</th>
                  <th className={th}>Debit</th>
                  <th className={th}>Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {trialBalance.accounts.map((a) => (
                  <tr key={a.code}>
                    <td className={`${td} font-mono`}>{a.code}</td>
                    <td className={td}>{a.name}</td>
                    <td className={td}>{a.type}</td>
                    <td className={td}>{a.debitCents ? <MoneyText cents={a.debitCents} /> : '—'}</td>
                    <td className={td}>{a.creditCents ? <MoneyText cents={a.creditCents} /> : '—'}</td>
                  </tr>
                ))}
                <tr className="bg-[#F8FAFC] font-bold">
                  <td className={td} colSpan={3}>
                    Totals
                  </td>
                  <td className={td}>
                    <MoneyText cents={trialBalance.totalDebitCents} />
                  </td>
                  <td className={td}>
                    <MoneyText cents={trialBalance.totalCreditCents} />
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
