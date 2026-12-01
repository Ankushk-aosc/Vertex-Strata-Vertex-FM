/**
 * Bank statement import, auto-match and reconciliation lock (VX-024; TRUST_ACCOUNTING.md "Bank reconciliation",
 * EV-042, EV-051). The matching algorithm is UNKNOWN (U-25); this PROPOSED order follows the doc:
 *   1. provider_ref  — the bank reference equals a recorded provider payment ref → matched to that payment;
 *   2. crn           — a valid lot CRN (Luhn) in the reference, credit line → receipt to that lot (matched);
 *   3. bank_fee      — a debit whose description names a fee → DR 5900 / CR 1000 (matched);
 *   4. suggested     — a reference one transposition away from a lot's CRN (fails Luhn) → suggested to that lot;
 *   otherwise unmatched. Staff confirm suggestions (match), match by hand, or exclude.
 * FIX-09: a credit for a lot first looks for a receipt already booked for that lot and not yet seen on the bank
 * (status succeeded, same amount, received up to 30 days before or 7 days after the bank date; the oldest first). If
 * there is one, the line is matched to it (rule existing_receipt) and no second receipt is recorded; only otherwise is
 * a new receipt recorded. A manual match can also name the receipt (paymentId). The window is a default used, not
 * signed off. Every line needs a Transaction Id, unique within the statement (422 otherwise, never a 500).
 * Reconciliation (movement basis): difference = statement movement − (GL 1000 movement − receipts not yet seen on the
 * bank). It balances only with difference 0 and no unmatched/suggested lines; locking then closes the period, so
 * further postings to it are rejected (FT-ST-11, SM-28).
 * CSV format: Date,Description,Reference,Amount,Balance,Transaction Id (mock-bank, apps/mocks/src/bank.ts).
 */
import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { isValidCrn } from '../domain/receivables';
import { LedgerService, periodOf } from '../ledger/ledger.service';
import { FinanceService } from './finance.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const n = (v: unknown) => Number(v ?? 0);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export interface ParsedLine {
  date: string;
  description: string;
  reference: string;
  amountCents: number;
  balanceCents: number;
  bankRef: string;
}

/** Parses the mock-bank CSV (RFC 4180 quoting). Amounts like "-12.50" become cents. */
export function parseStatementCsv(csv: string): ParsedLine[] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]!;
    if (quoted) {
      if (ch === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csv[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...data] = rows;
  if (!header || header.map((h) => h.trim().toLowerCase()).join(',') !== 'date,description,reference,amount,balance,transaction id') {
    throw Errors.validation([{ path: '/content', code: 'UNSUPPORTED_FORMAT', message: 'expected the header Date,Description,Reference,Amount,Balance,Transaction Id' }]);
  }
  const cents = (s: string, i: number, col: string) => {
    if (!/^-?\d+(\.\d{1,2})?$/.test(s.trim())) throw Errors.validation([{ path: `/content/${i + 2}/${col}`, code: 'INVALID_AMOUNT', message: `not an amount: ${s}` }]);
    const neg = s.trim().startsWith('-');
    const [w, f = ''] = s.trim().replace('-', '').split('.');
    return (neg ? -1 : 1) * (Number(w) * 100 + Number(f.padEnd(2, '0')));
  };
  const seen = new Set<string>();
  return data.map((r, i) => {
    if (r.length !== 6 || !/^\d{4}-\d{2}-\d{2}$/.test(r[0]!)) throw Errors.validation([{ path: `/content/${i + 2}`, code: 'INVALID_LINE', message: 'expected 6 columns starting with a YYYY-MM-DD date' }]);
    const bankRef = r[5]!.trim();
    if (!bankRef) throw Errors.validation([{ path: `/content/${i + 2}/transactionId`, code: 'REQUIRED', message: 'every line needs a Transaction Id' }]);
    if (seen.has(bankRef)) throw Errors.validation([{ path: `/content/${i + 2}/transactionId`, code: 'DUPLICATE_IN_FILE', message: `Transaction Id ${bankRef} appears more than once in the file` }]);
    seen.add(bankRef);
    return { date: r[0]!, description: r[1]!, reference: r[2]!.trim(), amountCents: cents(r[3]!, i, 'amount'), balanceCents: cents(r[4]!, i, 'balance'), bankRef };
  });
}

/** CRNs one adjacent transposition away from `ref` (the usual keying error). */
function transpositions(ref: string) {
  const out: string[] = [];
  for (let i = 0; i < ref.length - 1; i++) out.push(ref.slice(0, i) + ref[i + 1] + ref[i] + ref.slice(i + 2));
  return out;
}

export const txnDto = (t: Row) => ({ id: t.id, date: isoDate(t.txn_date), amountCents: n(t.amount_cents), description: t.description, reference: t.reference, bankRef: t.bank_ref, status: t.status, matchedType: t.matched_type, matchedId: t.matched_id, matchRule: t.match_rule });

@Injectable()
export class BankService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly finance: FinanceService,
    private readonly ledger: LedgerService,
    private readonly changes: ChangeRecorder,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private async account(id: string) {
    const a = await this.tx.selectFrom('strata.bank_accounts').select(['id', 'scheme_id', 'account_last4']).where('id', '=', id).executeTakeFirst();
    if (!a) throw Errors.notFound();
    await this.finance.scheme(a.scheme_id as string, 'strata.bank.reconcile');
    return a as Row;
  }

  async accounts(schemeId: string) {
    await this.finance.scheme(schemeId, 'strata.bank.reconcile');
    const rows = await this.tx.selectFrom('strata.bank_accounts').select(['id', 'bank', 'bsb', 'account_last4']).where('scheme_id', '=', schemeId).execute();
    return rows.map((r) => ({ id: r.id, bank: r.bank, bsb: r.bsb, accountLast4: r.account_last4 }));
  }

  async importStatement(bankAccountId: string, input: { content: string; statementDate?: string }) {
    const account = await this.account(bankAccountId);
    const lines = parseStatementCsv(input.content);
    if (!lines.length) throw Errors.validation([{ path: '/content', code: 'EMPTY', message: 'the statement has no lines' }]);
    const sha = createHash('sha256').update(input.content).digest('hex');
    const dup = await this.tx.selectFrom('strata.bank_statements').select('id').where('bank_account_id', '=', bankAccountId).where('file_sha256', '=', sha).executeTakeFirst();
    if (dup) throw new AppError(409, 'DUPLICATE_STATEMENT', { detail: 'This statement file was already imported' });
    const known = await this.tx.selectFrom('strata.bank_transactions').select('bank_ref').where('bank_account_id', '=', bankAccountId).where('bank_ref', 'in', lines.map((l) => l.bankRef)).execute();
    if (known.length) throw new AppError(409, 'DUPLICATE_TRANSACTIONS', { detail: `${known.length} transaction(s) are already imported`, extensions: { bankRefs: known.map((k) => k.bank_ref) } });
    const opening = lines[0]!.balanceCents - lines[0]!.amountCents;
    const closing = lines.at(-1)!.balanceCents;
    // Running balance check: every line's balance = previous + amount.
    let bal = opening;
    for (const [i, l] of lines.entries()) {
      bal += l.amountCents;
      if (bal !== l.balanceCents) throw Errors.validation([{ path: `/content/${i + 2}/balance`, code: 'BALANCE_MISMATCH', message: `running balance ${bal} ≠ ${l.balanceCents}` }]);
    }
    const prev = await this.tx.selectFrom('strata.bank_statements').select(['closing_cents', 'statement_date']).where('bank_account_id', '=', bankAccountId).orderBy('statement_date', 'desc').executeTakeFirst();
    const gap = prev && n(prev.closing_cents) !== opening ? { previousClosingCents: n(prev.closing_cents), openingCents: opening } : null;
    const statementId = randomUUID();
    const statementDate = input.statementDate ?? lines.at(-1)!.date;
    await this.tx.insertInto('strata.bank_statements').values({ id: statementId, tenant_id: this.tenantTx.currentTenantId(), bank_account_id: bankAccountId, statement_date: statementDate, opening_cents: opening, closing_cents: closing, source: 'csv', file_sha256: sha }).execute();
    const ids: string[] = [];
    for (const l of lines) {
      const id = randomUUID();
      ids.push(id);
      await this.tx.insertInto('strata.bank_transactions').values({ id, tenant_id: this.tenantTx.currentTenantId(), statement_id: statementId, bank_account_id: bankAccountId, txn_date: l.date, amount_cents: l.amountCents, description: l.description, reference: l.reference, bank_ref: l.bankRef }).execute();
    }
    const summary = { matched: 0, suggested: 0, unmatched: 0 };
    for (const id of ids) summary[await this.autoMatch(id, account.scheme_id)] += 1;
    await this.changes.record(this.tx, { action: 'strata.bank_statement.imported', entityType: 'bank_statement', entityId: statementId, after: { lines: lines.length, ...summary } }, { type: 'strata.bank_statement.imported', subject: { type: 'bank_statement', id: statementId }, data: { statementId, bankAccountId, lines: lines.length, ...summary } });
    return { statementId, statementDate, lines: lines.length, openingCents: opening, closingCents: closing, gap, ...summary };
  }

  private async autoMatch(txnId: string, schemeId: string): Promise<'matched' | 'suggested' | 'unmatched'> {
    const t = (await this.tx.selectFrom('strata.bank_transactions').selectAll().where('id', '=', txnId).executeTakeFirstOrThrow()) as Row;
    const amount = n(t.amount_cents);
    const set = (status: string, rule: string | null, type: string | null, id: string | null) => this.tx.updateTable('strata.bank_transactions').set({ status, match_rule: rule, matched_type: type, matched_id: id }).where('id', '=', txnId).execute();
    // 1. provider payment reference
    if (t.bank_ref || t.reference) {
      const p = await this.tx.selectFrom('strata.payments').select(['id']).where('scheme_id', '=', schemeId).where('provider_ref', 'in', [t.bank_ref, t.reference].filter(Boolean)).where('status', '=', 'succeeded').executeTakeFirst();
      if (p) {
        await this.tx.updateTable('strata.payments').set({ status: 'reconciled' }).where('id', '=', p.id as string).execute();
        await set('matched', 'provider_ref', 'payment', p.id as string);
        return 'matched';
      }
    }
    const ref = String(t.reference ?? '').replace(/\s/g, '');
    // 2. CRN on a credit
    if (amount > 0 && /^\d{6,}$/.test(ref) && isValidCrn(ref)) {
      const lot = await this.tx.selectFrom('strata.lots').select(['id']).where('scheme_id', '=', schemeId).where('crn', '=', ref).where('deleted_at', 'is', null).executeTakeFirst();
      if (lot) {
        const existing = await this.bookedReceipt(schemeId, lot.id as string, amount, isoDate(t.txn_date));
        if (existing) {
          await this.tx.updateTable('strata.payments').set({ status: 'reconciled' }).where('id', '=', existing).execute();
          await set('matched', 'existing_receipt', 'payment', existing);
          return 'matched';
        }
        const r = await this.finance.receive({ schemeId, lotId: lot.id as string, amountCents: amount, receivedAt: isoDate(t.txn_date), method: 'bpay_like', provider: 'bank', providerRef: t.bank_ref });
        await this.tx.updateTable('strata.payments').set({ status: 'reconciled' }).where('id', '=', r.payment.id).execute();
        await set('matched', 'crn', 'payment', r.payment.id);
        return 'matched';
      }
    }
    // 3. bank fee
    if (amount < 0 && /\bfees?\b/i.test(String(t.description ?? ''))) {
      const je = await this.ledger.bankFee({ schemeId, amountCents: -amount, date: isoDate(t.txn_date), bankTransactionId: txnId, memo: String(t.description) });
      await set('matched', 'bank_fee', 'journal_entry', je);
      return 'matched';
    }
    // 4. near-miss CRN → suggestion
    if (amount > 0 && /^\d{6,}$/.test(ref)) {
      const lot = await this.tx.selectFrom('strata.lots').select(['id']).where('scheme_id', '=', schemeId).where('crn', 'in', transpositions(ref)).where('deleted_at', 'is', null).executeTakeFirst();
      if (lot) {
        await set('suggested', 'crn_transposed', 'lot', lot.id as string);
        return 'suggested';
      }
    }
    return 'unmatched';
  }

  /**
   * FIX-09: a receipt already booked for the lot that the bank has not shown yet — same amount, status succeeded,
   * received from 30 days before to 7 days after the bank date — oldest first, row-locked so two imports cannot both
   * take it. Null when there is none.
   */
  private async bookedReceipt(schemeId: string, lotId: string, amountCents: number, bankDate: string): Promise<string | null> {
    const p = await this.tx
      .selectFrom('strata.payments')
      .select('id')
      .where('scheme_id', '=', schemeId)
      .where('lot_id', '=', lotId)
      .where('amount_cents', '=', amountCents)
      .where('status', '=', 'succeeded')
      .where(sql<boolean>`received_at >= ${bankDate}::date - interval '30 days'`)
      .where(sql<boolean>`received_at < ${bankDate}::date + interval '8 days'`)
      .orderBy('received_at')
      .orderBy('id')
      .limit(1)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst();
    return (p?.id as string | undefined) ?? null;
  }

  async transactions(bankAccountId: string, status?: string) {
    await this.account(bankAccountId);
    let q = this.tx.selectFrom('strata.bank_transactions').selectAll().where('bank_account_id', '=', bankAccountId);
    if (status) q = q.where('status', '=', status);
    return (await q.orderBy('txn_date').orderBy('bank_ref').execute()).map(txnDto);
  }

  private async txn(id: string) {
    const t = await this.tx.selectFrom('strata.bank_transactions').selectAll().where('id', '=', id).executeTakeFirst();
    if (!t) throw Errors.notFound();
    const a = await this.account(t.bank_account_id as string);
    return { t: t as Row, schemeId: a.scheme_id as string };
  }

  private async assertOpenPeriod(schemeId: string, date: string) {
    const p = await this.tx.selectFrom('strata.periods').select('status').where('scheme_id', '=', schemeId).where('month', '=', periodOf(date)).executeTakeFirst();
    if (p?.status === 'closed') throw new AppError(409, 'PERIOD_CLOSED', { detail: 'The period is closed and reconciled' });
  }

  /**
   * Confirms a suggestion or matches a credit by hand. With paymentId: matches the line to that receipt (same scheme,
   * same amount, not yet seen on the bank) and records nothing new. With a lot (given, or the suggestion's): matches
   * the receipt already booked for that lot if there is one (FIX-09), otherwise records the receipt for that lot.
   */
  async match(id: string, input: { lotId?: string; paymentId?: string }) {
    const { t, schemeId } = await this.txn(id);
    if (t.status === 'matched' || t.status === 'excluded') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The transaction is already ${t.status}` });
    await this.assertOpenPeriod(schemeId, isoDate(t.txn_date));
    const amount = n(t.amount_cents);
    if (amount <= 0) throw Errors.validation([{ path: input.paymentId ? '/paymentId' : '/lotId', code: 'NOT_A_CREDIT', message: 'only credits can be matched to a receipt' }]);
    let paymentId: string;
    let lotId: string | null;
    let rule: string;
    if (input.paymentId) {
      const p = await this.tx.selectFrom('strata.payments').select(['id', 'lot_id', 'amount_cents', 'status']).where('id', '=', input.paymentId).where('scheme_id', '=', schemeId).forUpdate().executeTakeFirst();
      if (!p) throw Errors.validation([{ path: '/paymentId', code: 'NOT_FOUND', message: 'receipt not found in this scheme' }]);
      if (p.status !== 'succeeded') throw Errors.validation([{ path: '/paymentId', code: 'NOT_OPEN', message: `the receipt is ${p.status}; only a receipt not yet seen on the bank can be matched` }]);
      if (n(p.amount_cents) !== amount) throw Errors.validation([{ path: '/paymentId', code: 'AMOUNT_MISMATCH', message: `the receipt is ${n(p.amount_cents)} c and the bank line ${amount} c` }]);
      paymentId = p.id as string;
      lotId = (p.lot_id as string | null) ?? null;
      rule = 'manual_receipt';
    } else {
      const lot = input.lotId ?? (t.status === 'suggested' && t.matched_type === 'lot' ? (t.matched_id as string) : undefined);
      if (!lot) throw Errors.validation([{ path: '/lotId', code: 'REQUIRED', message: 'give the lot this credit belongs to, or the receipt (paymentId)' }]);
      lotId = lot;
      const existing = await this.bookedReceipt(schemeId, lot, amount, isoDate(t.txn_date));
      if (existing) {
        paymentId = existing;
        rule = 'existing_receipt';
      } else {
        const r = await this.finance.receive({ schemeId, lotId: lot, amountCents: amount, receivedAt: isoDate(t.txn_date), method: 'bank_transfer', provider: 'bank', providerRef: t.bank_ref });
        paymentId = r.payment.id as string;
        rule = input.lotId ? 'manual' : 'suggestion_confirmed';
      }
    }
    await this.tx.updateTable('strata.payments').set({ status: 'reconciled' }).where('id', '=', paymentId).execute();
    await this.tx.updateTable('strata.bank_transactions').set({ status: 'matched', match_rule: rule, matched_type: 'payment', matched_id: paymentId }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'strata.bank_transaction.matched', entityType: 'bank_transaction', entityId: id, after: { lotId, paymentId, rule } }, { type: 'strata.bank_transaction.matched', subject: { type: 'bank_transaction', id }, data: { bankTransactionId: id, lotId, paymentId } });
    return txnDto((await this.tx.selectFrom('strata.bank_transactions').selectAll().where('id', '=', id).executeTakeFirstOrThrow()) as Row);
  }

  async exclude(id: string, reason?: string) {
    const { t, schemeId } = await this.txn(id);
    if (t.status === 'matched' || t.status === 'excluded') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The transaction is already ${t.status}` });
    await this.assertOpenPeriod(schemeId, isoDate(t.txn_date));
    await this.tx.updateTable('strata.bank_transactions').set({ status: 'excluded', match_rule: 'excluded' }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'strata.bank_transaction.excluded', entityType: 'bank_transaction', entityId: id, after: { reason: reason ?? null } }, { type: 'strata.bank_transaction.excluded', subject: { type: 'bank_transaction', id }, data: { bankTransactionId: id, reason: reason ?? null } });
    return txnDto({ ...t, status: 'excluded', match_rule: 'excluded' });
  }

  /** Builds (or refreshes) the reconciliation for a month. */
  async reconcile(bankAccountId: string, period: string) {
    const account = await this.account(bankAccountId);
    const month = periodOf(period);
    const end = sql<string>`(${month}::date + interval '1 month')::date`;
    const existing = await this.tx.selectFrom('strata.reconciliations').selectAll().where('bank_account_id', '=', bankAccountId).where('period', '=', month).executeTakeFirst();
    if (existing?.status === 'locked') return this.recDto(existing as Row, null);
    const bank = await this.tx.selectFrom('strata.bank_transactions').select([sql<string>`coalesce(sum(amount_cents), 0)`.as('m'), sql<number>`count(*) FILTER (WHERE status IN ('unmatched','suggested'))::int`.as('open'), sql<string>`coalesce(sum(amount_cents) FILTER (WHERE status = 'excluded'), 0)`.as('ex')]).where('bank_account_id', '=', bankAccountId).where('txn_date', '>=', month).where(sql<boolean>`txn_date < ${end}`).executeTakeFirstOrThrow();
    const closing = await this.tx.selectFrom('strata.bank_statements').select('closing_cents').where('bank_account_id', '=', bankAccountId).where('statement_date', '>=', month).where(sql<boolean>`statement_date < ${end}`).orderBy('statement_date', 'desc').executeTakeFirst();
    const gl = await this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.journal_entries as e', 'e.id', 'l.journal_entry_id')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .select(sql<string>`coalesce(sum(l.debit_cents - l.credit_cents), 0)`.as('m'))
      .where('l.scheme_id', '=', account.scheme_id)
      .where('a.code', '=', '1000')
      .where('e.entry_date', '>=', month)
      .where(sql<boolean>`e.entry_date < ${end}`)
      .executeTakeFirstOrThrow();
    // Receipts booked but not yet seen on the bank (e.g. manual receipts awaiting the deposit).
    const outstanding = await this.tx.selectFrom('strata.payments').select(sql<string>`coalesce(sum(amount_cents), 0)`.as('o')).where('scheme_id', '=', account.scheme_id).where('status', '=', 'succeeded').where('received_at', '>=', month).where(sql<boolean>`received_at < ${end}`).executeTakeFirstOrThrow();
    const bankMovement = n(bank.m);
    const ledgerMovement = n(gl.m);
    const outstandingDeposits = n(outstanding.o);
    const difference = bankMovement - (ledgerMovement - outstandingDeposits);
    const status = difference === 0 && n(bank.open) === 0 ? 'balanced' : 'draft';
    const values = { statement_balance_cents: n(closing?.closing_cents), ledger_balance_cents: ledgerMovement, unpresented_cents: 0, outstanding_deposits_cents: outstandingDeposits, status };
    const row = existing
      ? await this.tx.updateTable('strata.reconciliations').set(values).where('id', '=', existing.id as string).returningAll().executeTakeFirstOrThrow()
      : await this.tx.insertInto('strata.reconciliations').values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), bank_account_id: bankAccountId, period: month, ...values }).returningAll().executeTakeFirstOrThrow();
    return this.recDto(row as Row, { bankMovementCents: bankMovement, openLines: n(bank.open), excludedCents: n(bank.ex), differenceCents: difference });
  }

  /** API-01: GET /strata/bank-accounts/{id}/reconciliations — the account's reconciliations, latest period first (read-only). */
  async reconciliations(bankAccountId: string) {
    await this.account(bankAccountId);
    const rows = await this.tx.selectFrom('strata.reconciliations').selectAll().where('bank_account_id', '=', bankAccountId).orderBy('period', 'desc').execute();
    return rows.map((r) => this.recDto(r as Row, null));
  }

  private recDto(r: Row, detail: { bankMovementCents: number; openLines: number; excludedCents: number; differenceCents: number } | null) {
    return { id: r.id, bankAccountId: r.bank_account_id, period: isoDate(r.period), status: r.status, statementBalanceCents: n(r.statement_balance_cents), ledgerMovementCents: n(r.ledger_balance_cents), outstandingDepositsCents: n(r.outstanding_deposits_cents), lockedAt: r.locked_at, ...(detail ?? {}) };
  }

  /** FT-ST-11: locks only when balanced; then closes the scheme's period (postings to it are rejected). */
  async lock(reconciliationId: string) {
    const r = await this.tx.selectFrom('strata.reconciliations').selectAll().where('id', '=', reconciliationId).executeTakeFirst();
    if (!r) throw Errors.notFound();
    const account = await this.account(r.bank_account_id as string);
    if (r.status === 'locked') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'The reconciliation is already locked' });
    const fresh = (await this.reconcile(r.bank_account_id as string, isoDate(r.period))) as { status: string; differenceCents?: number; openLines?: number };
    if (fresh.status !== 'balanced') throw new AppError(409, 'RECONCILIATION_NOT_BALANCED', { detail: `Difference ${fresh.differenceCents} c with ${fresh.openLines} open line(s); resolve them before locking`, extensions: { differenceCents: fresh.differenceCents, openLines: fresh.openLines } });
    await this.tx.updateTable('strata.reconciliations').set({ status: 'locked', locked_by: currentContext()?.principal?.actorId ?? null, locked_at: new Date() }).where('id', '=', reconciliationId).execute();
    const others = await this.tx.selectFrom('strata.bank_accounts as b').leftJoin('strata.reconciliations as x', (j) => j.onRef('x.bank_account_id', '=', 'b.id').on('x.period', '=', r.period)).select(['b.id', 'x.status']).where('b.scheme_id', '=', account.scheme_id).execute();
    const allLocked = others.every((o) => o.status === 'locked');
    const closed = allLocked ? await this.ledger.closePeriod(account.scheme_id as string, isoDate(r.period)) : null;
    await this.changes.record(this.tx, { action: 'strata.reconciliation.locked', entityType: 'reconciliation', entityId: reconciliationId, after: { status: 'locked' } }, { type: 'strata.reconciliation.locked', subject: { type: 'reconciliation', id: reconciliationId }, data: { reconciliationId, period: isoDate(r.period), periodClosed: !!closed } });
    return { ...(await this.reconcile(r.bank_account_id as string, isoDate(r.period))), periodClosed: !!closed };
  }
}
