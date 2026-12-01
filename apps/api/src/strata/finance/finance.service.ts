/**
 * Strata receivables (VX-023 budgets/levies, VX-024 payments; docs/03-strata/LEVY_ENGINE.md, TRUST_ACCOUNTING.md,
 * SM-01, BR-ST-02..08). PROPOSED where the docs say UNKNOWN: apportionment (D-01), allocation order (D-03).
 *
 * Budgets: draft → proposed → approved (SM-01). Only an approved budget generates the regular levy schedule (BR-ST-02):
 * per fund, the sum of its lines is apportioned over the scheme's instalments and lots (VX-020 apportionLevy).
 * Levy runs: one per scheme and due date (unique), so a re-run creates nothing (FT-ST-05). Each schedule item due on
 * that date becomes a charge and a DR 1200 / CR 4000 posting per fund; owner credit (2100) is applied to the new
 * charges first (FT-ST-08); each lot gets a notice with its CRN and a signed pay link, and its owners are notified.
 * Payments: manual receipts and provider webhooks (idempotent on provider ref, INT-T-06) are allocated oldest first
 * (VX-020 allocatePayment); any remainder is owner credit (BR-ST-06).
 * Not built here (flagged in Plane): the notice PDF (Playwright), refunds, special levies UI.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import type { PermissionKey } from '../../auth/rbac/catalog.generated';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { NotificationsService } from '../../platform/notifications/notifications.service';
import { type LevyFrequency, apportionLevy } from '../domain/levy';
import { type AllocatableCharge, allocatePayment } from '../domain/receivables';
import { LedgerService } from '../ledger/ledger.service';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { listPage } from '../../core/pagination';
import { renderTextPdf } from '../../core/pdf';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Fund = 'admin' | 'capital_works';

export const PAY_LINK_DAYS = 60;

const n = (v: unknown) => Number(v ?? 0);
/** GET /strata/schemes/{id}/payments (API-01). */
const PAYMENT_LIST: ListSpec = {
  filters: { status: { column: 'p.status', type: 'text' }, method: { column: 'p.method', type: 'text' }, lotId: { column: 'p.lot_id', type: 'uuid' } },
  sortable: { receivedAt: { column: 'p.received_at', type: 'timestamptz' } },
  defaultSort: '-receivedAt',
  id: { column: 'p.id', type: 'uuid' },
};
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export const budgetDto = (b: Row, lines: Row[], currency: string) => ({
  id: b.id,
  schemeId: b.scheme_id,
  fiscalYear: b.fiscal_year,
  version: b.version,
  status: b.status,
  approvedBy: b.approved_by,
  approvedAt: b.approved_at,
  lines: lines.map((l) => ({ id: l.id, fund: l.fund_type, accountCode: l.account_code, amount: { amountCents: n(l.amount_cents), currency }, note: l.note })),
  totals: Object.fromEntries((['admin', 'capital_works'] as const).map((f) => [f, { amountCents: lines.filter((l) => l.fund_type === f).reduce((s, l) => s + n(l.amount_cents), 0), currency }])),
});

export const chargeDto = (c: Row, currency: string) => ({
  id: c.id,
  schemeId: c.scheme_id,
  lotId: c.lot_id,
  debtorContactId: c.debtor_contact_id,
  type: c.type,
  fund: c.fund_type ?? null,
  description: c.description,
  amount: { amountCents: n(c.amount_cents), currency },
  outstanding: { amountCents: n(c.outstanding_cents), currency },
  dueDate: isoDate(c.due_date),
  status: c.status,
});

/**
 * Signed, expiring pay-link token for one lot (SEC-18: it can only ever pay that lot's charges). Compact binary body —
 * tenant uuid (16 B) + lot uuid (16 B) + expiry in Unix seconds (4 B) — and a 128-bit HMAC-SHA256 tag, base64url:
 * 71 characters, inside URL path-segment limits.
 */
const uuidBytes = (u: string) => Buffer.from(u.replace(/-/g, ''), 'hex');
const bytesUuid = (b: Buffer) => b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const tag = (key: string, body: string) => createHmac('sha256', key).update(body).digest().subarray(0, 16).toString('base64url');

export function signPayToken(key: string, payload: { t: string; l: string; e: number }) {
  const exp = Buffer.alloc(4);
  exp.writeUInt32BE(Math.floor(payload.e / 1000));
  const body = Buffer.concat([uuidBytes(payload.t), uuidBytes(payload.l), exp]).toString('base64url');
  return `${body}.${tag(key, body)}`;
}

export function verifyPayToken(key: string, token: string, nowMs = Date.now()): { t: string; l: string; e: number } | null {
  const [body, sig] = token.split('.');
  if (!body || !sig || token.length > 100) return null;
  const expected = Buffer.from(tag(key, body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const raw = Buffer.from(body, 'base64url');
  if (raw.length !== 36) return null;
  const e = raw.readUInt32BE(32) * 1000;
  return e > nowMs ? { t: bytesUuid(raw.subarray(0, 16)), l: bytesUuid(raw.subarray(16, 32)), e } : null;
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly ledger: LedgerService,
    private readonly changes: ChangeRecorder,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId() {
    return this.tenantTx.currentTenantId();
  }

  private record(action: string, entityType: string, id: string, after: unknown, data: Row, before?: unknown) {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  async tenant() {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantId).executeTakeFirst();
    return { timezone: (t?.timezone as string) ?? 'Australia/Brisbane', currency: ((t?.currency as string) ?? 'AUD').trim() };
  }

  async today() {
    return localDate(this.clock.now(), (await this.tenant()).timezone);
  }

  /** The scheme the caller can reach for `permission` (404 otherwise; scheme-scoped staff, RBAC.md). */
  async scheme(schemeId: string, permission: PermissionKey) {
    const scope = scopeOf(currentContext()?.principal, permission);
    const s = await this.tx.selectFrom('strata.schemes').selectAll().where('id', '=', schemeId).where('deleted_at', 'is', null).where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' })).executeTakeFirst();
    if (!s) throw Errors.notFound();
    return s as Row;
  }

  private async lots(schemeId: string) {
    const rows = await this.tx.selectFrom('strata.lots').select(['id', 'lot_number', 'entitlement', 'crn']).where('scheme_id', '=', schemeId).where('deleted_at', 'is', null).execute();
    return rows.map((r) => ({ lotId: r.id as string, lotNumber: Number(r.lot_number), entitlement: Number(r.entitlement), crn: r.crn as string }));
  }

  private async funds(schemeId: string) {
    const rows = await this.tx.selectFrom('strata.funds').select(['id', 'type']).where('scheme_id', '=', schemeId).execute();
    return new Map(rows.map((r) => [r.type as Fund, r.id as string]));
  }

  // ---------------------------------------------------------------- budgets (SM-01)

  private async budgetRow(id: string, permission: PermissionKey) {
    const b = await this.tx.selectFrom('strata.budgets').selectAll().where('id', '=', id).executeTakeFirst();
    if (!b) throw Errors.notFound();
    await this.scheme(b.scheme_id as string, permission);
    return b as Row;
  }

  async budget(id: string, permission: PermissionKey = 'strata.budget.edit') {
    const b = await this.budgetRow(id, permission);
    const lines = await this.tx
      .selectFrom('strata.budget_lines as l')
      .innerJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .select(['l.id', 'l.amount_cents', 'l.note', 'f.type as fund_type', 'a.code as account_code'])
      .where('l.budget_id', '=', id)
      .orderBy('f.type')
      .orderBy('a.code')
      .execute();
    return budgetDto(b, lines, (await this.tenant()).currency);
  }

  async budgets(schemeId: string) {
    await this.scheme(schemeId, 'strata.budget.edit');
    const rows = await this.tx.selectFrom('strata.budgets').select('id').where('scheme_id', '=', schemeId).orderBy('fiscal_year', 'desc').orderBy('version', 'desc').execute();
    return Promise.all(rows.map((r) => this.budget(r.id as string)));
  }

  async createBudget(schemeId: string, input: { fiscalYear: number; lines?: Array<{ fund: Fund; accountCode: string; amountCents: number; note?: string }> }) {
    await this.scheme(schemeId, 'strata.budget.edit');
    const v = await this.tx.selectFrom('strata.budgets').select(sql<number>`coalesce(max(version), 0) + 1`.as('v')).where('scheme_id', '=', schemeId).where('fiscal_year', '=', input.fiscalYear).executeTakeFirstOrThrow();
    const id = randomUUID();
    await this.tx.insertInto('strata.budgets').values({ id, tenant_id: this.tenantId, scheme_id: schemeId, fiscal_year: input.fiscalYear, version: v.v, status: 'draft' }).execute();
    if (input.lines) await this.writeLines(id, schemeId, input.lines);
    const dto = await this.budget(id);
    await this.record('strata.budget.created', 'budget', id, dto, { budgetId: id, schemeId });
    return dto;
  }

  private async writeLines(budgetId: string, schemeId: string, lines: Array<{ fund: Fund; accountCode: string; amountCents: number; note?: string }>) {
    const funds = await this.funds(schemeId);
    const accounts = new Map((await this.tx.selectFrom('strata.gl_accounts').select(['id', 'code', 'type']).where('scheme_id', '=', schemeId).execute()).map((a) => [a.code as string, a]));
    const errors = lines.flatMap((l, i) => {
      const a = accounts.get(l.accountCode);
      if (!a) return [{ path: `/lines/${i}/accountCode`, code: 'UNKNOWN_ACCOUNT', message: `account ${l.accountCode} is not in this scheme's chart` }];
      if (a.type !== 'expense' && a.type !== 'income') return [{ path: `/lines/${i}/accountCode`, code: 'NOT_BUDGETABLE', message: 'budget lines use income or expense accounts' }];
      if (!funds.has(l.fund)) return [{ path: `/lines/${i}/fund`, code: 'UNKNOWN_FUND', message: 'fund not found' }];
      return [];
    });
    if (errors.length) throw Errors.validation(errors);
    await this.tx.deleteFrom('strata.budget_lines').where('budget_id', '=', budgetId).execute();
    if (lines.length) {
      await this.tx
        .insertInto('strata.budget_lines')
        .values(lines.map((l) => ({ id: randomUUID(), tenant_id: this.tenantId, budget_id: budgetId, fund_id: funds.get(l.fund)!, account_id: accounts.get(l.accountCode)!.id as string, amount_cents: l.amountCents, note: l.note ?? null })))
        .execute();
    }
  }

  async replaceLines(id: string, lines: Array<{ fund: Fund; accountCode: string; amountCents: number; note?: string }>) {
    const b = await this.budgetRow(id, 'strata.budget.edit');
    if (b.status !== 'draft') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `A ${b.status} budget cannot be edited; create a new version` });
    await this.writeLines(id, b.scheme_id, lines);
    const dto = await this.budget(id);
    await this.record('strata.budget.updated', 'budget', id, dto, { budgetId: id });
    return dto;
  }

  /** LEVY_ENGINE: the levy each lot would pay per instalment for this budget (no writes). */
  async levyPreview(id: string) {
    const b = await this.budget(id);
    const scheme = await this.scheme(b.schemeId, 'strata.budget.edit');
    const lots = await this.lots(b.schemeId);
    const currency = (await this.tenant()).currency;
    const firstDue = scheme.first_due_date ? isoDate(scheme.first_due_date) : `${b.fiscalYear}-${String(scheme.fy_start_month).padStart(2, '0')}-01`;
    const byFund = (['admin', 'capital_works'] as const).map((fund) => ({ fund, items: apportionLevy({ targetCents: b.totals[fund]!.amountCents, frequency: scheme.levy_frequency as LevyFrequency, firstDueDate: firstDue, lots }) }));
    const lotNumber = new Map(lots.map((l) => [l.lotId, l.lotNumber]));
    return {
      budgetId: id,
      frequency: scheme.levy_frequency,
      firstDueDate: firstDue,
      funds: byFund.map((f) => ({ fund: f.fund, total: b.totals[f.fund], items: f.items.map((i) => ({ ...i, lotNumber: lotNumber.get(i.lotId), amount: { amountCents: i.amountCents, currency } })) })),
    };
  }

  async propose(id: string) {
    const b = await this.budgetRow(id, 'strata.budget.edit');
    if (b.status !== 'draft') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `A ${b.status} budget cannot be proposed` });
    await this.tx.updateTable('strata.budgets').set({ status: 'proposed' }).where('id', '=', id).execute();
    const dto = await this.budget(id);
    await this.record('strata.budget.proposed', 'budget', id, dto, { budgetId: id });
    return dto;
  }

  /** SM-01 proposed → approved; supersedes the previous approved version and generates the levy schedule (BR-ST-02). */
  async approve(id: string) {
    const b = await this.budgetRow(id, 'strata.budget.approve');
    if (b.status !== 'proposed') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `Only a proposed budget can be approved (this one is ${b.status})` });
    const preview = await this.levyPreview(id);
    if (preview.funds.every((f) => f.total!.amountCents === 0)) throw Errors.validation([{ path: '/lines', code: 'EMPTY_BUDGET', message: 'the budget has no amounts' }]);
    const previous = await this.tx.selectFrom('strata.budgets').select('id').where('scheme_id', '=', b.scheme_id).where('fiscal_year', '=', b.fiscal_year).where('status', '=', 'approved').execute();
    if (previous.length) {
      await this.tx.updateTable('strata.budgets').set({ status: 'superseded' }).where('id', 'in', previous.map((p) => p.id as string)).execute();
      await this.tx.updateTable('strata.levy_schedules').set({ status: 'superseded' }).where('budget_id', 'in', previous.map((p) => p.id as string)).execute();
    }
    await this.tx.updateTable('strata.budgets').set({ status: 'approved', approved_by: currentContext()?.principal?.actorId ?? null, approved_at: this.clock.now() }).where('id', '=', id).execute();
    const scheduleId = randomUUID();
    await this.tx.insertInto('strata.levy_schedules').values({ id: scheduleId, tenant_id: this.tenantId, scheme_id: b.scheme_id, budget_id: id, type: 'regular', status: 'active' }).execute();
    const funds = await this.funds(b.scheme_id);
    const items = preview.funds.flatMap((f) => f.items.map((i) => ({ id: randomUUID(), tenant_id: this.tenantId, schedule_id: scheduleId, lot_id: i.lotId, fund_id: funds.get(f.fund)!, instalment: i.instalment, due_date: i.dueDate, amount_cents: i.amountCents })));
    for (let i = 0; i < items.length; i += 500) await this.tx.insertInto('strata.levy_schedule_items').values(items.slice(i, i + 500)).execute();
    const dto = await this.budget(id, 'strata.budget.approve');
    await this.record('strata.budget.approved', 'budget', id, dto, { budgetId: id, schemeId: b.scheme_id, scheduleId, items: items.length });
    return { budget: dto, scheduleId, items: items.length };
  }

  async schedules(schemeId: string) {
    await this.scheme(schemeId, 'strata.ledger.read');
    const schedules = await this.tx.selectFrom('strata.levy_schedules').selectAll().where('scheme_id', '=', schemeId).orderBy('status').execute();
    const out = [];
    const currency = (await this.tenant()).currency;
    for (const s of schedules) {
      const due = await this.tx
        .selectFrom('strata.levy_schedule_items as i')
        .innerJoin('strata.funds as f', 'f.id', 'i.fund_id')
        .select(['i.instalment', 'i.due_date', 'f.type as fund', sql<string>`sum(i.amount_cents)`.as('total')])
        .where('i.schedule_id', '=', s.id as string)
        .groupBy(['i.instalment', 'i.due_date', 'f.type'])
        .orderBy('i.due_date')
        .execute();
      out.push({ id: s.id, budgetId: s.budget_id, type: s.type, status: s.status, instalments: due.map((d) => ({ instalment: d.instalment, dueDate: isoDate(d.due_date), fund: d.fund, total: { amountCents: n(d.total), currency } })) });
    }
    return out;
  }

  // ---------------------------------------------------------------- levy runs (FT-ST-05)

  payLink(lotId: string) {
    const token = signPayToken(this.config.PAYLINK_SIGNING_KEY, { t: this.tenantId, l: lotId, e: this.clock.now().getTime() + PAY_LINK_DAYS * 86_400_000 });
    return { token, url: `${this.config.STRATA_APP_URL}/pay/${token}` };
  }

  /** Issues the levies due on `dueDate` for a scheme. Idempotent per (scheme, due date). */
  async runLevies(schemeId: string, dueDate: string, opts: { system?: boolean } = {}) {
    const scheme = opts.system ? ((await this.tx.selectFrom('strata.schemes').selectAll().where('id', '=', schemeId).executeTakeFirstOrThrow()) as Row) : await this.scheme(schemeId, 'strata.levy.issue');
    const existing = await this.tx.selectFrom('strata.levy_runs').selectAll().where('scheme_id', '=', schemeId).where('period_due_date', '=', dueDate).executeTakeFirst();
    if (existing) return { created: false, run: await this.levyRunDto(existing as Row) };
    const items = await this.tx
      .selectFrom('strata.levy_schedule_items as i')
      .innerJoin('strata.levy_schedules as s', 's.id', 'i.schedule_id')
      .innerJoin('strata.funds as f', 'f.id', 'i.fund_id')
      .select(['i.id', 'i.lot_id', 'i.fund_id', 'i.amount_cents', 'i.instalment', 'f.type as fund'])
      .where('s.scheme_id', '=', schemeId)
      .where('s.status', '=', 'active')
      .where('i.due_date', '=', dueDate)
      .where('i.amount_cents', '>', 0)
      .execute();
    if (!items.length) throw Errors.validation([{ path: '/periodDueDate', code: 'NOTHING_DUE', message: 'no approved levy instalment is due on this date' }]);
    const runId = randomUUID();
    const today = await this.today();
    await this.tx.insertInto('strata.levy_runs').values({ id: runId, tenant_id: this.tenantId, scheme_id: schemeId, period_due_date: dueDate, status: 'running', started_at: this.clock.now() }).execute();
    const issueDate = today;
    const byLot = new Map<string, Row[]>();
    const chargeRows: Array<{
      id: string;
      tenant_id: string;
      scheme_id: string;
      lot_id: unknown;
      type: string;
      fund_id: unknown;
      levy_schedule_item_id: unknown;
      levy_run_id: string;
      description: string;
      amount_cents: unknown;
      outstanding_cents: unknown;
      due_date: string;
    }> = [];
    const ledgerLines: Array<{ accountCode: string; lotId?: string; fund: Fund; chargeId: string; debitCents?: number; creditCents?: number }> = [];
    for (const it of items) {
      const chargeId = randomUUID();
      const label = `${it.fund === 'admin' ? 'Admin' : 'Capital works'} levy, instalment ${it.instalment} (due ${dueDate})`;
      const amountCents = n(it.amount_cents);
      chargeRows.push({
        id: chargeId,
        tenant_id: this.tenantId,
        scheme_id: schemeId,
        lot_id: it.lot_id,
        type: 'levy',
        fund_id: it.fund_id,
        levy_schedule_item_id: it.id,
        levy_run_id: runId,
        description: label,
        amount_cents: it.amount_cents,
        outstanding_cents: it.amount_cents,
        due_date: dueDate,
      });
      ledgerLines.push(
        { accountCode: '1200', lotId: it.lot_id as string, fund: it.fund as Fund, chargeId, debitCents: amountCents },
        { accountCode: '4000', fund: it.fund as Fund, chargeId, creditCents: amountCents },
      );
      byLot.set(it.lot_id as string, [...(byLot.get(it.lot_id as string) ?? []), { chargeId, amountCents }]);
    }
    for (let i = 0; i < chargeRows.length; i += 500) {
      await this.tx.insertInto('strata.charges').values(chargeRows.slice(i, i + 500)).execute();
    }
    if (ledgerLines.length) {
      await this.ledger.post({
        schemeId,
        entryDate: issueDate,
        sourceType: 'levy',
        sourceId: runId,
        memo: `Levy run ${runId} (due ${dueDate})`,
        lines: ledgerLines,
      });
    }
    let creditApplied = 0;
    let notices = 0;
    let notified = 0;
    const currency = (await this.tenant()).currency;
    const lots = new Map((await this.lots(schemeId)).map((l) => [l.lotId, l]));
    const ordered = [...byLot.entries()].sort(([a], [b]) => (lots.get(a)?.lotNumber ?? 0) - (lots.get(b)?.lotNumber ?? 0));
    const allLotIds = ordered.map(([lotId]) => lotId);
    const creditLots = new Set(
      (
        await this.tx
          .selectFrom('strata.ledger_lines as l')
          .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
          .select('l.lot_id')
          .where('l.scheme_id', '=', schemeId)
          .where('a.code', '=', '2100')
          .where('l.lot_id', 'is not', null)
          .groupBy('l.lot_id')
          .having(sql`sum(l.credit_cents - l.debit_cents)`, '>', 0)
          .execute()
      ).map((r) => r.lot_id as string),
    );
    const ownersByLot = new Map<string, string[]>();
    if (allLotIds.length) {
      const ownerRows = await this.tx
        .selectFrom('strata.ownerships')
        .select(['lot_id', 'contact_id'])
        .distinct()
        .where('lot_id', 'in', allLotIds)
        .where('valid_from', '<=', today)
        .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today)]))
        .execute();
      for (const o of ownerRows) {
        const list = ownersByLot.get(o.lot_id as string) ?? [];
        list.push(o.contact_id as string);
        ownersByLot.set(o.lot_id as string, list);
      }
    }
    const noticeRows: Array<{ id: string; tenant_id: string; levy_run_id: string; lot_id: string; pay_link_url: string; total_cents: number }> = [];
    for (const [lotId, charges] of ordered) {
      if (creditLots.has(lotId)) creditApplied += await this.applyCredit(schemeId, lotId, issueDate);
      const total = charges.reduce((s, c) => s + c.amountCents, 0);
      const link = this.payLink(lotId);
      noticeRows.push({ id: randomUUID(), tenant_id: this.tenantId, levy_run_id: runId, lot_id: lotId, pay_link_url: link.url, total_cents: total });
      notices += 1;
      for (const contactId of ownersByLot.get(lotId) ?? []) {
        await this.notifications.notify({
          contactId,
          templateKey: 'strata.levy.notice',
          category: 'statutory',
          data: { scheme: scheme.name, lotNumber: lots.get(lotId)?.lotNumber, crn: lots.get(lotId)?.crn, dueDate, total: `${(total / 100).toFixed(2)} ${currency}`, payUrl: link.url },
        });
        notified += 1;
      }
    }
    for (let i = 0; i < noticeRows.length; i += 500) {
      await this.tx.insertInto('strata.levy_notices').values(noticeRows.slice(i, i + 500)).execute();
    }
    const stats = { charges: items.length, lots: byLot.size, notices, ownersNotified: notified, creditAppliedCents: creditApplied, totalCents: items.reduce((s, i) => s + n(i.amount_cents), 0) };
    const run = await this.tx.updateTable('strata.levy_runs').set({ status: 'completed', stats: JSON.stringify(stats), finished_at: this.clock.now() }).where('id', '=', runId).returningAll().executeTakeFirstOrThrow();
    await this.record('strata.levy_run.completed', 'levy_run', runId, stats, { levyRunId: runId, schemeId, dueDate, ...stats });
    return { created: true, run: await this.levyRunDto(run as Row) };
  }

  async levyRunDto(run: Row) {
    const currency = (await this.tenant()).currency;
    const notices = await this.tx.selectFrom('strata.levy_notices as n').innerJoin('strata.lots as l', 'l.id', 'n.lot_id').select(['n.id', 'n.lot_id', 'l.lot_number', 'l.crn', 'n.total_cents', 'n.pay_link_url', 'n.document_id']).where('n.levy_run_id', '=', run.id).orderBy(sql`l.lot_number::int`).execute();
    return {
      id: run.id,
      schemeId: run.scheme_id,
      periodDueDate: isoDate(run.period_due_date),
      status: run.status,
      stats: run.stats,
      startedAt: run.started_at,
      finishedAt: run.finished_at,
      notices: notices.map((x) => ({ id: x.id, lotId: x.lot_id, lotNumber: x.lot_number, crn: x.crn, total: { amountCents: n(x.total_cents), currency }, payLinkUrl: x.pay_link_url, documentId: x.document_id })),
    };
  }

  /**
   * API-01: GET /strata/schemes/{id}/levy-runs — the scheme's levy runs, latest due date first, with the totals of the
   * charges each run raised (read-only). Same reach as GET /strata/levy-runs/{id}.
   */
  async levyRuns(schemeId: string) {
    await this.scheme(schemeId, 'strata.ledger.read');
    const currency = (await this.tenant()).currency;
    const rows = await this.tx
      .selectFrom('strata.levy_runs as r')
      .select(['r.id', 'r.scheme_id', 'r.period_due_date', 'r.status', 'r.stats', 'r.started_at', 'r.finished_at'])
      .select(sql<number>`(SELECT count(*)::int FROM strata.charges c WHERE c.levy_run_id = r.id)`.as('charge_count'))
      .select(sql<string>`(SELECT coalesce(sum(c.amount_cents), 0) FROM strata.charges c WHERE c.levy_run_id = r.id)`.as('charged_cents'))
      .select(sql<string>`(SELECT coalesce(sum(c.outstanding_cents), 0) FROM strata.charges c WHERE c.levy_run_id = r.id)`.as('outstanding_cents'))
      .where('r.scheme_id', '=', schemeId)
      .orderBy('r.period_due_date', 'desc')
      .orderBy('r.id')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      schemeId: r.scheme_id,
      periodDueDate: isoDate(r.period_due_date),
      status: r.status,
      stats: r.stats,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      chargeCount: n(r.charge_count),
      charged: { amountCents: n(r.charged_cents), currency },
      outstanding: { amountCents: n(r.outstanding_cents), currency },
    }));
  }

  /**
   * API-01: GET /strata/schemes/{id}/payments — the scheme's receipts, newest first, with the amount allocated to
   * charges (read-only; recording a receipt stays POST /strata/payments). Line-level detail: committee "scheme
   * summary" and lot/own scope do not reach it (LedgerService.schemeDetailInReach).
   */
  async payments(schemeId: string, query: Record<string, unknown>) {
    await this.ledger.schemeDetailInReach(schemeId);
    const list = parseListQuery(query, PAYMENT_LIST);
    const qb = applyFilters(
      this.tx
        .selectFrom('strata.payments as p')
        .leftJoin('strata.lots as l', 'l.id', 'p.lot_id')
        .select(['p.id', 'p.scheme_id', 'p.lot_id', 'l.lot_number', 'p.payer_contact_id', 'p.amount_cents', 'p.method', 'p.provider', 'p.provider_ref', 'p.status', 'p.received_at', 'p.created_at'])
        .select(sql<string>`(SELECT coalesce(sum(a.amount_cents), 0) FROM strata.payment_allocations a WHERE a.payment_id = p.id)`.as('allocated_cents'))
        .where('p.scheme_id', '=', schemeId),
      list,
      PAYMENT_LIST,
    );
    const page = await listPage<Row>(qb, list, { secret: this.config.CURSOR_SECRET, tx: this.tx });
    const currency = (await this.tenant()).currency;
    return {
      ...page,
      data: page.data.map((r) => ({
        id: r.id,
        schemeId: r.scheme_id,
        lotId: r.lot_id ?? null,
        lotNumber: r.lot_number ?? null,
        payerContactId: r.payer_contact_id ?? null,
        amount: { amountCents: n(r.amount_cents), currency },
        allocated: { amountCents: n(r.allocated_cents), currency },
        method: r.method,
        provider: r.provider ?? null,
        providerRef: r.provider_ref ?? null,
        status: r.status,
        receivedAt: r.received_at instanceof Date ? r.received_at.toISOString() : r.received_at,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
      })),
    };
  }

  async levyRun(id: string) {
    const run = await this.tx.selectFrom('strata.levy_runs').selectAll().where('id', '=', id).executeTakeFirst();
    if (!run) throw Errors.notFound();
    await this.scheme(run.scheme_id as string, 'strata.ledger.read');
    return this.levyRunDto(run as Row);
  }

  /** Renders a levy notice PDF for a given notice id (VX-023). */
  async levyNoticePdf(noticeId: string): Promise<{ filename: string; pdf: Buffer }> {
    // BRD SF-06: the notice's scheme (or lot) must be in the caller's strata.levy.issue scope; 404 otherwise.
    const scope = scopeOf(currentContext()?.principal, 'strata.levy.issue');
    const row = await this.tx
      .selectFrom('strata.levy_notices as n')
      .innerJoin('strata.levy_runs as r', 'r.id', 'n.levy_run_id')
      .innerJoin('strata.schemes as s', 's.id', 'r.scheme_id')
      .innerJoin('strata.lots as l', 'l.id', 'n.lot_id')
      .select(['n.id', 'n.total_cents', 'n.pay_link_url', 'r.period_due_date', 's.name as scheme_name', 's.registration_no', 'l.lot_number', 'l.unit_label', 'l.crn'])
      .where('n.id', '=', noticeId)
      .where((eb) => scopeWhere(eb, { ...scope, ownLotsOf: undefined }, { scheme: 'r.scheme_id', lot: 'n.lot_id' }))
      .executeTakeFirst();
    if (!row) throw Errors.notFound('Levy notice not found');
    const currency = (await this.tenant()).currency;
    const due = isoDate(row.period_due_date);
    const total = `${(n(row.total_cents) / 100).toFixed(2)} ${currency}`;
    const pdf = renderTextPdf(`Levy Notice - ${row.scheme_name}`, [
      `Scheme: ${row.scheme_name} (${row.registration_no})`,
      `Lot: ${row.lot_number}${row.unit_label ? ` (${row.unit_label})` : ''}`,
      `Payment Reference (CRN): ${row.crn}`,
      `Due Date: ${due}`,
      `Total Due: ${total}`,
      `Pay Online: ${row.pay_link_url ?? '-'}`,
    ]);
    return { filename: `levy-notice-${row.lot_number}-${due}.pdf`, pdf };
  }

  /** Daily job body: runs every instalment whose issue date (due − lead_days) has arrived and has no run yet. */
  async runDueLevies() {
    const today = await this.today();
    const due = await sql<{ scheme_id: string; due_date: string }>`
      SELECT DISTINCT s.id AS scheme_id, i.due_date::text AS due_date
      FROM strata.levy_schedule_items i
      JOIN strata.levy_schedules ls ON ls.id = i.schedule_id AND ls.status = 'active'
      JOIN strata.schemes s ON s.id = ls.scheme_id AND s.deleted_at IS NULL
      WHERE i.due_date - s.lead_days <= ${today}::date AND i.due_date >= ${today}::date - 90
        AND NOT EXISTS (SELECT 1 FROM strata.levy_runs r WHERE r.scheme_id = s.id AND r.period_due_date = i.due_date)
      ORDER BY 1, 2`.execute(this.tx);
    const runs = [];
    for (const d of due.rows) runs.push((await this.runLevies(d.scheme_id, d.due_date, { system: true })).run.id);
    return runs;
  }

  // ---------------------------------------------------------------- charges

  async createSundry(input: { schemeId: string; lotId?: string; debtorContactId?: string; description: string; amountCents: number; dueDate: string }) {
    await this.scheme(input.schemeId, 'strata.levy.issue');
    if (!input.lotId && !input.debtorContactId) throw Errors.validation([{ path: '/lotId', code: 'REQUIRED', message: 'give a lotId or a debtorContactId' }]);
    const id = randomUUID();
    await this.tx.insertInto('strata.charges').values({ id, tenant_id: this.tenantId, scheme_id: input.schemeId, lot_id: input.lotId ?? null, debtor_contact_id: input.debtorContactId ?? null, type: 'sundry', description: input.description, amount_cents: input.amountCents, outstanding_cents: input.amountCents, due_date: input.dueDate }).execute();
    await this.ledger.sundry({ schemeId: input.schemeId, lotId: input.lotId, debtorContactId: input.debtorContactId, amountCents: input.amountCents, date: await this.today(), chargeId: id, memo: input.description });
    const c = await this.charge(id);
    await this.record('strata.charge.created', 'charge', id, c, { chargeId: id, schemeId: input.schemeId, lotId: input.lotId ?? null });
    return c;
  }

  async charge(id: string) {
    const c = await this.tx.selectFrom('strata.charges as c').leftJoin('strata.funds as f', 'f.id', 'c.fund_id').selectAll('c').select('f.type as fund_type').where('c.id', '=', id).executeTakeFirst();
    if (!c) throw Errors.notFound();
    return chargeDto(c, (await this.tenant()).currency);
  }

  async openCharges(lotId: string) {
    const rows = await this.tx.selectFrom('strata.charges as c').leftJoin('strata.funds as f', 'f.id', 'c.fund_id').selectAll('c').select('f.type as fund_type').where('c.lot_id', '=', lotId).where('c.outstanding_cents', '>', 0).where('c.status', 'not in', ['void', 'written_off']).orderBy('c.due_date').orderBy('c.id').execute();
    return rows as Row[];
  }

  /** Lot credit = CR balance on 2100 for the lot. */
  async lotCredit(lotId: string) {
    const r = await this.tx
      .selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .select(sql<string>`coalesce(sum(l.credit_cents - l.debit_cents), 0)`.as('c'))
      .where('l.lot_id', '=', lotId)
      .where('a.code', '=', '2100')
      .executeTakeFirstOrThrow();
    return n(r.c);
  }

  // ---------------------------------------------------------------- allocation

  private kindOf(c: Row): AllocatableCharge['kind'] {
    if (c.type === 'levy') return c.fund_type === 'capital_works' ? 'levy_capital_works' : 'levy_admin';
    return c.type === 'sundry' ? 'sundry' : c.type === 'penalty' ? 'penalty' : 'fee';
  }

  private async settle(allocations: Array<{ chargeId: string; amountCents: number }>, paymentId?: string) {
    for (const a of allocations) {
      if (paymentId) await this.tx.insertInto('strata.payment_allocations').values({ payment_id: paymentId, charge_id: a.chargeId, tenant_id: this.tenantId, amount_cents: a.amountCents }).execute();
      await this.tx
        .updateTable('strata.charges')
        .set({ outstanding_cents: sql`outstanding_cents - ${a.amountCents}`, status: sql`CASE WHEN outstanding_cents - ${a.amountCents} = 0 THEN 'paid' ELSE 'part_paid' END` })
        .where('id', '=', a.chargeId)
        .execute();
    }
  }

  private lineFor(c: Row, amountCents: number) {
    return { amountCents, account: (c.type === 'sundry' ? '1210' : '1200') as '1200' | '1210', fund: (c.fund_type ?? undefined) as Fund | undefined, chargeId: c.id as string };
  }

  /** Applies existing owner credit (2100) to the lot's open charges: DR 2100 / CR 1200 (FT-ST-08). */
  async applyCredit(schemeId: string, lotId: string, date: string) {
    await this.tx.selectFrom('strata.lots').select('id').where('id', '=', lotId).forUpdate().executeTakeFirst(); // FIX-09: one allocation per lot at a time
    const credit = await this.lotCredit(lotId);
    if (credit <= 0) return 0;
    const open = await this.openCharges(lotId);
    const { allocations } = allocatePayment(credit, open.map((c) => ({ chargeId: c.id, dueDate: isoDate(c.due_date), kind: this.kindOf(c), outstandingCents: n(c.outstanding_cents) })));
    if (!allocations.length) return 0;
    const used = allocations.reduce((s, a) => s + a.amountCents, 0);
    await this.ledger.post({
      schemeId,
      entryDate: date,
      sourceType: 'receipt',
      memo: 'Owner credit applied',
      lines: [{ accountCode: '2100', lotId, debitCents: used }, ...allocations.map((a) => { const c = open.find((o) => o.id === a.chargeId)!; const l = this.lineFor(c, a.amountCents); return { accountCode: l.account, lotId, fund: l.fund, chargeId: l.chargeId, creditCents: a.amountCents }; })],
    });
    await this.settle(allocations);
    return used;
  }

  /** Records a succeeded payment against a lot and allocates it (BR-ST-05/06). */
  async receive(input: { schemeId: string; lotId: string; amountCents: number; receivedAt: string; method: 'pay_link' | 'bank_transfer' | 'bpay_like' | 'manual' | 'direct_debit'; provider?: string; providerRef?: string; payerContactId?: string }) {
    if (input.provider && input.providerRef) {
      const dup = await this.tx.selectFrom('strata.payments').select('id').where('provider', '=', input.provider).where('provider_ref', '=', input.providerRef).executeTakeFirst();
      if (dup) return { created: false, payment: await this.payment(dup.id as string) };
    }
    // FIX-09: the lot row is locked, so two receipts for one lot allocate one after the other, never to the same charge.
    const lot = await this.tx.selectFrom('strata.lots').select(['id', 'scheme_id']).where('id', '=', input.lotId).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
    if (!lot || lot.scheme_id !== input.schemeId) throw Errors.validation([{ path: '/lotId', code: 'NOT_FOUND', message: 'lot not found in this scheme' }]);
    const id = randomUUID();
    await this.tx
      .insertInto('strata.payments')
      .values({ id, tenant_id: this.tenantId, scheme_id: input.schemeId, lot_id: input.lotId, payer_contact_id: input.payerContactId ?? null, amount_cents: input.amountCents, method: input.method, provider: input.provider ?? null, provider_ref: input.providerRef ?? null, status: 'succeeded', received_at: new Date(input.receivedAt) })
      .execute();
    const open = await this.openCharges(input.lotId);
    const { allocations, creditCents } = allocatePayment(input.amountCents, open.map((c) => ({ chargeId: c.id, dueDate: isoDate(c.due_date), kind: this.kindOf(c), outstandingCents: n(c.outstanding_cents) })));
    await this.ledger.receipt({ schemeId: input.schemeId, lotId: input.lotId, amountCents: input.amountCents, date: input.receivedAt.slice(0, 10), paymentId: id, allocations: allocations.map((a) => this.lineFor(open.find((o) => o.id === a.chargeId)!, a.amountCents)), memo: `Receipt (${input.method})` });
    await this.settle(allocations, id);
    const dto = await this.payment(id);
    await this.record('strata.payment.received', 'payment', id, dto, { paymentId: id, schemeId: input.schemeId, lotId: input.lotId, amountCents: input.amountCents, creditCents, method: input.method });
    return { created: true, payment: dto };
  }

  async payment(id: string) {
    const p = await this.tx.selectFrom('strata.payments').selectAll().where('id', '=', id).executeTakeFirst();
    if (!p) throw Errors.notFound();
    const currency = (await this.tenant()).currency;
    const allocs = await this.tx.selectFrom('strata.payment_allocations').select(['charge_id', 'amount_cents']).where('payment_id', '=', id).execute();
    const allocated = allocs.reduce((s, a) => s + n(a.amount_cents), 0);
    return {
      id: p.id,
      schemeId: p.scheme_id,
      lotId: p.lot_id,
      amount: { amountCents: n(p.amount_cents), currency },
      method: p.method,
      provider: p.provider,
      providerRef: p.provider_ref,
      status: p.status,
      receivedAt: p.received_at,
      allocations: allocs.map((a) => ({ chargeId: a.charge_id, amount: { amountCents: n(a.amount_cents), currency } })),
      credit: { amountCents: n(p.amount_cents) - allocated, currency },
    };
  }

  async manualReceipt(input: { schemeId: string; lotId: string; amountCents: number; receivedAt?: string; method?: 'manual' | 'bank_transfer' | 'bpay_like' }) {
    await this.scheme(input.schemeId, 'strata.payment.create');
    return this.receive({ ...input, method: input.method ?? 'manual', receivedAt: input.receivedAt ?? (await this.today()) });
  }

  // ---------------------------------------------------------------- pay links (public, token-scoped; SEC-18)

  async payLinkView(lotId: string) {
    const lot = await this.tx.selectFrom('strata.lots as l').innerJoin('strata.schemes as s', 's.id', 'l.scheme_id').select(['l.id', 'l.lot_number', 'l.crn', 's.name as scheme_name', 's.id as scheme_id']).where('l.id', '=', lotId).executeTakeFirst();
    if (!lot) throw Errors.notFound();
    const currency = (await this.tenant()).currency;
    const open = await this.openCharges(lotId);
    return {
      scheme: lot.scheme_name,
      lotNumber: lot.lot_number,
      crn: lot.crn,
      charges: open.map((c) => ({ id: c.id, description: c.description, dueDate: isoDate(c.due_date), outstanding: { amountCents: n(c.outstanding_cents), currency } })),
      total: { amountCents: open.reduce((s, c) => s + n(c.outstanding_cents), 0), currency },
    };
  }

  /** The charges a pay link may pay: only open charges of its own lot (SEC-18). */
  async payLinkCharges(lotId: string, chargeIds?: string[]) {
    const open = await this.openCharges(lotId);
    if (!chargeIds?.length) return open;
    const foreign = chargeIds.filter((id) => !open.some((c) => c.id === id));
    if (foreign.length) throw new AppError(403, 'FORBIDDEN', { detail: 'This payment link can only pay its own lot’s open charges' });
    return open.filter((c) => chargeIds.includes(c.id));
  }

  /** payment.succeeded webhook (INT-T-06): metadata carries tenant and lot; the provider payment id is the idempotency key. */
  async providerPayment(event: { data: { paymentId?: string; amountCents?: number; metadata?: { lotId?: string } } }, provider: string, receivedAt: string) {
    const lotId = event.data.metadata?.lotId;
    if (!lotId || !event.data.paymentId || !Number.isSafeInteger(event.data.amountCents)) return null;
    const lot = await this.tx.selectFrom('strata.lots').select(['scheme_id']).where('id', '=', lotId).executeTakeFirst();
    if (!lot) return null;
    return this.receive({ schemeId: lot.scheme_id as string, lotId, amountCents: event.data.amountCents!, receivedAt, method: 'pay_link', provider, providerRef: event.data.paymentId });
  }
}
