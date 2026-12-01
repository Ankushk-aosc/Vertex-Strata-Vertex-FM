/**
 * Trust ledger (VX-022; docs/03-strata/TRUST_ACCOUNTING.md, BR-ST-12, SM-28). PROPOSED design: statutory trust rules
 * are UNKNOWN (G-05, D-06).
 *
 * - post(): one balanced journal entry (validated here and again by the deferred je_balanced DB trigger, FIN-03).
 * - Standard postings (TRUST_ACCOUNTING.md "Standard postings") are builders over post().
 * - reverse(): a new entry with debits and credits swapped, referencing the original (BR-ST-12, FIN-08).
 *   FIX-09: a reversal keeps the sub-ledgers in step with the GL, in the same transaction:
 *   - each charge on a reversed 1200/1210 line gets the line's amount back on (or off) its outstanding balance; the
 *     charge's own issuing entry (levy, penalty, sundry, fee) voids it, which needs it unpaid; a balance that would go
 *     below zero or above the charge amount is refused (409 CHARGE_HAS_ALLOCATIONS: reverse its receipts first);
 *   - a reversed receipt becomes 'reversed', and a bank line matched to it, or to the entry, goes back to unmatched
 *     (refused when that bank line is in a closed month);
 *   - supplier invoice and supplier payment entries are reversed through their own workflow, not here (409).
 *   Manual journals cannot post to the lot receivable accounts 1200/1210 (422): those move only with charges,
 *   receipts, owner credit and reversals, so a lot's ledger and its charges cannot drift apart.
 * - Periods are calendar months; a closed month rejects postings (je_period_open trigger, FIN-09). Closing needs a
 *   locked bank reconciliation for every trust account of the scheme for that month (SM-28).
 */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Principal, type Tx, currentContext } from '../../core/request-context';
import { GRANTS, type PermissionKey } from '../../auth/rbac/catalog.generated';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { ChangeRecorder } from '../../events/outbox.service';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { listPage } from '../../core/pagination';

/** GET /strata/schemes/{id}/journals (API-01). */
const JOURNAL_LIST: ListSpec = {
  filters: { sourceType: { column: 'e.source_type', type: 'text' }, period: { column: 'e.period', type: 'date' } },
  sortable: { postedAt: { column: 'e.posted_at', type: 'timestamptz' }, entryDate: { column: 'e.entry_date', type: 'date' } },
  defaultSort: '-postedAt',
  id: { column: 'e.id', type: 'uuid' },
};
const dateOnly = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d).slice(0, 10));

export type SourceType = 'levy' | 'penalty' | 'sundry' | 'fee' | 'discount' | 'receipt' | 'supplier_invoice' | 'supplier_payment' | 'bank_fee' | 'term_deposit' | 'manual' | 'reversal';

export interface LineInput {
  accountCode: string;
  fund?: 'admin' | 'capital_works';
  lotId?: string;
  debtorContactId?: string;
  supplierId?: string;
  chargeId?: string;
  debitCents?: number;
  creditCents?: number;
}

export interface EntryInput {
  schemeId: string;
  entryDate: string;
  sourceType: SourceType;
  sourceId?: string;
  memo?: string;
  lines: LineInput[];
  reversalOf?: string;
}

/** Accounts on which a lot's balance is kept: receivables (DR) and owner credits (CR). */
export const LOT_ACCOUNTS = ['1200', '1210', '2100'];
/** Receivable accounts whose lines carry a charge (FIX-09). */
export const RECEIVABLE_ACCOUNTS = ['1200', '1210'];
/** Entries that issue a charge: reversing one voids that charge. */
const CHARGE_SOURCES = new Set(['levy', 'penalty', 'sundry', 'fee']);
/** Entries reversed through their own workflow (invoice and payment batch), never by a journal reversal. */
const WORKFLOW_SOURCES = new Set(['supplier_invoice', 'supplier_payment', 'term_deposit']);

export const periodOf = (date: string) => `${date.slice(0, 7)}-01`;

const isCents = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

interface PgError {
  code?: string;
  message?: string;
}

@Injectable()
export class LedgerService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  /** Validates and writes one balanced entry. Returns the entry id. */
  async post(input: EntryInput): Promise<string> {
    const tx = this.tx;
    const tenantId = this.tenantTx.currentTenantId();
    const errors = input.lines.flatMap((l, i) => {
      const d = l.debitCents ?? 0;
      const c = l.creditCents ?? 0;
      if ((d === 0) === (c === 0) || (d !== 0 && !isCents(d)) || (c !== 0 && !isCents(c))) {
        return [{ path: `/lines/${i}`, code: 'INVALID_AMOUNT', message: 'exactly one of debitCents or creditCents must be a positive whole number of cents' }];
      }
      return [];
    });
    if (input.lines.length < 2) errors.push({ path: '/lines', code: 'TOO_FEW_LINES', message: 'a journal entry needs at least two lines' });
    if (errors.length) throw Errors.validation(errors);
    const debits = input.lines.reduce((s, l) => s + (l.debitCents ?? 0), 0);
    const credits = input.lines.reduce((s, l) => s + (l.creditCents ?? 0), 0);
    if (debits !== credits) throw new AppError(422, 'UNBALANCED_ENTRY', { detail: `Debits ${debits} c do not equal credits ${credits} c` });

    const scheme = await tx.selectFrom('strata.schemes').select('id').where('id', '=', input.schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
    const accounts = new Map(
      (await tx.selectFrom('strata.gl_accounts').select(['id', 'code']).where('scheme_id', '=', input.schemeId).execute()).map((a) => [a.code, a.id as string]),
    );
    const funds = new Map(
      (await tx.selectFrom('strata.funds').select(['id', 'type']).where('scheme_id', '=', input.schemeId).execute()).map((f) => [f.type, f.id as string]),
    );
    const lotIds = [...new Set(input.lines.map((l) => l.lotId).filter((x): x is string => !!x))];
    if (lotIds.length) {
      const found = await tx.selectFrom('strata.lots').select('id').where('scheme_id', '=', input.schemeId).where('id', 'in', lotIds).execute();
      if (found.length !== lotIds.length) throw Errors.validation([{ path: '/lines', code: 'LOT_NOT_IN_SCHEME', message: 'a line references a lot outside this scheme' }]);
    }
    const lineErrors = input.lines.flatMap((l, i) => (accounts.has(l.accountCode) ? [] : [{ path: `/lines/${i}/accountCode`, code: 'UNKNOWN_ACCOUNT', message: `account ${l.accountCode} is not in this scheme's chart` }]));
    if (lineErrors.length) throw Errors.validation(lineErrors);

    const period = periodOf(input.entryDate);
    await sql`INSERT INTO strata.periods (tenant_id, scheme_id, month) VALUES (${tenantId}, ${input.schemeId}, ${period}) ON CONFLICT DO NOTHING`.execute(tx);
    const closed = await tx.selectFrom('strata.periods').select('status').where('scheme_id', '=', input.schemeId).where('month', '=', period).executeTakeFirst();
    if (closed?.status === 'closed') throw new AppError(409, 'PERIOD_CLOSED', { detail: `The period ${period.slice(0, 7)} is closed; post a correction in an open period` });

    const id = randomUUID();
    const actor = currentContext()?.principal?.actorId;
    try {
      await tx
        .insertInto('strata.journal_entries')
        .values({ id, tenant_id: tenantId, scheme_id: input.schemeId, entry_date: input.entryDate, period, source_type: input.sourceType, source_id: input.sourceId ?? null, memo: input.memo ?? null, reversal_of: input.reversalOf ?? null, posted_by: actor ?? 'system' })
        .execute();
      const lineRows = input.lines.map((l) => ({
        tenant_id: tenantId,
        journal_entry_id: id,
        scheme_id: input.schemeId,
        account_id: accounts.get(l.accountCode)!,
        fund_id: l.fund ? funds.get(l.fund) ?? null : null,
        lot_id: l.lotId ?? null,
        debtor_contact_id: l.debtorContactId ?? null,
        supplier_id: l.supplierId ?? null,
        charge_id: l.chargeId ?? null,
        debit_cents: l.debitCents ?? 0,
        credit_cents: l.creditCents ?? 0,
      }));
      for (let i = 0; i < lineRows.length; i += 500) {
        await tx.insertInto('strata.ledger_lines').values(lineRows.slice(i, i + 500)).execute();
      }
    } catch (e) {
      const err = e as PgError;
      if (err.message?.includes('PERIOD_CLOSED')) throw new AppError(409, 'PERIOD_CLOSED', { detail: 'The period is closed' });
      throw e;
    }
    await this.changes.record(
      tx,
      { action: 'strata.journal.posted', entityType: 'journal_entry', entityId: id, after: { ...input, period } },
      { type: 'strata.journal.posted', subject: { type: 'journal_entry', id }, data: { schemeId: input.schemeId, journalEntryId: id, sourceType: input.sourceType, totalCents: debits, period } },
    );
    return id;
  }

  /**
   * POST /strata/journals: a manual entry. FIX-09: no line may touch the lot receivable accounts 1200/1210 (422
   * RECEIVABLE_ACCOUNT); receivables move with charges, receipts, owner credit and reversals only.
   */
  postManual(input: Omit<EntryInput, 'sourceType' | 'sourceId' | 'reversalOf'>): Promise<string> {
    const errors = input.lines.flatMap((l, i) =>
      RECEIVABLE_ACCOUNTS.includes(l.accountCode) ? [{ path: `/lines/${i}/accountCode`, code: 'RECEIVABLE_ACCOUNT', message: `account ${l.accountCode} moves only with charges, receipts, owner credit and reversals; raise a charge or record a receipt instead` }] : [],
    );
    if (errors.length) throw Errors.validation(errors);
    return this.post({ ...input, sourceType: 'manual' });
  }

  // ---------------------------------------------------------------- standard postings

  /** Levy issued: DR 1200 (lot) / CR 4000 (fund). */
  levy(p: { schemeId: string; lotId: string; fund: 'admin' | 'capital_works'; amountCents: number; date: string; chargeId?: string; memo?: string }) {
    return this.post({
      schemeId: p.schemeId, entryDate: p.date, sourceType: 'levy', sourceId: p.chargeId, memo: p.memo ?? `Levy – ${p.fund === 'admin' ? 'Admin' : 'Capital works'}`,
      lines: [
        { accountCode: '1200', lotId: p.lotId, fund: p.fund, chargeId: p.chargeId, debitCents: p.amountCents },
        { accountCode: '4000', fund: p.fund, chargeId: p.chargeId, creditCents: p.amountCents },
      ],
    });
  }

  /** Penalty: DR 1200 (lot) / CR 4100. */
  penalty(p: { schemeId: string; lotId: string; fund?: 'admin' | 'capital_works'; amountCents: number; date: string; chargeId?: string; memo?: string }) {
    return this.post({
      schemeId: p.schemeId, entryDate: p.date, sourceType: 'penalty', sourceId: p.chargeId, memo: p.memo ?? 'Penalty interest',
      lines: [
        { accountCode: '1200', lotId: p.lotId, fund: p.fund, chargeId: p.chargeId, debitCents: p.amountCents },
        { accountCode: '4100', fund: p.fund, chargeId: p.chargeId, creditCents: p.amountCents },
      ],
    });
  }

  /** Sundry charge: DR 1210 (debtor) / CR 4200. */
  sundry(p: { schemeId: string; lotId?: string; debtorContactId?: string; amountCents: number; date: string; chargeId?: string; memo?: string }) {
    return this.post({
      schemeId: p.schemeId, entryDate: p.date, sourceType: 'sundry', sourceId: p.chargeId, memo: p.memo ?? 'Sundry charge',
      lines: [
        { accountCode: '1210', lotId: p.lotId, debtorContactId: p.debtorContactId, chargeId: p.chargeId, debitCents: p.amountCents },
        { accountCode: '4200', chargeId: p.chargeId, creditCents: p.amountCents },
      ],
    });
  }

  /**
   * Receipt: DR 1000 / CR 1200 or 1210 per allocation (lot); any unallocated remainder CR 2100 (owner credit).
   */
  receipt(p: { schemeId: string; lotId: string; amountCents: number; date: string; paymentId?: string; allocations?: Array<{ amountCents: number; account?: '1200' | '1210'; fund?: 'admin' | 'capital_works'; chargeId?: string }>; memo?: string }) {
    const allocations = p.allocations ?? [];
    const allocated = allocations.reduce((s, a) => s + a.amountCents, 0);
    if (allocated > p.amountCents) throw Errors.validation([{ path: '/allocations', code: 'OVER_ALLOCATED', message: 'allocations exceed the receipt' }]);
    const lines: LineInput[] = [{ accountCode: '1000', debitCents: p.amountCents }];
    for (const a of allocations) lines.push({ accountCode: a.account ?? '1200', lotId: p.lotId, fund: a.fund, chargeId: a.chargeId, creditCents: a.amountCents });
    if (p.amountCents > allocated) lines.push({ accountCode: '2100', lotId: p.lotId, creditCents: p.amountCents - allocated });
    return this.post({ schemeId: p.schemeId, entryDate: p.date, sourceType: 'receipt', sourceId: p.paymentId, memo: p.memo ?? 'Receipt', lines });
  }

  /** Supplier invoice approved: DR 5xxx (fund) [+ DR 2200 GST] / CR 2000 (supplier). */
  supplierInvoice(p: { schemeId: string; supplierId: string; expenseCode: string; fund: 'admin' | 'capital_works'; netCents: number; gstCents?: number; date: string; invoiceId?: string; memo?: string }) {
    if (!/^5\d{3}$/.test(p.expenseCode)) throw Errors.validation([{ path: '/expenseCode', code: 'NOT_EXPENSE', message: 'must be a 5xxx expense account' }]);
    const gst = p.gstCents ?? 0;
    const lines: LineInput[] = [{ accountCode: p.expenseCode, fund: p.fund, supplierId: p.supplierId, debitCents: p.netCents }];
    if (gst > 0) lines.push({ accountCode: '2200', supplierId: p.supplierId, debitCents: gst });
    lines.push({ accountCode: '2000', supplierId: p.supplierId, creditCents: p.netCents + gst });
    return this.post({ schemeId: p.schemeId, entryDate: p.date, sourceType: 'supplier_invoice', sourceId: p.invoiceId, memo: p.memo ?? 'Supplier invoice', lines });
  }

  /** Supplier paid: DR 2000 (supplier) / CR 1000. */
  supplierPayment(p: { schemeId: string; supplierId: string; amountCents: number; date: string; batchId?: string; memo?: string }) {
    return this.post({
      schemeId: p.schemeId, entryDate: p.date, sourceType: 'supplier_payment', sourceId: p.batchId, memo: p.memo ?? 'Supplier payment',
      lines: [
        { accountCode: '2000', supplierId: p.supplierId, debitCents: p.amountCents },
        { accountCode: '1000', creditCents: p.amountCents },
      ],
    });
  }

  /** Bank fee from a statement: DR 5900 / CR 1000. */
  bankFee(p: { schemeId: string; amountCents: number; date: string; bankTransactionId?: string; memo?: string }) {
    return this.post({
      schemeId: p.schemeId, entryDate: p.date, sourceType: 'bank_fee', sourceId: p.bankTransactionId, memo: p.memo ?? 'Bank fee',
      lines: [
        { accountCode: '5900', debitCents: p.amountCents },
        { accountCode: '1000', creditCents: p.amountCents },
      ],
    });
  }

  // ---------------------------------------------------------------- reversal

  /**
   * POST /strata/journals/{id}/reverse. FIX-09: supplier invoice and supplier payment entries are corrected through
   * their invoice or payment batch (409 REVERSE_AT_SOURCE), so the invoice status and the ledger stay together.
   */
  async reverseByUser(entryId: string, date: string, memo?: string): Promise<string> {
    const entry = await this.tx.selectFrom('strata.journal_entries').select('source_type').where('id', '=', entryId).executeTakeFirst();
    if (!entry) throw Errors.notFound();
    if (WORKFLOW_SOURCES.has(entry.source_type as string)) {
      throw new AppError(409, 'REVERSE_AT_SOURCE', { detail: `A ${String(entry.source_type).replace('_', ' ')} entry is corrected through its invoice or payment batch, not by a journal reversal` });
    }
    return this.reverse(entryId, date, memo);
  }

  /** Posts the mirror image of an entry, dated `date` (must be in an open period), referencing the original. */
  async reverse(entryId: string, date: string, memo?: string): Promise<string> {
    const tx = this.tx;
    // Two reversals of one entry run one after the other, so both cannot pass the "already reversed" check (journal
    // entries are append-only, so the row itself cannot be locked; a transaction advisory lock on its id is used).
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`journal-reversal:${entryId}`}, 0))`.execute(tx);
    const entry = await tx.selectFrom('strata.journal_entries').selectAll().where('id', '=', entryId).executeTakeFirst();
    if (!entry) throw Errors.notFound();
    if (entry.reversal_of) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'A reversal cannot itself be reversed; post a new entry instead' });
    const already = await tx.selectFrom('strata.journal_entries').select('id').where('reversal_of', '=', entryId).executeTakeFirst();
    if (already) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'This entry has already been reversed' });
    const lines = await tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .leftJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .select(['a.code', 'f.type as fund', 'l.lot_id', 'l.debtor_contact_id', 'l.supplier_id', 'l.charge_id', 'l.debit_cents', 'l.credit_cents'])
      .where('l.journal_entry_id', '=', entryId)
      .orderBy('l.id')
      .execute();
    const reversalLines: LineInput[] = lines.map((l) => ({
      accountCode: l.code,
      fund: (l.fund as 'admin' | 'capital_works' | null) ?? undefined,
      lotId: l.lot_id ?? undefined,
      debtorContactId: l.debtor_contact_id ?? undefined,
      supplierId: l.supplier_id ?? undefined,
      chargeId: l.charge_id ?? undefined,
      debitCents: Number(l.credit_cents) || undefined,
      creditCents: Number(l.debit_cents) || undefined,
    }));
    const id = await this.post({
      schemeId: entry.scheme_id,
      entryDate: date,
      sourceType: 'reversal',
      sourceId: entryId,
      reversalOf: entryId,
      memo: memo ?? `Reversal of ${entry.memo ?? entry.source_type}`,
      lines: reversalLines,
    });
    await this.applyReversal(entry as Record<string, unknown>, reversalLines);
    return id;
  }

  /** FIX-09: moves the charges, receipt and bank lines of a reversed entry with it (see the header). */
  private async applyReversal(entry: Record<string, unknown>, reversalLines: LineInput[]) {
    const tx = this.tx;
    const delta = new Map<string, number>();
    for (const l of reversalLines) {
      if (!l.chargeId || !RECEIVABLE_ACCOUNTS.includes(l.accountCode)) continue;
      delta.set(l.chargeId, (delta.get(l.chargeId) ?? 0) + (l.debitCents ?? 0) - (l.creditCents ?? 0));
    }
    // An issuing entry (one charge, or a whole levy run) voids every charge it raised.
    const voids = CHARGE_SOURCES.has(entry.source_type as string);
    for (const [chargeId, d] of delta) {
      const c = await tx.selectFrom('strata.charges').select(['id', 'amount_cents', 'outstanding_cents', 'status']).where('id', '=', chargeId).forUpdate().executeTakeFirst();
      if (!c) continue;
      const amount = Number(c.amount_cents);
      const next = Number(c.outstanding_cents) + d;
      if (next < 0 || next > amount) {
        throw new AppError(409, 'CHARGE_HAS_ALLOCATIONS', {
          detail: next < 0 ? 'Part of this charge has been paid or credited; reverse those receipts first' : 'The reversal would raise the charge above its amount',
          extensions: { chargeId, outstandingCents: Number(c.outstanding_cents), changeCents: d },
        });
      }
      const status = voids ? 'void' : next === 0 ? 'paid' : next === amount ? 'issued' : 'part_paid';
      if (voids && next !== 0) throw new AppError(409, 'CHARGE_HAS_ALLOCATIONS', { detail: 'Only an unpaid charge can be voided by reversing it', extensions: { chargeId } });
      await tx.updateTable('strata.charges').set({ outstanding_cents: next, status }).where('id', '=', chargeId).execute();
    }
    const paymentId = entry.source_type === 'receipt' && entry.source_id ? (entry.source_id as string) : null;
    if (paymentId) await tx.updateTable('strata.payments').set({ status: 'reversed' }).where('id', '=', paymentId).execute();
    const matched = [entry.id as string, ...(paymentId ? [paymentId] : [])];
    // A bank line in a closed (reconciled and locked) month cannot be re-matched, so its receipt cannot be reversed.
    const lines = await tx.selectFrom('strata.bank_transactions').select(['id', 'txn_date']).where('matched_id', 'in', matched).execute();
    for (const b of lines) {
      const month = periodOf(dateOnly(b.txn_date)!);
      const p = await tx.selectFrom('strata.periods').select('status').where('scheme_id', '=', entry.scheme_id as string).where('month', '=', month).executeTakeFirst();
      if (p?.status === 'closed') throw new AppError(409, 'PERIOD_CLOSED', { detail: `The bank line for this entry is reconciled in the closed period ${month.slice(0, 7)}; post a correcting entry instead` });
    }
    await tx.updateTable('strata.bank_transactions').set({ status: 'unmatched', matched_type: null, matched_id: null, match_rule: null }).where('matched_id', 'in', matched).execute();
  }

  // ---------------------------------------------------------------- periods

  /** SM-28 open → closed. Requires a locked reconciliation for each of the scheme's bank accounts for the month. */
  async closePeriod(schemeId: string, month: string) {
    const tx = this.tx;
    const period = periodOf(month);
    const scheme = await tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).executeTakeFirst();
    if (!scheme) throw Errors.notFound();
    const unlocked = await tx
      .selectFrom('strata.bank_accounts as b')
      .leftJoin('strata.reconciliations as r', (j) => j.onRef('r.bank_account_id', '=', 'b.id').on('r.period', '=', period))
      .select(['b.id', 'b.account_last4', 'r.status'])
      .where('b.scheme_id', '=', schemeId)
      .where((eb) => eb.or([eb('r.status', 'is', null), eb('r.status', '!=', 'locked')]))
      .execute();
    if (unlocked.length) {
      throw new AppError(409, 'INVALID_STATE_TRANSITION', {
        detail: `Lock the bank reconciliation for ${period.slice(0, 7)} first (account${unlocked.length > 1 ? 's' : ''} ending ${unlocked.map((u) => u.account_last4).join(', ')})`,
        extensions: { reason: 'RECONCILIATION_NOT_LOCKED' },
      });
    }
    await sql`INSERT INTO strata.periods (tenant_id, scheme_id, month) VALUES (${this.tenantTx.currentTenantId()}, ${schemeId}, ${period}) ON CONFLICT DO NOTHING`.execute(tx);
    const row = await tx.updateTable('strata.periods').set({ status: 'closed' }).where('scheme_id', '=', schemeId).where('month', '=', period).where('status', '=', 'open').returningAll().executeTakeFirst();
    if (!row) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'The period is already closed' });
    await this.changes.record(
      tx,
      { action: 'strata.period.closed', entityType: 'scheme', entityId: schemeId, after: { month: period, status: 'closed' } },
      { type: 'strata.period.closed', subject: { type: 'scheme', id: schemeId }, data: { schemeId, month: period } },
    );
    return { schemeId, month: period, status: 'closed' as const };
  }

  // ---------------------------------------------------------------- route scope

  /**
   * BRD SF-05: the scheme must be in the caller's assignment scope for `permission` (scheme-level money is staff
   * work, so lot and "own" scope do not count); 404 otherwise, before any state is read or changed. Called by the
   * ledger routes only: post() and reverse() are also used by levy runs, receipts and invoices, whose own services
   * check scope, so they stay unfiltered.
   */
  async schemeInReach(schemeId: string, permission: PermissionKey) {
    const scope = scopeOf(currentContext()?.principal, permission);
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' })).executeTakeFirst();
    if (!scheme) throw Errors.notFound();
  }

  /** The scheme of a journal entry in the caller's reach for `permission` (404 otherwise). */
  async entryInReach(entryId: string, permission: PermissionKey) {
    const entry = await this.tx.selectFrom('strata.journal_entries').select('scheme_id').where('id', '=', entryId).executeTakeFirst();
    if (!entry) throw Errors.notFound();
    await this.schemeInReach(entry.scheme_id as string, permission);
  }

  /**
   * API-01: the scheme whose line-level ledger detail (receipts, journals) the caller may read: in reach for
   * strata.ledger.read without the committee's "scheme summary" grant (QA-D13 / BR-ST-20) and without lot or own scope
   * (SF-05). 404 otherwise, as for a scheme outside the caller's reach.
   */
  async schemeDetailInReach(schemeId: string) {
    const scope = scopeOf(withoutSummaryGrants(currentContext()?.principal), 'strata.ledger.read');
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' })).executeTakeFirst();
    if (!scheme) throw Errors.notFound();
  }

  /** API-01: GET /strata/schemes/{id}/journals — the scheme's journal entries, newest first, with totals (read-only). */
  async journals(schemeId: string, query: Record<string, unknown>, secret: string) {
    await this.schemeDetailInReach(schemeId);
    const list = parseListQuery(query, JOURNAL_LIST);
    const qb = applyFilters(
      this.tx
        .selectFrom('strata.journal_entries as e')
        .select(['e.id', 'e.entry_date', 'e.period', 'e.source_type', 'e.source_id', 'e.memo', 'e.reversal_of', 'e.posted_by', 'e.posted_at'])
        .select(sql<string>`(SELECT coalesce(sum(l.debit_cents), 0) FROM strata.ledger_lines l WHERE l.journal_entry_id = e.id)`.as('total_cents'))
        .select(sql<number>`(SELECT count(*)::int FROM strata.ledger_lines l WHERE l.journal_entry_id = e.id)`.as('line_count'))
        .select(sql<boolean>`EXISTS (SELECT 1 FROM strata.journal_entries r WHERE r.reversal_of = e.id)`.as('reversed'))
        .where('e.scheme_id', '=', schemeId),
      list,
      JOURNAL_LIST,
    );
    const page = await listPage<Record<string, unknown>>(qb, list, { secret, tx: this.tx });
    const currency = await this.currency();
    return {
      ...page,
      data: page.data.map((r) => ({
        id: r.id,
        entryDate: dateOnly(r.entry_date),
        period: dateOnly(r.period),
        sourceType: r.source_type,
        sourceId: r.source_id ?? null,
        memo: r.memo ?? null,
        reversalOf: r.reversal_of ?? null,
        reversed: r.reversed === true,
        postedBy: r.posted_by,
        postedAt: r.posted_at instanceof Date ? r.posted_at.toISOString() : r.posted_at,
        total: { amountCents: Number(r.total_cents), currency },
        lineCount: Number(r.line_count),
      })),
    };
  }

  // ---------------------------------------------------------------- queries

  /** Trial balance as at a date (RPT-ST-04): per account DR/CR totals; total DR = total CR. */
  async trialBalance(schemeId: string, asAt?: string) {
    const tx = this.tx;
    const scope = scopeOf(currentContext()?.principal, 'strata.ledger.read');
    const scheme = await tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' })).executeTakeFirst();
    if (!scheme) throw Errors.notFound();
    const rows = await tx
      .selectFrom('strata.gl_accounts as a')
      .leftJoin('strata.ledger_lines as l', 'l.account_id', 'a.id')
      .leftJoin('strata.journal_entries as e', 'e.id', 'l.journal_entry_id')
      .select([
        'a.code',
        'a.name',
        'a.type',
        sql<string>`coalesce(sum(l.debit_cents) FILTER (WHERE ${asAt ? sql`e.entry_date <= ${asAt}` : sql`true`}), 0)`.as('debit'),
        sql<string>`coalesce(sum(l.credit_cents) FILTER (WHERE ${asAt ? sql`e.entry_date <= ${asAt}` : sql`true`}), 0)`.as('credit'),
      ])
      .where('a.scheme_id', '=', schemeId)
      .groupBy(['a.code', 'a.name', 'a.type'])
      .orderBy('a.code')
      .execute();
    const accounts = rows.map((r) => {
      const net = Number(r.debit) - Number(r.credit);
      return { code: r.code, name: r.name, type: r.type, debitCents: net > 0 ? net : 0, creditCents: net < 0 ? -net : 0 };
    });
    const totalDebitCents = accounts.reduce((s, a) => s + a.debitCents, 0);
    const totalCreditCents = accounts.reduce((s, a) => s + a.creditCents, 0);
    return { schemeId, asAt: asAt ?? null, accounts, totalDebitCents, totalCreditCents, balanced: totalDebitCents === totalCreditCents };
  }

  /**
   * Lot ledger (OPENAPI LotLedger, OBSERVED EV-039 "Levy Ledger with Penalty lines and running DR balance"):
   * lot lines on 1200/1210/2100 between from and to, opening balance before `from`, running balance (DR positive).
   */
  async lotLedger(lotId: string, from?: string, to?: string) {
    const tx = this.tx;
    // RBAC-N01: an owner reaches only their own lots' ledgers (strata.ledger.read "O(lot)"); others are 404.
    // QA-D13 / BR-ST-20: the committee's grant is "scheme summary" (fund balances, reports), not individual lot
    // ledgers, so it does not count here; a committee member who owns a lot still reaches that lot as its owner.
    const scope = scopeOf(withoutSummaryGrants(currentContext()?.principal), 'strata.ledger.read');
    const lot = await tx.selectFrom('strata.lots').select(['id', 'scheme_id']).where('id', '=', lotId).where('deleted_at', 'is', null).where((eb) => scopeWhere(eb, scope, { scheme: 'scheme_id', lot: 'id' })).executeTakeFirst();
    if (!lot) throw Errors.notFound();
    const base = tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.journal_entries as e', 'e.id', 'l.journal_entry_id')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .leftJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .where('l.lot_id', '=', lotId)
      .where('a.code', 'in', LOT_ACCOUNTS);
    const opening = from
      ? Number((await base.select(sql<string>`coalesce(sum(l.debit_cents - l.credit_cents), 0)`.as('b')).where('e.entry_date', '<', from).executeTakeFirstOrThrow()).b)
      : 0;
    let q = base.select(['l.id', 'e.entry_date', 'e.source_type', 'e.memo', 'e.reversal_of', 'f.type as fund', 'l.debit_cents', 'l.credit_cents']);
    if (from) q = q.where('e.entry_date', '>=', from);
    if (to) q = q.where('e.entry_date', '<=', to);
    const rows = await q.orderBy('e.entry_date').orderBy('e.posted_at').orderBy('l.id').execute();
    let running = opening;
    const currency = await this.currency();
    const money = (c: number) => ({ amountCents: c, currency });
    const lines = rows.map((r) => {
      const debit = Number(r.debit_cents);
      const credit = Number(r.credit_cents);
      running += debit - credit;
      return {
        date: r.entry_date as string,
        type: ledgerType(r.source_type as SourceType),
        fund: r.fund ?? null,
        description: r.memo ?? r.source_type,
        debit: money(debit),
        credit: money(credit),
        runningBalance: money(running),
      };
    });
    return { lotId, from: from ?? null, to: to ?? null, openingBalance: money(opening), closingBalance: money(running), lines };
  }

  async currency(): Promise<string> {
    const t = await this.tx.selectFrom('platform.tenants').select('currency').where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    return (t?.currency as string | undefined)?.trim() ?? 'AUD';
  }
}

/** Maps a journal source to the LotLedger line type enum (OPENAPI.yaml). */
export function ledgerType(source: SourceType): 'levy' | 'sundry' | 'penalty' | 'fee' | 'discount' | 'receipt' | 'reversal' {
  switch (source) {
    case 'levy':
    case 'sundry':
    case 'penalty':
    case 'fee':
    case 'discount':
    case 'receipt':
    case 'reversal':
      return source;
    default:
      return 'fee';
  }
}

/**
 * The principal without the role assignments whose strata.ledger.read grant is the committee's "scheme summary"
 * (RBAC.md; BR-ST-20). Used where a lot's individual ledger is read.
 */
function withoutSummaryGrants(p: Principal | undefined): Principal | undefined {
  if (!p) return p;
  const grants = GRANTS as Record<string, Partial<Record<string, { access: string; note?: string | null }>>>;
  return { ...p, roles: (p.roles ?? []).filter((a) => grants[a.role]?.['strata.ledger.read']?.note !== 'scheme summary') };
}
