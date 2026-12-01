import { apiGet, apiSend } from './vertexApi';
import type { Money, Receipt } from './strataFinanceApi';

/**
 * Strata finance writes (FE-04). Every money-moving POST carries an Idempotency-Key: the caller keeps one key per
 * attempt (newIdempotencyKey) and re-sends the same key when the answer was lost, so a retry never posts twice.
 */

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/**
 * Dollars typed by a person ("1,234.5", "$12", "0.07") to whole cents, with no floating point. null when it is not a
 * positive amount with at most two decimals.
 */
export function centsFromText(text: string): number | null {
  const t = text.trim().replace(/^\$/, '').replace(/,/g, '');
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents > 0 && Number.isSafeInteger(cents) ? cents : null;
}

// ---- Lots (receipt and match pickers) ----------------------------------------------------------------------------------

export interface LotOption {
  id: string;
  lotNumber: string;
  unitLabel: string | null;
  crn: string | null;
}

export async function fetchLotOptions(schemeId: string): Promise<LotOption[]> {
  const out: LotOption[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const r = await apiGet<{ data?: Array<{ id: string; lotNumber: string | number; unitLabel?: string | null; crn?: string | null }>; nextCursor?: string | null }>(`/strata/schemes/${schemeId}/lots`, { limit: '100', cursor });
    for (const l of r.data ?? []) out.push({ id: l.id, lotNumber: String(l.lotNumber), unitLabel: l.unitLabel ?? null, crn: l.crn ?? null });
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return out.sort((a, b) => a.lotNumber.localeCompare(b.lotNumber, undefined, { numeric: true }));
}

export const lotText = (l: LotOption) => `Lot ${l.lotNumber}${l.unitLabel ? ` · ${l.unitLabel}` : ''}`;

// ---- Receipts (POST /strata/payments, strata.payment.create) ---------------------------------------------------------

export type ManualMethod = 'manual' | 'bank_transfer' | 'bpay_like';

export interface RecordedReceipt {
  id: string;
  amount: Money;
  allocations: Array<{ chargeId: string; amount: Money }>;
  credit: Money;
  status: string;
}

export function recordReceipt(input: { schemeId: string; lotId: string; amountCents: number; receivedAt: string; method: ManualMethod }, idempotencyKey: string): Promise<RecordedReceipt> {
  return apiSend<RecordedReceipt>('POST', '/strata/payments', { schemeId: input.schemeId, lotId: input.lotId, amount: { amountCents: input.amountCents }, receivedAt: input.receivedAt, method: input.method }, { idempotencyKey });
}

// ---- Levies (strata.levy.issue) ------------------------------------------------------------------------------------------

export interface LevySchedule {
  id: string;
  status: string;
  type: string;
  instalments: Array<{ instalment: number; dueDate: string; fund: string; total: Money }>;
}

export async function fetchLevySchedules(schemeId: string): Promise<LevySchedule[]> {
  return (await apiGet<{ data?: LevySchedule[] }>(`/strata/schemes/${schemeId}/levy-schedules`)).data ?? [];
}

/** One option per due date of the scheme's active schedules, with the admin + capital works total due that day. */
export function dueDateOptions(schedules: LevySchedule[]): Array<{ dueDate: string; totalCents: number; currency: string }> {
  const byDate = new Map<string, { dueDate: string; totalCents: number; currency: string }>();
  for (const s of schedules) {
    if (s.status !== 'active') continue;
    for (const i of s.instalments) {
      const cur = byDate.get(i.dueDate) ?? { dueDate: i.dueDate, totalCents: 0, currency: i.total.currency };
      cur.totalCents += i.total.amountCents;
      byDate.set(i.dueDate, cur);
    }
  }
  return [...byDate.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** 201 when the run was raised now, 200 when it already existed (the API returns the same run). */
export function runLevy(schemeId: string, periodDueDate: string, idempotencyKey: string): Promise<{ id: string; status: string; stats: Record<string, number> | null }> {
  return apiSend('POST', `/strata/schemes/${schemeId}/levy-runs`, { periodDueDate }, { idempotencyKey });
}

// ---- Journals (strata.journal.post) --------------------------------------------------------------------------------------

export interface GlAccount {
  id: string;
  code: string;
  name: string;
  type: string;
  fund: string | null;
}

export async function fetchGlAccounts(schemeId: string): Promise<GlAccount[]> {
  return (await apiGet<{ data?: GlAccount[] }>(`/strata/schemes/${schemeId}/gl-accounts`)).data ?? [];
}

/** Lot receivables move only with charges, receipts, owner credit and reversals (the API refuses them in a journal). */
export const RECEIVABLE_CODES = new Set(['1200', '1210']);

export interface JournalLineDraft {
  accountCode: string;
  debit: string;
  credit: string;
}

/** The lines as the API wants them, or the problems a person must fix first. */
export function journalLines(lines: JournalLineDraft[]): { lines: Array<{ accountCode: string; debitCents?: number; creditCents?: number }>; problems: string[]; debitCents: number; creditCents: number } {
  const problems: string[] = [];
  const out: Array<{ accountCode: string; debitCents?: number; creditCents?: number }> = [];
  let debitCents = 0;
  let creditCents = 0;
  lines.forEach((l, i) => {
    const row = `Line ${i + 1}`;
    if (!l.accountCode && !l.debit.trim() && !l.credit.trim()) return;
    if (!l.accountCode) problems.push(`${row}: choose an account.`);
    if (RECEIVABLE_CODES.has(l.accountCode)) problems.push(`${row}: account ${l.accountCode} moves only with charges and receipts.`);
    const d = l.debit.trim() ? centsFromText(l.debit) : null;
    const c = l.credit.trim() ? centsFromText(l.credit) : null;
    if (l.debit.trim() && d === null) problems.push(`${row}: the debit is not an amount.`);
    if (l.credit.trim() && c === null) problems.push(`${row}: the credit is not an amount.`);
    if ((d === null) === (c === null)) {
      if (d !== null) problems.push(`${row}: enter a debit or a credit, not both.`);
      else if (!l.debit.trim() && !l.credit.trim()) problems.push(`${row}: enter a debit or a credit.`);
      return;
    }
    if (d !== null) debitCents += d;
    if (c !== null) creditCents += c;
    out.push({ accountCode: l.accountCode, ...(d !== null ? { debitCents: d } : { creditCents: c! }) });
  });
  if (out.length < 2) problems.push('A journal needs at least two lines.');
  if (debitCents !== creditCents) problems.push('Debits and credits must be equal.');
  return { lines: out, problems, debitCents, creditCents };
}

export function postJournal(input: { schemeId: string; entryDate: string; memo: string; lines: Array<{ accountCode: string; debitCents?: number; creditCents?: number }> }, idempotencyKey: string): Promise<{ id: string }> {
  return apiSend('POST', '/strata/journals', input, { idempotencyKey });
}

export function reverseJournal(entryId: string, input: { date: string; memo?: string }, idempotencyKey: string): Promise<{ id: string; reversalOf: string }> {
  return apiSend('POST', `/strata/journals/${entryId}/reverse`, input, { idempotencyKey });
}

// ---- Bank (strata.bank.reconcile) ----------------------------------------------------------------------------------------

export interface BankTxn {
  id: string;
  date: string;
  amountCents: number;
  description: string | null;
  reference: string | null;
  bankRef: string | null;
  status: 'unmatched' | 'suggested' | 'matched' | 'excluded';
  matchedType: string | null;
  matchedId: string | null;
  matchRule: string | null;
}

export async function fetchBankTransactions(accountId: string, status?: BankTxn['status']): Promise<BankTxn[]> {
  return (await apiGet<{ data?: BankTxn[] }>(`/strata/bank-accounts/${accountId}/transactions`, { status })).data ?? [];
}

export interface ImportResult {
  statementId: string;
  statementDate: string;
  lines: number;
  openingCents: number;
  closingCents: number;
  gap: { previousClosingCents: number; openingCents: number } | null;
  matched: number;
  suggested: number;
  unmatched: number;
}

/** A repeated file is refused by the API (409 DUPLICATE_STATEMENT), so a retry cannot import twice. */
export function importStatement(accountId: string, content: string): Promise<ImportResult> {
  return apiSend('POST', `/strata/bank-accounts/${accountId}/statements`, { format: 'csv', content });
}

export function matchTransaction(txnId: string, target: { lotId: string } | { paymentId: string } | Record<string, never>): Promise<BankTxn> {
  return apiSend('POST', `/strata/bank-transactions/${txnId}/match`, target);
}

export function excludeTransaction(txnId: string, reason: string): Promise<BankTxn> {
  return apiSend('POST', `/strata/bank-transactions/${txnId}/exclude`, reason.trim() ? { reason: reason.trim() } : {});
}

export interface ReconcileResult {
  id: string;
  period: string;
  status: string;
  statementBalanceCents: number;
  ledgerMovementCents: number;
  outstandingDepositsCents: number;
  bankMovementCents?: number;
  openLines?: number;
  differenceCents?: number;
  periodClosed?: boolean;
}

export function reconcileMonth(accountId: string, month: string): Promise<ReconcileResult> {
  return apiSend('POST', `/strata/bank-accounts/${accountId}/reconciliations`, { period: month });
}

export function lockReconciliation(id: string): Promise<ReconcileResult> {
  return apiSend('POST', `/strata/reconciliations/${id}/lock`, {});
}

/** Receipts booked but not yet seen on the bank, with this amount: the ones a credit line may be matched to. */
export function openReceiptsFor(receipts: Receipt[], amountCents: number): Receipt[] {
  return receipts.filter((r) => r.status === 'succeeded' && r.amount.amountCents === amountCents);
}

export const MATCH_RULE_TEXT: Record<string, string> = {
  provider_ref: 'Pay link reference',
  crn: 'CRN (new receipt)',
  existing_receipt: 'Booked receipt',
  bank_fee: 'Bank fee',
  crn_transposed: 'Near-miss CRN',
  manual: 'By hand (new receipt)',
  manual_receipt: 'By hand (booked receipt)',
  suggestion_confirmed: 'Suggestion confirmed',
  excluded: 'Excluded',
};
