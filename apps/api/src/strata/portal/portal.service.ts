/**
 * Vertex Owner Portal API (BACKEND_AUDIT M6; F-ST-12, docs/03-strata/OWNER_PORTAL_AND_COMMS.md). Everything is read
 * from the caller's own contact records (platform.contacts.user_id = the login), never from ids in the request:
 * - home: the lots the caller owns or occupies today, with what is owed on each owned lot (open charges, overdue
 *   part, next due date), and the schemes where the caller sits on the committee.
 * - committee summary (EV-038): fund tiles for one scheme, for callers whose strata.ledger.read reaches the scheme as
 *   a whole (committee members of that scheme, staff). Owners read only their own lot, so they get 404.
 * - payment intent (EV-050): the logged-in twin of the pay link. An owner of the lot (today) starts a provider checkout
 *   for some or all of the lot's open charges. Nothing is recorded here: the payment is posted by the existing
 *   payment.succeeded webhook (replay-protected, unique provider reference), exactly as for pay links.
 * C-04 (D-13): one Owner Portal (Community-style) per tenant is the documented POC default, not signed off.
 * D-08: the payments provider is the configured mock until a real provider is chosen (BLOCKED, not faked).
 */
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { FinanceService } from '../finance/finance.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d).slice(0, 10));

/** Creates a provider checkout session (FinanceModule's PaymentsProvider; an interface so this file has no cycle). */
export interface Checkout {
  createCheckout(input: { amountCents: number; reference: string; metadata: Record<string, unknown>; successUrl?: string; cancelUrl?: string }): Promise<{ id: string; url: string }>;
}
export const CHECKOUT = Symbol('CHECKOUT');

@Injectable()
export class PortalService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly finance: FinanceService,
    @Inject(CHECKOUT) private readonly checkout: Checkout,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  private principal() {
    const p = currentContext()?.principal;
    if (!p) throw Errors.unauthenticated();
    return p;
  }

  private async tenant() {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantId).executeTakeFirst();
    return { timezone: (t?.timezone as string | undefined) ?? 'Australia/Brisbane', currency: (t?.currency as string | undefined) ?? 'AUD' };
  }

  /** The caller's contacts in this tenant (a login can be linked to more than one contact record). */
  private async myContactIds(): Promise<string[]> {
    const rows = await this.tx.selectFrom('platform.contacts').select('id').where('user_id', '=', this.principal().actorId).where('deleted_at', 'is', null).execute();
    return rows.map((r) => r.id as string);
  }

  /** Lots the caller owns today (current ownership through one of their contacts). */
  private async ownedLots(contactIds: string[], today: string) {
    if (!contactIds.length) return [];
    return this.tx
      .selectFrom('strata.ownerships as o')
      .innerJoin('strata.lots as l', 'l.id', 'o.lot_id')
      .innerJoin('strata.schemes as s', 's.id', 'l.scheme_id')
      .select(['l.id', 'l.lot_number', 'l.unit_label', 'l.crn', 's.id as scheme_id', 's.name as scheme_name', 'o.ownership_type'])
      .distinctOn('l.id')
      .where('o.contact_id', 'in', contactIds)
      .where('o.valid_from', '<=', today)
      .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', today)]))
      .where('l.deleted_at', 'is', null)
      .where('s.deleted_at', 'is', null)
      .orderBy('l.id')
      .execute();
  }

  // ------------------------------------------------------------------------------------------------------- home

  async home() {
    const p = this.principal();
    const { timezone, currency } = await this.tenant();
    const today = localDate(this.clock.now(), timezone);
    const contactIds = await this.myContactIds();
    const owned = await this.ownedLots(contactIds, today);
    const occupied = contactIds.length
      ? await this.tx
          .selectFrom('strata.occupancies as o')
          .innerJoin('strata.lots as l', 'l.id', 'o.lot_id')
          .innerJoin('strata.schemes as s', 's.id', 'l.scheme_id')
          .select(['l.id', 'l.lot_number', 'l.unit_label', 's.id as scheme_id', 's.name as scheme_name'])
          .distinctOn('l.id')
          .where('o.contact_id', 'in', contactIds)
          .where('o.valid_from', '<=', today)
          .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', today)]))
          .where('l.deleted_at', 'is', null)
          .where('s.deleted_at', 'is', null)
          .orderBy('l.id')
          .execute()
      : [];
    const committee = contactIds.length
      ? await this.tx
          .selectFrom('strata.committee_memberships as m')
          .innerJoin('strata.schemes as s', 's.id', 'm.scheme_id')
          .select(['s.id', 's.name', 'm.position'])
          .distinctOn('s.id')
          .where('m.contact_id', 'in', contactIds)
          .where('m.valid_from', '<=', today)
          .where((eb) => eb.or([eb('m.valid_to', 'is', null), eb('m.valid_to', '>=', today)]))
          .where('s.deleted_at', 'is', null)
          .orderBy('s.id')
          .execute()
      : [];
    const summaryScope = scopeOf(p, 'strata.ledger.read');
    const canPay = scopeOf(p, 'strata.payment.create');
    const lots = [];
    for (const l of owned) {
      const open = await this.finance.payLinkCharges(l.id as string);
      const outstanding = open.reduce((s, c) => s + Number(c.outstanding_cents), 0);
      const overdue = open.filter((c) => iso(c.due_date)! < today).reduce((s, c) => s + Number(c.outstanding_cents), 0);
      const upcoming = open.map((c) => iso(c.due_date)!).filter((d) => d >= today).sort()[0] ?? null;
      lots.push({
        lotId: l.id,
        lotNumber: l.lot_number,
        unitLabel: l.unit_label ?? null,
        schemeId: l.scheme_id,
        schemeName: l.scheme_name,
        relation: 'owner' as const,
        crn: l.crn ?? null,
        outstanding: { amountCents: outstanding, currency },
        overdue: { amountCents: overdue, currency },
        nextDueDate: upcoming,
        openCharges: open.length,
        canPay: Boolean(canPay.ownLotsOf || canPay.lotIds.length) && outstanding > 0,
      });
    }
    for (const l of occupied) {
      if (lots.some((x) => x.lotId === l.id)) continue;
      lots.push({ lotId: l.id, lotNumber: l.lot_number, unitLabel: l.unit_label ?? null, schemeId: l.scheme_id, schemeName: l.scheme_name, relation: 'occupier' as const, crn: null, outstanding: null, overdue: null, nextDueDate: null, openCharges: 0, canPay: false });
    }
    return {
      asAt: today,
      currency,
      lots,
      committee: committee.map((c) => ({
        schemeId: c.id,
        schemeName: c.name,
        position: c.position ?? null,
        // The fund summary needs strata.ledger.read over the scheme as a whole (the committee_member role on it).
        // A tenant-wide committee member reaches the schemes it is on the committee of (SF-14); these rows are those.
        summary: summaryScope.all || summaryScope.schemeIds.includes(c.id as string) || Boolean(summaryScope.memberSchemes?.via.includes('committee')),
      })),
    };
  }

  // ------------------------------------------------------------------------------------------ committee summary

  /** EV-038 fund tiles. 404 unless strata.ledger.read reaches the whole scheme (own-lot access does not). */
  async schemeSummary(schemeId: string) {
    const scope = scopeOf(this.principal(), 'strata.ledger.read');
    // Scheme-wide reach only: own-lot access does not count (SF-14 committee schemes do).
    const scheme = await this.tx
      .selectFrom('strata.schemes')
      .select(['id', 'name'])
      .where('id', '=', schemeId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' }))
      .executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
    const { timezone, currency } = await this.tenant();
    const today = localDate(this.clock.now(), timezone);
    // Read-only over the ledger: Σ (DR − CR) by account and fund, as the staff dashboard does (KPI-ST-05).
    const balances = await this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .leftJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .select(['a.code', 'f.type as fund', sql<string>`COALESCE(SUM(l.debit_cents - l.credit_cents), 0)`.as('cents')])
      .where('l.scheme_id', '=', schemeId)
      .where('a.code', 'in', ['1000', '1010'])
      .groupBy(['a.code', 'f.type'])
      .execute();
    const sum = (pred: (r: Row) => boolean) => balances.filter(pred).reduce((s, r) => s + Number(r.cents), 0);
    // Bank balance: the latest imported statement closing balance of each of the scheme's bank accounts.
    const statements = await this.tx
      .selectFrom('strata.bank_statements as st')
      .innerJoin('strata.bank_accounts as b', 'b.id', 'st.bank_account_id')
      .select(['st.bank_account_id', 'st.closing_cents', 'st.statement_date'])
      .distinctOn('st.bank_account_id')
      .where('b.scheme_id', '=', schemeId)
      .orderBy('st.bank_account_id')
      .orderBy('st.statement_date', 'desc')
      .execute();
    const overdue = await this.tx
      .selectFrom('strata.charges')
      .select(sql<string>`COALESCE(SUM(outstanding_cents), 0)`.as('cents'))
      .where('scheme_id', '=', schemeId)
      .where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['paid', 'written_off', 'void'])
      .where('due_date', '<', today)
      .executeTakeFirst();
    const m = (amountCents: number) => ({ amountCents, currency });
    return {
      schemeId,
      schemeName: scheme.name,
      asAt: today,
      // Same definitions as the staff dashboard (KPI-ST-05). Receipts post DR 1000 without a fund, so their cash is
      // in unassignedCash until the ledger splits trust cash by fund (trust accounting rules are D-06).
      trustCash: m(sum((r) => r.code === '1000')),
      adminCash: m(sum((r) => r.code === '1000' && r.fund === 'admin')),
      capitalWorksCash: m(sum((r) => r.code === '1000' && r.fund === 'capital_works')),
      unassignedCash: m(sum((r) => r.code === '1000' && r.fund !== 'admin' && r.fund !== 'capital_works')),
      bankBalance: statements.length ? m(statements.reduce((s, r) => s + Number(r.closing_cents), 0)) : null,
      bankStatementDate: statements.length ? statements.map((r) => iso(r.statement_date)!).sort()[0] : null,
      investments: m(sum((r) => r.code === '1010')),
      schemeArrears: m(Number(overdue?.cents ?? 0)),
    };
  }

  // -------------------------------------------------------------------------------------------- payment intent

  /** Start a checkout for open charges of a lot the caller owns today. 404 for any other lot (no enumeration). */
  async paymentIntent(input: { lotId: string; chargeIds?: string[] }) {
    const { timezone, currency } = await this.tenant();
    const today = localDate(this.clock.now(), timezone);
    const lot = (await this.ownedLots(await this.myContactIds(), today)).find((l) => l.id === input.lotId);
    if (!lot) throw Errors.notFound('Lot not found');
    const open = await this.finance.payLinkCharges(input.lotId);
    const chosen = input.chargeIds?.length ? open.filter((c) => input.chargeIds!.includes(c.id as string)) : open;
    if (input.chargeIds?.length && chosen.length !== new Set(input.chargeIds).size) {
      throw Errors.validation([{ path: '/chargeIds', code: 'NOT_OPEN_CHARGE', message: 'only this lot’s open charges can be paid' }]);
    }
    const amountCents = chosen.reduce((s, c) => s + Number(c.outstanding_cents), 0);
    if (amountCents <= 0) throw Errors.validation([{ path: '/chargeIds', code: 'NOTHING_TO_PAY', message: 'there is nothing outstanding' }]);
    const session = await this.checkout.createCheckout({
      amountCents,
      reference: (lot.crn as string | null) ?? String(lot.lot_number),
      metadata: { tenantId: this.tenantId, lotId: input.lotId, chargeIds: chosen.map((c) => c.id), source: 'portal' },
      successUrl: `${this.config.STRATA_APP_URL}/portal?paid=1`,
      cancelUrl: `${this.config.STRATA_APP_URL}/portal`,
    });
    return { checkoutSessionId: session.id, checkoutUrl: session.url, amount: { amountCents, currency }, chargeIds: chosen.map((c) => c.id as string) };
  }
}
