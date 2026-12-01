/**
 * Arrears & debt recovery (VX-025; docs/03-strata/ARREARS_AND_DEBT_RECOVERY.md, WF-08; BR-ST-08, BR-ST-09, BR-ST-11).
 *
 * Nightly job (ArrearsEscalationJob, 02:30 Brisbane), per scheme:
 *  1. Escalation: each lot's oldest overdue due date and balance → the highest level whose days AND minimum balance
 *     are met. If above the case's level: an ArrearsAction, a notice to every current owner (statutory, so opt-outs do
 *     not apply — PROPOSED, the same treatment as levy notices), a manager call task for `notice_and_task` levels, a fee
 *     charge (sundry, DR 1210 / CR 4200) when the level has one configured, and `strata.arrears.escalated`.
 *     A zero balance resolves the case (level 0); a resolved case that falls into arrears again is reopened.
 *  2. Penalties: simple interest on each overdue levy charge for the previous calendar month
 *     (domain/receivables.ts monthlyPenalty: principal × rate × days / 365, half-up), posted as a `penalty` charge
 *     (DR 1200 / CR 4100). Migration 0007 makes it once per (levy charge, month) however often the job runs.
 * Lots with an active payment plan or a case on hold are excluded from both (BR-ST-11).
 * FIX-09: before both, each active payment plan of the scheme is settled (settlePlans): receipts booked for the lot
 * since the plan started is set against the instalments in date order. Completed when it covers every instalment or
 * the lot owes nothing; broken when an instalment's due date has passed and what was received does not yet cover it
 * and every earlier one (no grace days); escalation and penalties then resume. Default used, not signed off (the doc
 * says only "missed instalment -> plan broken").
 * Hold and release are state changes with guards: only an open case can be held, only a held case released (to open);
 * a referred, resolved or written-off case cannot be held or released (409 INVALID_STATE).
 *
 * Referral: only an L3 case, not on hold (BR-ST-08 "eligible for referral"). The collections provider's status webhooks
 * update the referral (WebhooksController → applyReferralStatus).
 *
 * Thresholds and minimum balances are the documented defaults (14/35/60 days; $10/$10/$500), still PROPOSED pending
 * decision D-04, and configurable per scheme. Default fees are 0: the docs say "post fee charge if configured" and
 * give no default amount. The penalty policy is DEFAULT_PENALTY_POLICY (10 % p.a., 0 grace, $1 minimum; D-02).
 *
 * Every route is limited to schemes the caller can reach for its permission (scheme-scoped staff, RBAC.md); out of
 * scope is 404. The job runs without a principal and sees every scheme of the tenant.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { daysBetween, localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import type { PermissionKey } from '../../auth/rbac/catalog.generated';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { DB, TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Db, type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { NotificationsService } from '../../platform/notifications/notifications.service';
import { DEFAULT_PENALTY_POLICY, monthlyPenalty } from '../domain/receivables';
import { LedgerService } from '../ledger/ledger.service';

export const ARREARS_JOB = 'strata-arrears-escalation';

export type ArrearsLevelAction = 'notice' | 'notice_and_task' | 'eligible_for_referral';

export interface ArrearsLevelRule {
  level: 1 | 2 | 3;
  daysOverdue: number;
  /** The lot's overdue balance must be at least this for the level to apply (docs "Min balance"). */
  minBalanceCents?: number;
  feeCents: number;
  templateKey: string;
  action?: ArrearsLevelAction;
}

/** Documented defaults (ARREARS_AND_DEBT_RECOVERY.md, BR-ST-08); PROPOSED pending decision D-04. */
export const DEFAULT_ARREARS_LEVELS: ArrearsLevelRule[] = [
  { level: 1, daysOverdue: 14, minBalanceCents: 1_000, feeCents: 0, templateKey: 'arrears.l1', action: 'notice' },
  { level: 2, daysOverdue: 35, minBalanceCents: 1_000, feeCents: 0, templateKey: 'arrears.l2', action: 'notice_and_task' },
  { level: 3, daysOverdue: 60, minBalanceCents: 50_000, feeCents: 0, templateKey: 'arrears.l3', action: 'eligible_for_referral' },
];

/** The highest level whose days-overdue and minimum-balance thresholds are both met (0 = none). */
export function targetArrearsLevel(maxDaysOverdue: number, balanceCents: number, levels: readonly ArrearsLevelRule[]): 0 | 1 | 2 | 3 {
  let target: 0 | 1 | 2 | 3 = 0;
  for (const r of [...levels].sort((a, b) => a.daysOverdue - b.daysOverdue)) {
    if (maxDaysOverdue >= r.daysOverdue && balanceCents >= (r.minBalanceCents ?? 0) && r.level > target) target = r.level;
  }
  return target;
}

/** The calendar month before the one `today` falls in, as ISO dates. */
export function previousMonth(today: string): { start: string; end: string } {
  const first = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const end = new Date(first.getTime() - 86_400_000);
  return { start: `${end.toISOString().slice(0, 7)}-01`, end: end.toISOString().slice(0, 10) };
}

/** Referral statuses a provider may report (ARREARS_AND_DEBT_RECOVERY.md "Referral"). */
export const REFERRAL_STATUSES = ['pending', 'sent', 'acknowledged', 'in_progress', 'settled', 'closed', 'withdrawn'] as const;

const money = (cents: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
type Fund = 'admin' | 'capital_works';

@Injectable()
export class ArrearsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  /** Today in the tenant's timezone (not UTC): a charge is overdue from the tenant's local date. */
  async today(): Promise<string> {
    const t = await this.tx.selectFrom('platform.tenants').select('timezone').where('id', '=', this.tenantId).executeTakeFirst();
    return localDate(this.clock.now(), (t?.timezone as string | undefined) ?? 'Australia/Brisbane');
  }

  /** The scheme, if the caller can reach it for `permission`; 404 otherwise. */
  private async scheme(schemeId: string, permission: PermissionKey = 'strata.arrears.manage') {
    const scope = scopeOf(currentContext()?.principal, permission);
    const s = await this.tx
      .selectFrom('strata.schemes')
      .select(['id', 'name'])
      .where('id', '=', schemeId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' }))
      .executeTakeFirst();
    if (!s) throw Errors.notFound('Scheme not found');
    return s;
  }

  /** An arrears case whose scheme the caller can reach for `permission`; 404 otherwise. */
  private async caseRow(caseId: string, permission: PermissionKey) {
    const c = await this.tx
      .selectFrom('strata.arrears_cases as c')
      .innerJoin('strata.lots as l', 'l.id', 'c.lot_id')
      .selectAll('c')
      .select(['l.scheme_id', 'l.lot_number'])
      .where('c.id', '=', caseId)
      .executeTakeFirst();
    if (!c) throw Errors.notFound('Arrears case not found');
    await this.scheme(c.scheme_id as string, permission).catch(() => {
      throw Errors.notFound('Arrears case not found');
    });
    return c;
  }

  async getPolicy(schemeId: string) {
    await this.scheme(schemeId);
    const row = await this.tx.selectFrom('strata.arrears_policies').selectAll().where('scheme_id', '=', schemeId).executeTakeFirst();
    return { schemeId, levels: (row?.levels as ArrearsLevelRule[] | undefined) ?? DEFAULT_ARREARS_LEVELS, isDefault: !row };
  }

  async upsertPolicy(schemeId: string, levels: ArrearsLevelRule[]) {
    await this.scheme(schemeId);
    const existing = await this.tx.selectFrom('strata.arrears_policies').select('id').where('scheme_id', '=', schemeId).executeTakeFirst();
    if (existing) {
      await this.tx.updateTable('strata.arrears_policies').set({ levels: JSON.stringify(levels) }).where('id', '=', existing.id).execute();
    } else {
      await this.tx.insertInto('strata.arrears_policies').values({ id: randomUUID(), tenant_id: this.tenantId, scheme_id: schemeId, levels: JSON.stringify(levels) }).execute();
    }
    await this.changes.record(this.tx, { action: 'strata.arrears.policy_updated', entityType: 'scheme', entityId: schemeId, after: { levels } }, { type: 'strata.arrears.policy_updated', subject: { type: 'scheme', id: schemeId }, data: { schemeId } });
    return { schemeId, levels, isDefault: false };
  }

  async listCases(schemeId: string) {
    await this.scheme(schemeId);
    const rows = await this.tx
      .selectFrom('strata.arrears_cases as c')
      .innerJoin('strata.lots as l', 'l.id', 'c.lot_id')
      .select(['c.id', 'c.lot_id', 'l.lot_number', 'l.unit_label', 'c.level', 'c.status', 'c.hold_reason', 'c.balance_cents', 'c.updated_at'])
      .where('l.scheme_id', '=', schemeId)
      .orderBy('c.balance_cents', 'desc')
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        lotId: r.lot_id,
        lotNumber: r.lot_number,
        unitLabel: r.unit_label,
        level: Number(r.level),
        status: r.status,
        holdReason: r.hold_reason ?? null,
        balanceCents: Number(r.balance_cents),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : r.updated_at,
      })),
    };
  }

  /** Lots excluded from escalation and penalties: an active payment plan or a case on hold (BR-ST-11). */
  private async excluded(lotId: string): Promise<boolean> {
    const held = await this.tx.selectFrom('strata.arrears_cases').select('id').where('lot_id', '=', lotId).where('status', '=', 'on_hold').executeTakeFirst();
    if (held) return true;
    const plan = await this.tx.selectFrom('strata.payment_plans').select('id').where('lot_id', '=', lotId).where('status', '=', 'active').executeTakeFirst();
    return Boolean(plan);
  }

  /**
   * FIX-09: settles every active payment plan on the scheme's lots (see the header). Returns how many ended. Safe to run
   * any number of times: a plan ends once and is then no longer active.
   */
  async settlePlans(schemeId: string) {
    const plans = await this.tx
      .selectFrom('strata.payment_plans as p')
      .innerJoin('strata.lots as l', 'l.id', 'p.lot_id')
      .select(['p.id', 'p.lot_id', 'p.instalments', 'p.created_at'])
      .where('l.scheme_id', '=', schemeId)
      .where('p.status', '=', 'active')
      .forUpdate()
      .execute();
    let completed = 0;
    let broken = 0;
    if (!plans.length) return { completed, broken };
    const today = await this.today();
    for (const plan of plans) {
      const lotId = plan.lot_id as string;
      const received = await this.tx
        .selectFrom('strata.payments')
        .select(sql<string>`coalesce(sum(amount_cents), 0)`.as('s'))
        .where('lot_id', '=', lotId)
        .where('status', 'in', ['succeeded', 'reconciled'])
        .where('created_at', '>=', plan.created_at as Date) // booked since the plan started
        .executeTakeFirstOrThrow();
      const owing = await this.tx
        .selectFrom('strata.charges')
        .select(sql<string>`coalesce(sum(outstanding_cents), 0)`.as('s'))
        .where('lot_id', '=', lotId)
        .where('outstanding_cents', '>', 0)
        .where('status', 'not in', ['paid', 'written_off', 'void'])
        .executeTakeFirstOrThrow();
      const instalments = (typeof plan.instalments === 'string' ? JSON.parse(plan.instalments) : plan.instalments) as Array<{ dueDate: string; amountCents: number }>;
      const outcome = planOutcome(instalments, Number(received.s), Number(owing.s), today);
      if (outcome.status === 'active') continue;
      await this.tx.updateTable('strata.payment_plans').set({ status: outcome.status, ended_at: this.clock.now(), end_reason: outcome.reason }).where('id', '=', plan.id).execute();
      await this.changes.record(
        this.tx,
        { action: `strata.payment_plan.${outcome.status}`, entityType: 'payment_plan', entityId: plan.id as string, before: { status: 'active' }, after: { status: outcome.status, reason: outcome.reason, receivedCents: Number(received.s) } },
        { type: `strata.payment_plan.${outcome.status}`, subject: { type: 'payment_plan', id: plan.id as string }, data: { lotId, status: outcome.status, reason: outcome.reason } },
      );
      if (outcome.status === 'completed') completed++;
      else broken++;
    }
    return { completed, broken };
  }

  /** opts.plansSettled: the caller (the nightly job) already ran settlePlans for this scheme in this transaction. */
  async evaluateScheme(schemeId: string, opts: { plansSettled?: boolean } = {}) {
    const scheme = await this.scheme(schemeId);
    if (!opts.plansSettled) await this.settlePlans(schemeId);
    const policy = await this.getPolicy(schemeId);
    const today = await this.today();
    const lots = await this.tx.selectFrom('strata.lots').select(['id', 'lot_number']).where('scheme_id', '=', schemeId).where('deleted_at', 'is', null).execute();
    let escalated = 0;
    let resolved = 0;

    for (const lot of lots) {
      const charges = await this.tx
        .selectFrom('strata.charges')
        .select(['id', 'outstanding_cents', 'due_date'])
        .where('lot_id', '=', lot.id)
        .where('outstanding_cents', '>', 0)
        .where('status', 'not in', ['paid', 'written_off', 'void'])
        .execute();
      // Only overdue amounts count (not-yet-due charges are not arrears).
      const overdue = charges.filter((c) => daysBetween(iso(c.due_date), today) > 0);
      const balance = overdue.reduce((s, c) => s + Number(c.outstanding_cents), 0);
      const maxDays = overdue.reduce((m, c) => Math.max(m, daysBetween(iso(c.due_date), today)), 0);

      const existing = await this.tx.selectFrom('strata.arrears_cases').selectAll().where('lot_id', '=', lot.id).executeTakeFirst();
      if (balance <= 0) {
        if (existing && existing.status === 'open') {
          await this.tx.updateTable('strata.arrears_cases').set({ status: 'resolved', level: 0, balance_cents: 0, updated_at: this.clock.now() }).where('id', '=', existing.id).execute();
          await this.changes.record(this.tx, { action: 'strata.arrears.resolved', entityType: 'arrears_case', entityId: existing.id as string, before: { level: Number(existing.level) }, after: { level: 0, status: 'resolved' } }, { type: 'strata.arrears.resolved', subject: { type: 'arrears_case', id: existing.id as string }, data: { schemeId, lotId: lot.id } });
          resolved++;
        }
        continue;
      }

      if (existing?.status === 'referred' || (await this.excluded(lot.id as string))) {
        if (existing) await this.tx.updateTable('strata.arrears_cases').set({ balance_cents: balance, updated_at: this.clock.now() }).where('id', '=', existing.id).execute();
        continue;
      }

      const target = targetArrearsLevel(maxDays, balance, policy.levels);
      if (target === 0) {
        if (existing) await this.tx.updateTable('strata.arrears_cases').set({ balance_cents: balance, updated_at: this.clock.now() }).where('id', '=', existing.id).execute();
        continue;
      }

      const caseId = (existing?.id as string | undefined) ?? randomUUID();
      // A resolved case that falls into arrears again starts from level 0.
      const currentLevel = existing && existing.status !== 'resolved' ? Number(existing.level) : 0;
      const level = Math.max(currentLevel, target);
      if (!existing) {
        await this.tx.insertInto('strata.arrears_cases').values({ id: caseId, tenant_id: this.tenantId, lot_id: lot.id, level, status: 'open', balance_cents: balance, updated_at: this.clock.now() }).execute();
      } else {
        await this.tx.updateTable('strata.arrears_cases').set({ level, status: 'open', balance_cents: balance, updated_at: this.clock.now() }).where('id', '=', caseId).execute();
      }
      if (target <= currentLevel) continue;

      const rule = policy.levels.find((l) => l.level === target)!;
      const feeChargeId = rule.feeCents > 0 ? await this.feeCharge(schemeId, lot.id as string, rule, today) : null;
      const notificationId = await this.notice(lot.id as string, rule, { scheme: scheme.name, lotNumber: String(lot.lot_number), balance: money(balance), days: maxDays, level: target }, today);
      if ((rule.action ?? 'notice') === 'notice_and_task') {
        await this.tx
          .insertInto('platform.tasks')
          .values({ id: randomUUID(), tenant_id: this.tenantId, title: `Call the owner of lot ${lot.lot_number} about arrears (L${target})`, description: `${scheme.name}: ${money(balance)} overdue, ${maxDays} days.`, priority: 'high', entity_type: 'arrears_case', entity_id: caseId, source: 'automation', rule_key: `arrears.l${target}` })
          .execute();
      }
      await this.tx
        .insertInto('strata.arrears_actions')
        .values({ id: randomUUID(), tenant_id: this.tenantId, case_id: caseId, level: target, action: `escalate_l${target}`, notification_id: notificationId, fee_charge_id: feeChargeId })
        .execute();
      await this.changes.record(
        this.tx,
        { action: 'strata.arrears.escalate', entityType: 'arrears_case', entityId: caseId, before: { level: currentLevel }, after: { lotId: lot.id, level: target, balanceCents: balance } },
        { type: 'strata.arrears.escalated', subject: { type: 'arrears_case', id: caseId }, data: { schemeId, lotId: lot.id, level: target, balanceCents: balance, daysOverdue: maxDays } },
      );
      escalated++;
    }

    return { schemeId, escalated, resolved };
  }

  /** A configured level fee: a sundry charge on the lot, posted DR 1210 / CR 4200 (ARREARS_AND_DEBT_RECOVERY.md step 3). */
  private async feeCharge(schemeId: string, lotId: string, rule: ArrearsLevelRule, today: string): Promise<string> {
    const id = randomUUID();
    const description = `Arrears L${rule.level} fee`;
    await this.tx
      .insertInto('strata.charges')
      .values({ id, tenant_id: this.tenantId, scheme_id: schemeId, lot_id: lotId, type: 'sundry', description, amount_cents: rule.feeCents, outstanding_cents: rule.feeCents, due_date: today, status: 'issued' })
      .execute();
    await this.ledger.sundry({ schemeId, lotId, amountCents: rule.feeCents, date: today, chargeId: id, memo: description });
    return id;
  }

  /** Sends the level's notice to every current owner of the lot; returns the first notification id (null if no owner). */
  private async notice(lotId: string, rule: ArrearsLevelRule, data: Record<string, unknown>, today: string): Promise<string | null> {
    const owners = await this.tx
      .selectFrom('strata.ownerships')
      .select('contact_id')
      .distinct()
      .where('lot_id', '=', lotId)
      .where('valid_from', '<=', today)
      .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today)]))
      .execute();
    let first: string | null = null;
    for (const o of owners) {
      const sent = await this.notifications.notify({ contactId: o.contact_id as string, templateKey: rule.templateKey, category: 'statutory', data });
      first ??= sent[0]?.id ?? null;
    }
    return first;
  }

  /**
   * Penalty interest for the previous calendar month on every overdue levy charge of the scheme (BR-ST-09, FT-ST-13).
   * At most once per (levy charge, month): the insert is skipped by the charges_penalty_once index on a re-run.
   */
  async postPenalties(schemeId: string, opts: { plansSettled?: boolean } = {}) {
    await this.scheme(schemeId);
    if (!opts.plansSettled) await this.settlePlans(schemeId); // a plan broken today no longer shields the lot from this month's penalty
    const today = await this.today();
    const { start, end } = previousMonth(today);
    const funds = new Map((await this.tx.selectFrom('strata.funds').select(['id', 'type']).where('scheme_id', '=', schemeId).execute()).map((f) => [f.id as string, f.type as Fund]));
    const levies = await this.tx
      .selectFrom('strata.charges')
      .select(['id', 'lot_id', 'fund_id', 'outstanding_cents', 'due_date'])
      .where('scheme_id', '=', schemeId)
      .where('type', '=', 'levy')
      .where('lot_id', 'is not', null)
      .where('outstanding_cents', '>', 0)
      .where('status', 'not in', ['paid', 'written_off', 'void'])
      .where('due_date', '<', end)
      .execute();
    let posted = 0;
    let totalCents = 0;
    for (const c of levies) {
      const lotId = c.lot_id as string;
      if (await this.excluded(lotId)) continue;
      const amount = monthlyPenalty({ principalOutstandingCents: Number(c.outstanding_cents), dueDate: iso(c.due_date), monthStart: start, monthEnd: end, policy: DEFAULT_PENALTY_POLICY });
      if (amount <= 0) continue;
      const id = randomUUID();
      const inserted = await sql<{ id: string }>`
        INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, fund_id, description, amount_cents, outstanding_cents, due_date, status, penalty_of, penalty_period)
        VALUES (${id}, ${this.tenantId}, ${schemeId}, ${lotId}, 'penalty', ${c.fund_id ?? null}, ${`Penalty interest ${start.slice(0, 7)}`}, ${amount}, ${amount}, ${today}, 'issued', ${c.id}, ${start})
        ON CONFLICT (penalty_of, penalty_period) WHERE type = 'penalty' AND penalty_of IS NOT NULL DO NOTHING
        RETURNING id`.execute(this.tx);
      if (!inserted.rows[0]) continue; // already charged for this month
      await this.ledger.penalty({ schemeId, lotId, fund: c.fund_id ? funds.get(c.fund_id as string) : undefined, amountCents: amount, date: today, chargeId: id, memo: `Penalty interest ${start.slice(0, 7)}` });
      posted++;
      totalCents += amount;
    }
    if (posted) {
      await this.changes.record(this.tx, { action: 'strata.penalties.posted', entityType: 'scheme', entityId: schemeId, after: { period: start, charges: posted, totalCents } }, { type: 'strata.penalties.posted', subject: { type: 'scheme', id: schemeId }, data: { schemeId, period: start, charges: posted, totalCents } });
    }
    return { schemeId, period: start, posted, totalCents };
  }

  async setHold(caseId: string, hold: boolean, reason?: string) {
    await this.tx.selectFrom('strata.arrears_cases').select('id').where('id', '=', caseId).forUpdate().executeTakeFirst(); // read the state under the lock
    const c = await this.caseRow(caseId, 'strata.arrears.manage');
    // FIX-09: only open -> on_hold and on_hold -> open. A referred case stays with the collector; a resolved or
    // written-off case has nothing to hold.
    const from = hold ? 'open' : 'on_hold';
    if (c.status !== from) {
      throw new AppError(409, 'INVALID_STATE', { detail: hold ? `only an open case can be put on hold; this one is ${c.status}` : `only a case on hold can be released; this one is ${c.status}` });
    }
    const nextStatus = hold ? 'on_hold' : 'open';
    await this.tx.updateTable('strata.arrears_cases').set({ status: nextStatus, hold_reason: hold ? (reason ?? 'Dispute hold') : null, updated_at: this.clock.now() }).where('id', '=', caseId).execute();
    await this.changes.record(
      this.tx,
      { action: hold ? 'strata.arrears.hold' : 'strata.arrears.release', entityType: 'arrears_case', entityId: caseId, before: { status: c.status }, after: { status: nextStatus, reason } },
      { type: hold ? 'strata.arrears.held' : 'strata.arrears.released', subject: { type: 'arrears_case', id: caseId }, data: { caseId, status: nextStatus } },
    );
    return { id: caseId, status: nextStatus, holdReason: hold ? (reason ?? 'Dispute hold') : null };
  }

  async createPaymentPlan(lotId: string, instalments: Array<{ dueDate: string; amountCents: number }>) {
    const lot = await this.tx.selectFrom('strata.lots').select(['id', 'scheme_id']).where('id', '=', lotId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!lot) throw Errors.notFound('Lot not found');
    await this.scheme(lot.scheme_id as string).catch(() => {
      throw Errors.notFound('Lot not found');
    });
    // FIX-09: one active plan per lot; instalments in date order, none already past.
    await this.tx.selectFrom('strata.lots').select('id').where('id', '=', lotId).forUpdate().executeTakeFirst();
    const active = await this.tx.selectFrom('strata.payment_plans').select('id').where('lot_id', '=', lotId).where('status', '=', 'active').executeTakeFirst();
    if (active) throw new AppError(409, 'PLAN_ALREADY_ACTIVE', { detail: 'the lot already has an active payment plan' });
    const today = await this.today();
    const errors = instalments.flatMap((it, i) => [
      ...(it.dueDate < today ? [{ path: `/instalments/${i}/dueDate`, code: 'IN_THE_PAST', message: 'an instalment cannot be due before today' }] : []),
      ...(i > 0 && it.dueDate <= instalments[i - 1]!.dueDate ? [{ path: `/instalments/${i}/dueDate`, code: 'NOT_IN_ORDER', message: 'instalments must be in date order, one per date' }] : []),
    ]);
    if (errors.length) throw Errors.validation(errors);
    const id = randomUUID();
    await this.tx.insertInto('strata.payment_plans').values({ id, tenant_id: this.tenantId, lot_id: lotId, instalments: JSON.stringify(instalments), status: 'active', created_at: this.clock.now() }).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.payment_plan.create', entityType: 'payment_plan', entityId: id, after: { lotId, instalments } },
      { type: 'strata.payment_plan.created', subject: { type: 'payment_plan', id }, data: { lotId } },
    );
    return { id, lotId, status: 'active', instalments };
  }

  async referToCollections(caseId: string) {
    const c = await this.caseRow(caseId, 'strata.arrears.refer');
    if (c.status === 'referred') throw new AppError(409, 'INVALID_STATE', { detail: 'case is already referred' });
    if (c.status === 'on_hold') throw new AppError(409, 'INVALID_STATE', { detail: 'cannot refer a case on hold' });
    if (Number(c.level) < 3) throw new AppError(409, 'INVALID_STATE', { detail: 'only an L3 case is eligible for referral' });

    // Mock collections contract (apps/mocks): reference + amountCents; metadata is echoed back on status webhooks so
    // the webhook endpoint can find the tenant (as for payments).
    const res = await fetch(`${this.config.COLLECTIONS_PROVIDER_URL}/referrals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reference: c.id, amountCents: Number(c.balance_cents), schemeId: c.scheme_id, lotId: c.lot_id, metadata: { tenantId: this.tenantId, caseId: c.id } }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      throw new AppError(502, 'EXTERNAL_PROVIDER_ERROR', { detail: 'collections provider unreachable' });
    });
    if (!res.ok) throw new AppError(502, 'EXTERNAL_PROVIDER_ERROR', { detail: `collections provider returned ${res.status}` });
    const data = (await res.json()) as { id?: string; status?: string };

    const refId = randomUUID();
    const status = data.status && (REFERRAL_STATUSES as readonly string[]).includes(data.status) ? data.status : 'sent';
    await this.tx
      .insertInto('strata.debt_referrals')
      .values({ id: refId, tenant_id: this.tenantId, case_id: caseId, provider: 'mock', external_id: data.id ?? null, status, amount_cents: Number(c.balance_cents) })
      .execute();
    await this.tx.updateTable('strata.arrears_cases').set({ status: 'referred', updated_at: this.clock.now() }).where('id', '=', caseId).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.arrears.refer', entityType: 'arrears_case', entityId: caseId, after: { status: 'referred', externalId: data.id } },
      { type: 'strata.arrears.referred', subject: { type: 'arrears_case', id: caseId }, data: { caseId, referralId: refId, externalId: data.id } },
    );
    return { id: refId, caseId, externalId: data.id ?? null, status };
  }

  /** A provider status webhook (FT-ST-14): moves the referral to the reported status. Returns false if unknown. */
  async applyReferralStatus(provider: string, externalId: string, to: string): Promise<boolean> {
    if (!(REFERRAL_STATUSES as readonly string[]).includes(to)) throw Errors.validation([{ path: '/data/to', code: 'INVALID', message: 'unknown referral status' }]);
    const ref = await this.tx.selectFrom('strata.debt_referrals').selectAll().where('provider', '=', provider).where('external_id', '=', externalId).executeTakeFirst();
    if (!ref) return false;
    if (ref.status === to) return true;
    await this.tx.updateTable('strata.debt_referrals').set({ status: to }).where('id', '=', ref.id).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.referral.status_changed', entityType: 'debt_referral', entityId: ref.id as string, before: { status: ref.status }, after: { status: to } },
      { type: 'strata.referral.status_changed', subject: { type: 'debt_referral', id: ref.id as string }, data: { referralId: ref.id, caseId: ref.case_id, from: ref.status, to } },
    );
    return true;
  }
}

@Injectable()
export class ArrearsEscalationJob {
  readonly name = ARREARS_JOB;
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly arrears: ArrearsService,
  ) {}

  async run() {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', '=', 'active').where(sql<boolean>`'strata' = ANY(products)`).execute();
    let schemesEvaluated = 0;
    let escalated = 0;
    let penalties = 0;
    for (const t of tenants) {
      await this.tenantTx.run(
        async (trx) => {
          const schemes = await trx.selectFrom('strata.schemes').select('id').where('deleted_at', 'is', null).execute();
          for (const s of schemes) {
            await this.arrears.settlePlans(s.id as string); // FIX-09: once, before penalties and escalation
            penalties += (await this.arrears.postPenalties(s.id as string, { plansSettled: true })).posted;
            escalated += (await this.arrears.evaluateScheme(s.id as string, { plansSettled: true })).escalated;
            schemesEvaluated++;
          }
        },
        { tenantId: t.id as string },
      );
    }
    return { tenants: tenants.length, schemesEvaluated, escalated, penalties };
  }
}

/**
 * FIX-09: a payment plan's state from what was received since it started (cents) and what the lot still owes.
 * Instalments are taken in date order; one is missed once its due date is before today and the cumulative amount due
 * up to it exceeds what was received. Exported for unit tests.
 */
export function planOutcome(instalments: Array<{ dueDate: string; amountCents: number }>, receivedCents: number, owingCents: number, today: string): { status: 'active' | 'completed' | 'broken'; reason: string | null } {
  const ordered = [...instalments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const total = ordered.reduce((s, i) => s + i.amountCents, 0);
  if (owingCents <= 0) return { status: 'completed', reason: 'the lot owes nothing' };
  if (receivedCents >= total) return { status: 'completed', reason: 'every instalment was paid' };
  let due = 0;
  for (const it of ordered) {
    due += it.amountCents;
    if (it.dueDate < today && receivedCents < due) return { status: 'broken', reason: `instalment due ${it.dueDate} missed: ${due} c due by then, ${receivedCents} c received` };
  }
  return { status: 'active', reason: null };
}
