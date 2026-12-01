/**
 * TD-01 Strata term deposits (investments held for a scheme's fund). Migration 0026.
 *
 * - Placement moves trust cash into an investment: DR 1010 Investments / CR 1000 Trust bank, on the deposit's fund.
 *   It is refused when the scheme's trust cash (Σ 1000) is less than the principal.
 * - Maturity brings it back with its interest: DR 1000 (principal + interest) / CR 1010 (principal) / CR 4100
 *   Interest income (interest), on the same fund. A deposit matures once; the entry is reversed at source, never
 *   through the generic journal reversal (source_type 'term_deposit' is a workflow source).
 * Account mapping and the cash check are defaults used, not signed off (D-06 trust accounting rules).
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { LedgerService } from '../ledger/ledger.service';
import { FinanceService } from './finance.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Fund = 'admin' | 'capital_works';

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d).slice(0, 10));

/** Simple interest expected at maturity, in whole cents (rounded half up): principal × rate × days / 365. */
export function expectedInterestCents(principalCents: number, rateBps: number, placedOn: string, maturesOn: string): number {
  const days = Math.round((Date.parse(`${maturesOn}T00:00:00Z`) - Date.parse(`${placedOn}T00:00:00Z`)) / 86_400_000);
  return Math.round((principalCents * rateBps * days) / (10_000 * 365));
}

@Injectable()
export class TermDepositsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly finance: FinanceService,
    private readonly ledger: LedgerService,
    private readonly changes: ChangeRecorder,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private async currency(): Promise<{ currency: string; timezone: string }> {
    const t = await this.tx.selectFrom('platform.tenants').select(['currency', 'timezone']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    return { currency: ((t?.currency as string) ?? 'AUD').trim(), timezone: (t?.timezone as string) ?? 'Australia/Brisbane' };
  }

  private dto(r: Row, currency: string, today: string) {
    const principal = Number(r.principal_cents);
    const placedOn = iso(r.placed_on)!;
    const maturesOn = iso(r.matures_on)!;
    return {
      id: r.id as string,
      schemeId: r.scheme_id as string,
      fund: r.fund as Fund,
      bank: r.bank as string,
      accountRef: r.account_ref as string,
      principal: { amountCents: principal, currency },
      rateBps: Number(r.rate_bps),
      placedOn,
      maturesOn,
      daysToMaturity: Math.round((Date.parse(`${maturesOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000),
      expectedInterest: { amountCents: expectedInterestCents(principal, Number(r.rate_bps), placedOn, maturesOn), currency },
      status: r.status as 'active' | 'matured',
      interest: r.interest_cents == null ? null : { amountCents: Number(r.interest_cents), currency },
      maturedOn: iso(r.matured_on),
      placementEntryId: r.placement_entry_id as string,
      maturityEntryId: (r.maturity_entry_id as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
    };
  }

  async list(schemeId: string, status?: 'active' | 'matured') {
    await this.finance.scheme(schemeId, 'strata.ledger.read');
    let q = this.tx.selectFrom('strata.term_deposits').selectAll().where('scheme_id', '=', schemeId);
    if (status) q = q.where('status', '=', status);
    const rows = await q.orderBy('matures_on').execute();
    const { currency, timezone } = await this.currency();
    const today = localDate(this.clock.now(), timezone);
    const data = rows.map((r) => this.dto(r as Row, currency, today));
    const active = data.filter((d) => d.status === 'active');
    return {
      data,
      totals: {
        activePrincipal: { amountCents: active.reduce((s, d) => s + d.principal.amountCents, 0), currency },
        expectedInterest: { amountCents: active.reduce((s, d) => s + d.expectedInterest.amountCents, 0), currency },
      },
    };
  }

  async get(id: string) {
    const r = await this.tx.selectFrom('strata.term_deposits').selectAll().where('id', '=', id).executeTakeFirst();
    if (!r) throw Errors.notFound('Term deposit not found');
    await this.finance.scheme(r.scheme_id as string, 'strata.ledger.read');
    const { currency, timezone } = await this.currency();
    return this.dto(r as Row, currency, localDate(this.clock.now(), timezone));
  }

  async place(schemeId: string, input: { fund: Fund; bank: string; accountRef: string; principalCents: number; rateBps: number; placedOn: string; maturesOn: string; notes?: string }) {
    await this.finance.scheme(schemeId, 'strata.journal.post');
    if (input.maturesOn <= input.placedOn) throw Errors.validation([{ path: '/maturesOn', code: 'BEFORE_PLACEMENT', message: 'the maturity date must be after the placement date' }]);
    // Serialise placements of one scheme so two cannot both pass the cash check.
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`term-deposit:${schemeId}`}, 0))`.execute(this.tx);
    const cash = await this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .select(sql<string>`COALESCE(SUM(l.debit_cents - l.credit_cents), 0)`.as('cents'))
      .where('l.scheme_id', '=', schemeId)
      .where('a.code', '=', '1000')
      .executeTakeFirst();
    const available = Number(cash?.cents ?? 0);
    if (available < input.principalCents) {
      const { currency } = await this.currency();
      const money = (c: number) => `${currency} ${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      throw new AppError(422, 'INSUFFICIENT_TRUST_CASH', { detail: `Not enough trust cash: the scheme has ${money(available)} and the deposit needs ${money(input.principalCents)}` });
    }
    const id = randomUUID();
    const entryId = await this.ledger.post({
      schemeId,
      entryDate: input.placedOn,
      sourceType: 'term_deposit',
      sourceId: id,
      memo: `Term deposit placed – ${input.bank} ${input.accountRef}`,
      lines: [
        { accountCode: '1010', fund: input.fund, debitCents: input.principalCents },
        { accountCode: '1000', fund: input.fund, creditCents: input.principalCents },
      ],
    });
    await this.tx
      .insertInto('strata.term_deposits')
      .values({
        id,
        tenant_id: this.tenantTx.currentTenantId(),
        scheme_id: schemeId,
        fund: input.fund,
        bank: input.bank.trim(),
        account_ref: input.accountRef.trim(),
        principal_cents: input.principalCents,
        rate_bps: input.rateBps,
        placed_on: input.placedOn,
        matures_on: input.maturesOn,
        status: 'active',
        placement_entry_id: entryId,
        notes: input.notes?.trim() || null,
        created_by: currentContext()?.principal?.actorId ?? null,
      })
      .execute();
    await this.changes.record(this.tx, { action: 'strata.term_deposit.placed', entityType: 'term_deposit', entityId: id, after: { schemeId, principalCents: input.principalCents, fund: input.fund, entryId } }, { type: 'strata.term_deposit.placed', subject: { type: 'term_deposit', id }, data: { schemeId, termDepositId: id, journalEntryId: entryId } });
    return this.get(id);
  }

  async mature(id: string, input: { maturedOn: string; interestCents: number }) {
    const r = await this.tx.selectFrom('strata.term_deposits').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!r) throw Errors.notFound('Term deposit not found');
    await this.finance.scheme(r.scheme_id as string, 'strata.journal.post');
    if (r.status !== 'active') throw new AppError(409, 'INVALID_STATE', { detail: 'This term deposit has already matured' });
    if (input.maturedOn < iso(r.placed_on)!) throw Errors.validation([{ path: '/maturedOn', code: 'BEFORE_PLACEMENT', message: 'a deposit cannot mature before it was placed' }]);
    const principal = Number(r.principal_cents);
    const fund = r.fund as Fund;
    const lines = [
      { accountCode: '1000', fund, debitCents: principal + input.interestCents },
      { accountCode: '1010', fund, creditCents: principal },
      ...(input.interestCents > 0 ? [{ accountCode: '4100', fund, creditCents: input.interestCents }] : []),
    ];
    const entryId = await this.ledger.post({ schemeId: r.scheme_id as string, entryDate: input.maturedOn, sourceType: 'term_deposit', sourceId: id, memo: `Term deposit matured – ${r.bank as string} ${r.account_ref as string}`, lines });
    await this.tx.updateTable('strata.term_deposits').set({ status: 'matured', maturity_entry_id: entryId, interest_cents: input.interestCents, matured_on: input.maturedOn }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'strata.term_deposit.matured', entityType: 'term_deposit', entityId: id, after: { interestCents: input.interestCents, entryId } }, { type: 'strata.term_deposit.matured', subject: { type: 'term_deposit', id }, data: { schemeId: r.scheme_id, termDepositId: id, journalEntryId: entryId } });
    return this.get(id);
  }
}
