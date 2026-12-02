/**
 * FE-04: the write actions of the Strata finance screens, on the real API. Money-moving requests carry an
 * Idempotency-Key held for the attempt: when the answer is lost the same key is re-sent (the API replays, nothing posts
 * twice); after a definite answer the next attempt gets a new key. Buttons are disabled while a request is in flight.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { StatusBadge } from '../../components/common/StatusBadge';
import { answerLost, apiErrorMessage, apiWriteErrorMessage } from '../../services/api/vertexApi';
import { fetchReceipts, type Receipt } from '../../services/api/strataFinanceApi';
import {
  type BankTxn,
  centsFromText,
  dueDateOptions,
  excludeTransaction,
  fetchBankTransactions,
  fetchGlAccounts,
  fetchLevySchedules,
  fetchLotOptions,
  type GlAccount,
  importStatement,
  type ImportResult,
  journalLines,
  type JournalLineDraft,
  type LotOption,
  lotText,
  type ManualMethod,
  MATCH_RULE_TEXT,
  matchTransaction,
  newIdempotencyKey,
  openReceiptsFor,
  postJournal,
  RECEIVABLE_CODES,
  reconcileMonth,
  type ReconcileResult,
  recordReceipt,
  type RecordedReceipt,
  reverseJournal,
  runLevy,
} from '../../services/api/strataFinanceWrites';

export function todayText(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** One Idempotency-Key per attempt: kept when the answer was lost, replaced after a definite answer. */
export function useAttemptKey() {
  const key = useRef(newIdempotencyKey());
  return {
    current: () => key.current,
    settle: (e?: unknown) => {
      if (e === undefined || !answerLost(e)) key.current = newIdempotencyKey();
    },
  };
}

const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const label = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';

export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ title, onClose, children, wide }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/50 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label={title}>
    <div className={`w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} bg-white rounded-2xl shadow-2xl border border-[#E5EEF5] my-8`}>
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

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

// ---- Record a receipt -------------------------------------------------------------------------------------------------

export const RecordReceiptModal: React.FC<{ schemeId: string; onClose: () => void; onDone: () => void }> = ({ schemeId, onClose, onDone }) => {
  const [lots, setLots] = useState<LotOption[] | null>(null);
  const [lotId, setLotId] = useState('');
  const [amount, setAmount] = useState('');
  const [receivedAt, setReceivedAt] = useState(todayText());
  const [method, setMethod] = useState<ManualMethod>('manual');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<RecordedReceipt | null>(null);
  const key = useAttemptKey();

  useEffect(() => {
    fetchLotOptions(schemeId)
      .then((l) => {
        setLots(l);
        setLotId(l[0]?.id ?? '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'Lots could not be loaded.')));
  }, [schemeId]);

  const cents = centsFromText(amount);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cents || !lotId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await recordReceipt({ schemeId, lotId, amountCents: cents, receivedAt, method }, key.current());
      key.settle();
      setDone(r);
      onDone();
    } catch (err) {
      key.settle(err);
      setError(apiWriteErrorMessage(err, 'The receipt could not be recorded.'));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const allocated = done.allocations.reduce((s, a) => s + a.amount.amountCents, 0);
    return (
      <Modal title="Receipt recorded" onClose={onClose}>
        <p className="text-[#102747]">
          <MoneyText cents={done.amount.amountCents} currency={done.amount.currency} /> received. <MoneyText cents={allocated} currency={done.amount.currency} /> paid {done.allocations.length} open charge
          {done.allocations.length === 1 ? '' : 's'} (oldest first); <MoneyText cents={done.credit.amountCents} currency={done.credit.currency} /> is owner credit.
        </p>
        <div className="flex justify-end">
          <button type="button" className={primary} onClick={onClose}>
            Done
          </button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Record a receipt" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="rr-lot" className={label}>
            Lot
          </label>
          <select id="rr-lot" className={input} value={lotId} onChange={(e) => setLotId(e.target.value)} disabled={!lots}>
            {(lots ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {lotText(l)}
              </option>
            ))}
          </select>
          {lots && lots.length === 0 && <p className="mt-1 text-[#71849A]">This scheme has no lots.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="rr-amount" className={label}>
              Amount (AUD)
            </label>
            <input id="rr-amount" className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 1250.00" aria-invalid={amount !== '' && !cents} />
            {amount !== '' && !cents && <p className="mt-1 text-red-700">Enter a positive amount with at most two decimals.</p>}
          </div>
          <div>
            <label htmlFor="rr-date" className={label}>
              Received on
            </label>
            <input id="rr-date" type="date" className={input} value={receivedAt} max={todayText()} onChange={(e) => setReceivedAt(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="rr-method" className={label}>
            Method
          </label>
          <select id="rr-method" className={input} value={method} onChange={(e) => setMethod(e.target.value as ManualMethod)}>
            <option value="manual">Cheque or cash (manual)</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="bpay_like">BPAY-style</option>
          </select>
        </div>
        <p className="text-[#71849A]">The receipt pays the lot&apos;s open charges, oldest first; anything left becomes owner credit. When the bank statement shows it, it is matched to this receipt, not recorded again.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !cents || !lotId}>
            {busy ? 'Recording…' : 'Record receipt'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---- Run a levy -------------------------------------------------------------------------------------------------------

export const RunLevyModal: React.FC<{ schemeId: string; ranDates: string[]; onClose: () => void; onDone: () => void }> = ({ schemeId, ranDates, onClose, onDone }) => {
  const [options, setOptions] = useState<ReturnType<typeof dueDateOptions> | null>(null);
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ status: string; stats: Record<string, number> | null } | null>(null);
  const key = useAttemptKey();

  useEffect(() => {
    fetchLevySchedules(schemeId)
      .then((s) => {
        const o = dueDateOptions(s);
        setOptions(o);
        setDueDate(o.find((x) => !ranDates.includes(x.dueDate))?.dueDate ?? o[0]?.dueDate ?? '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'Levy schedules could not be loaded.')));
  }, [schemeId, ranDates]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueDate || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await runLevy(schemeId, dueDate, key.current());
      key.settle();
      setResult(r);
      onDone();
    } catch (err) {
      key.settle(err);
      setError(apiWriteErrorMessage(err, 'The levy run could not be raised.'));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const s = result.stats ?? {};
    return (
      <Modal title="Levy run" onClose={onClose}>
        <p className="text-[#102747]">
          {s.charges ?? 0} charges raised on {s.lots ?? 0} lots, <MoneyText cents={s.totalCents ?? 0} /> in total; {s.notices ?? 0} notices issued, {s.ownersNotified ?? 0} owners notified
          {s.creditAppliedCents ? (
            <>
              , <MoneyText cents={s.creditAppliedCents} /> of owner credit applied
            </>
          ) : null}
          .
        </p>
        <div className="flex justify-end">
          <button type="button" className={primary} onClick={onClose}>
            Done
          </button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Run a levy" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {options && options.length === 0 && <p className="text-[#334B68]">This scheme has no active levy schedule. A schedule is created when its budget is approved.</p>}
        {options && options.length > 0 && (
          <div>
            <label htmlFor="lv-date" className={label}>
              Instalment due date
            </label>
            <select id="lv-date" className={input} value={dueDate} onChange={(e) => setDueDate(e.target.value)}>
              {options.map((o) => (
                <option key={o.dueDate} value={o.dueDate}>
                  {o.dueDate} · {(o.totalCents / 100).toLocaleString('en-AU', { style: 'currency', currency: o.currency })}
                  {ranDates.includes(o.dueDate) ? ' · already raised' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="text-[#71849A]">Raises the instalment&apos;s levy charges on every lot, applies owner credit, issues one notice per lot with its pay link and emails the owners. Running a due date that was already raised returns that run and raises nothing again.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !dueDate}>
            {busy ? 'Raising…' : 'Raise levy'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---- Post a journal ---------------------------------------------------------------------------------------------------

export const PostJournalModal: React.FC<{ schemeId: string; onClose: () => void; onDone: () => void }> = ({ schemeId, onClose, onDone }) => {
  const [accounts, setAccounts] = useState<GlAccount[] | null>(null);
  const [entryDate, setEntryDate] = useState(todayText());
  const [memo, setMemo] = useState('');
  const [lines, setLines] = useState<JournalLineDraft[]>([
    { accountCode: '', debit: '', credit: '' },
    { accountCode: '', debit: '', credit: '' },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useAttemptKey();

  useEffect(() => {
    fetchGlAccounts(schemeId)
      .then((a) => setAccounts(a.filter((x) => !RECEIVABLE_CODES.has(x.code))))
      .catch((e) => setError(apiErrorMessage(e, 'The chart of accounts could not be loaded.')));
  }, [schemeId]);

  const checked = useMemo(() => journalLines(lines), [lines]);
  const setLine = (i: number, patch: Partial<JournalLineDraft>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checked.problems.length || !memo.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await postJournal({ schemeId, entryDate, memo: memo.trim(), lines: checked.lines }, key.current());
      key.settle();
      onDone();
      onClose();
    } catch (err) {
      key.settle(err);
      setError(apiWriteErrorMessage(err, 'The journal could not be posted.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Post a general journal" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="jn-date" className={label}>
              Entry date
            </label>
            <input id="jn-date" type="date" className={input} value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="jn-memo" className={label}>
              Memo
            </label>
            <input id="jn-memo" className={input} maxLength={500} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Why this entry is posted" />
          </div>
        </div>
        <table className="w-full">
          <thead>
            <tr>
              <th className="text-left text-[11px] font-bold text-[#334B68] pb-1">Account</th>
              <th className="text-left text-[11px] font-bold text-[#334B68] pb-1 w-32">Debit</th>
              <th className="text-left text-[11px] font-bold text-[#334B68] pb-1 w-32">Credit</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="pr-2 pb-1.5">
                  <select aria-label={`Line ${i + 1} account`} className={input} value={l.accountCode} onChange={(e) => setLine(i, { accountCode: e.target.value })}>
                    <option value="">Choose…</option>
                    {(accounts ?? []).map((a) => (
                      <option key={a.id} value={a.code}>
                        {a.code} {a.name}
                        {a.fund ? ` (${a.fund === 'capital_works' ? 'capital works' : a.fund})` : ''}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="pr-2 pb-1.5">
                  <input aria-label={`Line ${i + 1} debit`} className={input} inputMode="decimal" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value })} />
                </td>
                <td className="pr-2 pb-1.5">
                  <input aria-label={`Line ${i + 1} credit`} className={input} inputMode="decimal" value={l.credit} onChange={(e) => setLine(i, { credit: e.target.value })} />
                </td>
                <td className="pb-1.5">
                  {lines.length > 2 && (
                    <button type="button" aria-label={`Remove line ${i + 1}`} className="text-slate-400 hover:text-red-600 p-1" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            <tr className="font-bold text-[#102747]">
              <td className="pt-1">
                <button type="button" className={small} onClick={() => setLines((ls) => [...ls, { accountCode: '', debit: '', credit: '' }])}>
                  Add line
                </button>
                <span className="ml-3">Totals</span>
              </td>
              <td className="pt-1">
                <MoneyText cents={checked.debitCents} />
              </td>
              <td className="pt-1">
                <MoneyText cents={checked.creditCents} />
              </td>
              <td />
            </tr>
          </tbody>
        </table>
        {checked.problems.length > 0 && (
          <ul className="list-disc pl-5 text-[#8A5A00]">
            {checked.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <p className="text-[#71849A]">Lot receivable accounts 1200 and 1210 are not offered: they move only with charges, receipts, owner credit and reversals, so a lot&apos;s ledger always matches its charges.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || checked.problems.length > 0 || !memo.trim()}>
            {busy ? 'Posting…' : 'Post journal'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---- Reverse a journal ------------------------------------------------------------------------------------------------

export const ReverseJournalModal: React.FC<{ entry: { id: string; memo: string | null; sourceType: string; entryDate: string }; onClose: () => void; onDone: () => void }> = ({ entry, onClose, onDone }) => {
  const [date, setDate] = useState(todayText());
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useAttemptKey();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await reverseJournal(entry.id, { date, ...(memo.trim() ? { memo: memo.trim() } : {}) }, key.current());
      key.settle();
      onDone();
      onClose();
    } catch (err) {
      key.settle(err);
      setError(apiWriteErrorMessage(err, 'The entry could not be reversed.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Reverse journal entry" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-[#102747]">
          {entry.entryDate} · {entry.sourceType} · {entry.memo ?? 'no memo'}
        </p>
        <p className="text-[#71849A]">Posts the mirror entry. A reversed receipt puts its money back on the charges it paid and frees its bank line; reversing a charge&apos;s own entry voids the charge, once nothing is paid on it.</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="rv-date" className={label}>
              Reversal date
            </label>
            <input id="rv-date" type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="rv-memo" className={label}>
              Memo (optional)
            </label>
            <input id="rv-memo" className={input} maxLength={500} value={memo} onChange={(e) => setMemo(e.target.value)} />
          </div>
        </div>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy}>
            {busy ? 'Reversing…' : 'Reverse entry'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---- Bank: import, match, exclude, reconcile ----------------------------------------------------------------------------

export const ImportStatementModal: React.FC<{ accountId: string; onClose: () => void; onDone: () => void }> = ({ accountId, onClose, onDone }) => {
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await importStatement(accountId, content));
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The statement could not be imported.'));
    } finally {
      setBusy(false);
    }
  };
  if (result) {
    return (
      <Modal title="Statement imported" onClose={onClose}>
        <p className="text-[#102747]">
          {result.lines} lines to {result.statementDate}: {result.matched} matched, {result.suggested} suggested, {result.unmatched} to match by hand. Closing balance <MoneyText cents={result.closingCents} />.
        </p>
        {result.gap && (
          <p className="text-[#8A5A00]">
            This statement opens at <MoneyText cents={result.gap.openingCents} /> but the previous one closed at <MoneyText cents={result.gap.previousClosingCents} />: a statement may be missing.
          </p>
        )}
        <div className="flex justify-end">
          <button type="button" className={primary} onClick={onClose}>
            Done
          </button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Import a bank statement" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-[#71849A]">CSV with the header Date,Description,Reference,Amount,Balance,Transaction Id. Credits that carry a lot&apos;s CRN are matched to the receipt already booked for that lot, or recorded as a new receipt; fees are posted; the rest wait for you below.</p>
        <div>
          <label htmlFor="st-file" className={label}>
            Statement file
          </label>
          <input
            id="st-file"
            type="file"
            accept=".csv,text/csv"
            className="text-xs"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setFileName(f.name);
              void f.text().then(setContent);
            }}
          />
          {fileName && <span className="ml-2 text-[#71849A]">{fileName}</span>}
        </div>
        <div>
          <label htmlFor="st-content" className={label}>
            Or paste the CSV
          </label>
          <textarea id="st-content" className={`${input} font-mono h-40`} value={content} onChange={(e) => setContent(e.target.value)} />
        </div>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !content.trim()}>
            {busy ? 'Importing…' : 'Import statement'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const TXN_FAMILY = { matched: 'done', excluded: 'info', suggested: 'warning', unmatched: 'error' } as const;

/**
 * The account's statement lines, with matching, excluding and month reconciliation. `canEdit` (strata.bank.reconcile):
 * without it the panel is read-only, with no Match, Exclude or Reconcile (FIX-10).
 */
export const BankLinesPanel: React.FC<{ schemeId: string; accountId: string; canEdit: boolean; onChanged: () => void; reloadToken: number }> = ({ schemeId, accountId, canEdit, onChanged, reloadToken }) => {
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [txns, setTxns] = useState<BankTxn[] | null>(null);
  const [lots, setLots] = useState<LotOption[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [month, setMonth] = useState(todayText().slice(0, 7));
  const [rec, setRec] = useState<ReconcileResult | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all([fetchBankTransactions(accountId), fetchLotOptions(schemeId)])
      .then(async ([t, l]) => {
        if (!active) return;
        setTxns(t);
        setLots(l);
        // Booked receipts a credit can be matched to: the scheme's recent receipts (up to 250).
        const got: Receipt[] = [];
        let cursor: string | undefined;
        for (let i = 0; i < 5; i++) {
          const page = await fetchReceipts(schemeId, cursor);
          got.push(...page.data);
          if (!page.nextCursor) break;
          cursor = page.nextCursor;
        }
        if (active) setReceipts(got);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'Statement lines could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, accountId, reloadToken, tick]);

  const act = async (id: string, fn: () => Promise<unknown>, fallback: string) => {
    setWorking(id);
    setError(null);
    try {
      await fn();
      setTick((t) => t + 1);
      onChanged();
    } catch (e) {
      setError(apiWriteErrorMessage(e, fallback));
    } finally {
      setWorking(null);
    }
  };

  const shown = (txns ?? []).filter((t) => filter === 'all' || t.status === 'unmatched' || t.status === 'suggested');
  const lotById = new Map(lots.map((l) => [l.id, l]));

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0F5FA]">
        <h3 className="text-sm font-bold text-[#102747]">Statement lines</h3>
        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="bk-filter" className="font-bold text-[#334B68]">
            Show
          </label>
          <select id="bk-filter" className={input + ' w-auto'} value={filter} onChange={(e) => setFilter(e.target.value as 'open' | 'all')}>
            <option value="open">To match</option>
            <option value="all">All lines</option>
          </select>
        </div>
      </div>
      <Alert text={error} />
      {!txns && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
      {txns && shown.length === 0 && <p role="status" className="text-xs text-[#334B68]">{filter === 'open' ? 'Every imported line is matched or excluded.' : 'No statement has been imported for this account.'}</p>}
      {shown.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                {['Date', 'Description', 'Reference', 'Amount', 'Status', ...(canEdit ? ['Action'] : [])].map((h) => (
                  <th key={h} className="py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747]">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {shown.map((t) => {
                const open = t.status === 'unmatched' || t.status === 'suggested';
                const booked = t.amountCents > 0 ? openReceiptsFor(receipts, t.amountCents) : [];
                const pick = choice[t.id] ?? '';
                const suggestedLot = t.status === 'suggested' && t.matchedType === 'lot' ? lotById.get(t.matchedId ?? '') : undefined;
                return (
                  <tr key={t.id} className="align-top">
                    <td className="py-2 px-2 text-xs">{t.date}</td>
                    <td className="py-2 px-2 text-xs">{t.description ?? '—'}</td>
                    <td className="py-2 px-2 text-[11px] font-mono">{t.reference || '—'}</td>
                    <td className="py-2 px-2 text-xs">
                      <MoneyText cents={t.amountCents} />
                    </td>
                    <td className="py-2 px-2 text-xs">
                      <StatusBadge status={t.status} family={TXN_FAMILY[t.status]} />
                      {t.matchRule && <div className="text-[10px] text-[#71849A] mt-0.5">{MATCH_RULE_TEXT[t.matchRule] ?? t.matchRule}</div>}
                      {suggestedLot && <div className="text-[10px] text-[#8A5A00] mt-0.5">Suggested: {lotText(suggestedLot)}</div>}
                    </td>
                    {canEdit && (
                    <td className="py-2 px-2 text-xs">
                      {open && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {t.amountCents > 0 && (
                            <select aria-label="Match to" className={input + ' w-56'} value={pick} onChange={(e) => setChoice((c) => ({ ...c, [t.id]: e.target.value }))}>
                              <option value="">{suggestedLot ? `Suggested lot (${lotText(suggestedLot)})` : 'Match to…'}</option>
                              {booked.length > 0 && (
                                <optgroup label="Booked receipt (nothing new recorded)">
                                  {booked.map((r) => (
                                    <option key={r.id} value={`payment:${r.id}`}>
                                      {r.lotNumber ? `Lot ${r.lotNumber}` : 'No lot'} · {r.receivedAt.slice(0, 10)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              <optgroup label="Lot (booked receipt if one, else a new receipt)">
                                {lots.map((l) => (
                                  <option key={l.id} value={`lot:${l.id}`}>
                                    {lotText(l)}
                                  </option>
                                ))}
                              </optgroup>
                            </select>
                          )}
                          {t.amountCents > 0 && (
                            <button
                              type="button"
                              className={small}
                              disabled={working === t.id || (!pick && !suggestedLot)}
                              onClick={() =>
                                void act(
                                  t.id,
                                  () => matchTransaction(t.id, pick.startsWith('payment:') ? { paymentId: pick.slice(8) } : pick.startsWith('lot:') ? { lotId: pick.slice(4) } : {}),
                                  'The line could not be matched.',
                                )
                              }
                            >
                              Match
                            </button>
                          )}
                          <button
                            type="button"
                            className={small}
                            disabled={working === t.id}
                            onClick={() => {
                              const reason = window.prompt('Why is this line excluded from matching? (optional)') ?? null;
                              if (reason === null) return;
                              void act(t.id, () => excludeTransaction(t.id, reason), 'The line could not be excluded.');
                            }}
                          >
                            Exclude
                          </button>
                        </div>
                      )}
                    </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canEdit && (
      <div className="flex flex-wrap items-end gap-2 pt-3 border-t border-[#F0F5FA]">
        <div>
          <label htmlFor="bk-month" className={label}>
            Reconcile month
          </label>
          <input id="bk-month" type="month" className={input} value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
        <button
          type="button"
          className={secondary}
          disabled={working === 'rec' || !month}
          onClick={() =>
            void act(
              'rec',
              async () => setRec(await reconcileMonth(accountId, month)),
              'The month could not be reconciled.',
            )
          }
        >
          Reconcile
        </button>
        {rec && (
          <p className="text-xs text-[#102747]" role="status">
            {rec.period.slice(0, 7)}: bank <MoneyText cents={rec.bankMovementCents ?? 0} />, ledger <MoneyText cents={rec.ledgerMovementCents} />, outstanding deposits <MoneyText cents={rec.outstandingDepositsCents} />, difference{' '}
            <MoneyText cents={rec.differenceCents ?? 0} />, {rec.openLines ?? 0} open line{rec.openLines === 1 ? '' : 's'} · <strong>{rec.status}</strong>
          </p>
        )}
      </div>
      )}
    </div>
  );
};
