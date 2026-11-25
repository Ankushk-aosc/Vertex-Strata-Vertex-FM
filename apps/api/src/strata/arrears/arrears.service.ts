import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { daysBetween, localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { DB, TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Db, type Tx } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';

export const ARREARS_JOB = 'strata-arrears-escalation';

export interface ArrearsLevelRule {
  level: 1 | 2 | 3;
  daysOverdue: number;
  feeCents: number;
  templateKey: string;
}

/** PROPOSED defaults pending PO decision D-04. */
export const DEFAULT_ARREARS_LEVELS: ArrearsLevelRule[] = [
  { level: 1, daysOverdue: 7, feeCents: 0, templateKey: 'arrears.l1' },
  { level: 2, daysOverdue: 21, feeCents: 2500, templateKey: 'arrears.l2' },
  { level: 3, daysOverdue: 45, feeCents: 5000, templateKey: 'arrears.l3' },
];

export function targetArrearsLevel(maxDaysOverdue: number, levels: readonly ArrearsLevelRule[]): 0 | 1 | 2 | 3 {
  let target: 0 | 1 | 2 | 3 = 0;
  for (const r of [...levels].sort((a, b) => a.daysOverdue - b.daysOverdue)) {
    if (maxDaysOverdue >= r.daysOverdue) target = r.level;
  }
  return target;
}

@Injectable()
export class ArrearsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  async getPolicy(schemeId: string) {
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
    const row = await this.tx.selectFrom('strata.arrears_policies').selectAll().where('scheme_id', '=', schemeId).executeTakeFirst();
    return { schemeId, levels: (row?.levels as ArrearsLevelRule[] | undefined) ?? DEFAULT_ARREARS_LEVELS, isDefault: !row };
  }

  async upsertPolicy(schemeId: string, levels: ArrearsLevelRule[]) {
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');

    const existing = await this.tx.selectFrom('strata.arrears_policies').select('id').where('scheme_id', '=', schemeId).executeTakeFirst();
    if (existing) {
      await this.tx.updateTable('strata.arrears_policies').set({ levels: JSON.stringify(levels) }).where('id', '=', existing.id).execute();
    } else {
      await this.tx.insertInto('strata.arrears_policies').values({ id: randomUUID(), tenant_id: this.tenantId, scheme_id: schemeId, levels: JSON.stringify(levels) }).execute();
    }
    return { schemeId, levels, isDefault: false };
  }

  async listCases(schemeId: string) {
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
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

  async evaluateScheme(schemeId: string) {
    const policy = await this.getPolicy(schemeId);
    const today = localDate(this.clock.now(), 'UTC');
    const lots = await this.tx.selectFrom('strata.lots').select(['id']).where('scheme_id', '=', schemeId).where('deleted_at', 'is', null).execute();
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

      const totalOutstanding = charges.reduce((s, c) => s + Number(c.outstanding_cents), 0);
      let maxDays = 0;
      for (const c of charges) {
        const due = c.due_date instanceof Date ? c.due_date.toISOString().slice(0, 10) : String(c.due_date);
        maxDays = Math.max(maxDays, daysBetween(due, today));
      }

      const existing = await this.tx.selectFrom('strata.arrears_cases').selectAll().where('lot_id', '=', lot.id).executeTakeFirst();
      if (totalOutstanding <= 0) {
        if (existing && existing.status === 'open') {
          await this.tx.updateTable('strata.arrears_cases').set({ status: 'resolved', balance_cents: 0, updated_at: this.clock.now() }).where('id', '=', existing.id).execute();
          resolved++;
        }
        continue;
      }

      const activePlan = await this.tx.selectFrom('strata.payment_plans').select('id').where('lot_id', '=', lot.id).where('status', '=', 'active').executeTakeFirst();
      if (existing?.status === 'on_hold' || existing?.status === 'referred' || activePlan) {
        if (existing) {
          await this.tx.updateTable('strata.arrears_cases').set({ balance_cents: totalOutstanding, updated_at: this.clock.now() }).where('id', '=', existing.id).execute();
        }
        continue;
      }

      const targetLevel = targetArrearsLevel(maxDays, policy.levels);
      if (targetLevel === 0) continue;

      const caseId = existing?.id ?? randomUUID();
      const currentLevel = existing ? Number(existing.level) : 0;
      if (!existing) {
        await this.tx
          .insertInto('strata.arrears_cases')
          .values({ id: caseId, tenant_id: this.tenantId, lot_id: lot.id, level: targetLevel, status: 'open', balance_cents: totalOutstanding, updated_at: this.clock.now() })
          .execute();
      } else {
        await this.tx
          .updateTable('strata.arrears_cases')
          .set({ level: Math.max(currentLevel, targetLevel), balance_cents: totalOutstanding, updated_at: this.clock.now() })
          .where('id', '=', caseId)
          .execute();
      }

      if (targetLevel > currentLevel) {
        const rule = policy.levels.find((l) => l.level === targetLevel);
        let feeChargeId: string | null = null;
        if (rule && rule.feeCents > 0) {
          feeChargeId = randomUUID();
          await this.tx
            .insertInto('strata.charges')
            .values({
              id: feeChargeId,
              tenant_id: this.tenantId,
              scheme_id: schemeId,
              lot_id: lot.id,
              type: 'fee',
              description: `Arrears notice L${targetLevel} fee`,
              amount_cents: rule.feeCents,
              outstanding_cents: rule.feeCents,
              due_date: today,
              status: 'issued',
            })
            .execute();
        }
        await this.tx
          .insertInto('strata.arrears_actions')
          .values({ id: randomUUID(), tenant_id: this.tenantId, case_id: caseId, level: targetLevel, action: `escalate_l${targetLevel}`, fee_charge_id: feeChargeId })
          .execute();

        await this.changes.record(
          this.tx,
          { action: 'strata.arrears.escalate', entityType: 'arrears_case', entityId: caseId, after: { lotId: lot.id, level: targetLevel, balanceCents: totalOutstanding } },
          { type: 'strata.arrears.escalated', subject: { type: 'arrears_case', id: caseId }, data: { schemeId, lotId: lot.id, level: targetLevel, balanceCents: totalOutstanding } },
        );
        escalated++;
      }
    }

    return { schemeId, escalated, resolved };
  }

  async setHold(caseId: string, hold: boolean, reason?: string) {
    const c = await this.tx.selectFrom('strata.arrears_cases').selectAll().where('id', '=', caseId).executeTakeFirst();
    if (!c) throw Errors.notFound('Arrears case not found');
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
    const lot = await this.tx.selectFrom('strata.lots').select('id').where('id', '=', lotId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!lot) throw Errors.notFound('Lot not found');
    const id = randomUUID();
    await this.tx.insertInto('strata.payment_plans').values({ id, tenant_id: this.tenantId, lot_id: lotId, instalments: JSON.stringify(instalments), status: 'active' }).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.payment_plan.create', entityType: 'payment_plan', entityId: id, after: { lotId, instalments } },
      { type: 'strata.payment_plan.created', subject: { type: 'payment_plan', id }, data: { lotId } },
    );
    return { id, lotId, status: 'active', instalments };
  }

  async referToCollections(caseId: string) {
    const c = await this.tx.selectFrom('strata.arrears_cases').selectAll().where('id', '=', caseId).executeTakeFirst();
    if (!c) throw Errors.notFound('Arrears case not found');
    if (c.status === 'referred') throw new AppError(409, 'INVALID_STATE', { detail: 'case is already referred' });
    if (c.status === 'on_hold') throw new AppError(409, 'INVALID_STATE', { detail: 'cannot refer a case on hold' });

    const res = await fetch(`${this.config.COLLECTIONS_PROVIDER_URL}/referrals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ caseId: c.id, lotId: c.lot_id, amountCents: Number(c.balance_cents) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new AppError(502, 'EXTERNAL_PROVIDER_ERROR', { detail: `collections provider returned ${res.status}` });
    const data = (await res.json()) as { id?: string; status?: string };

    const refId = randomUUID();
    await this.tx
      .insertInto('strata.debt_referrals')
      .values({ id: refId, tenant_id: this.tenantId, case_id: caseId, provider: 'mock', external_id: data.id ?? null, status: data.status ?? 'referred', amount_cents: Number(c.balance_cents) })
      .execute();
    await this.tx.updateTable('strata.arrears_cases').set({ status: 'referred', updated_at: this.clock.now() }).where('id', '=', caseId).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.arrears.refer', entityType: 'arrears_case', entityId: caseId, after: { status: 'referred', externalId: data.id } },
      { type: 'strata.arrears.referred', subject: { type: 'arrears_case', id: caseId }, data: { caseId, referralId: refId, externalId: data.id } },
    );
    return { id: refId, caseId, externalId: data.id ?? null, status: 'referred' };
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
    for (const t of tenants) {
      await this.tenantTx.run(
        async (trx) => {
          const schemes = await trx.selectFrom('strata.schemes').select('id').where('deleted_at', 'is', null).execute();
          for (const s of schemes) {
            const r = await this.arrears.evaluateScheme(s.id);
            schemesEvaluated++;
            escalated += r.escalated;
          }
        },
        { tenantId: t.id as string },
      );
    }
    return { tenants: tenants.length, schemesEvaluated, escalated };
  }
}
