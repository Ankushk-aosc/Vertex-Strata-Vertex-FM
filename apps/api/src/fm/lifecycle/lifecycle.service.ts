import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { can } from '../../auth/rbac/rbac';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { csvCell, csvQuoted } from '../../core/csv';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { type Condition, type LifecycleAsset, PLAN_HORIZON_YEARS, planLines } from '../domain/lifecycle';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export interface CreateAssetPlanInput {
  name: string;
  startYear: number;
  propertyId?: string;
  escalationPct?: number;
}

const clampCondition = (v: unknown): Condition => {
  const n = Number(v);
  if (n <= 1) return 1;
  if (n >= 5) return 5;
  return Math.round(n) as Condition;
};

const clampCriticality = (v: unknown): 1 | 2 | 3 | 4 | 5 => {
  const n = Number(v);
  if (n <= 1) return 1;
  if (n >= 5) return 5;
  return Math.round(n) as 1 | 2 | 3 | 4 | 5;
};

/** `currency` is the tenant's (ISO 4217): every cost on the plan is in it (BACKEND_AUDIT C6). */
export const assetPlanDto = (r: Row, currency: string) => ({
  id: r.id,
  name: r.name,
  scope: r.scope,
  startYear: Number(r.start_year),
  horizonYears: Number(r.horizon_years),
  escalationPct: Number(r.escalation_pct),
  status: r.status,
  currency,
});

@Injectable()
export class LifecycleService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  /** The tenant's currency; plan costs (cost_cents) are stored in it. */
  private async currency(): Promise<string> {
    const t = await this.tx.selectFrom('platform.tenants').select('currency').where('id', '=', this.tenantId).executeTakeFirstOrThrow();
    return String(t.currency).trim();
  }

  /**
   * Asset plans the caller reaches for fm.assetplan.manage (docs/14-traceability/BACKEND_AUDIT.md S3): a plan for one
   * property needs that property in scope; a tenant-wide plan needs tenant scope. Read-only grants (fm_client:
   * "read, published") see published plans only. Out of reach is absent, so by-id loads 404.
   */
  private plansInReach() {
    const principal = currentContext()?.principal;
    const scope = scopeOf(principal, 'fm.assetplan.manage');
    const publishedOnly = principal !== undefined && can(principal, 'fm.assetplan.manage').access === 'read';
    let q = this.tx
      .selectFrom('fm.asset_plans as ap')
      .leftJoin('fm.properties as pp', (j) => j.on(sql<boolean>`pp.id = (ap.scope->>'propertyId')::uuid`))
      .where((eb) => scopeWhere(eb, scope, { property: 'pp.id', region: 'pp.region_id', client: 'pp.client_id' }));
    if (publishedOnly) q = q.where('ap.status', '=', 'published');
    return q;
  }

  async listPlans() {
    const rows = await this.plansInReach().selectAll('ap').orderBy('ap.start_year', 'desc').execute();
    const currency = await this.currency();
    return { items: rows.map((r) => assetPlanDto(r, currency)) };
  }

  async createPlan(input: CreateAssetPlanInput) {
    // BRD SF-07: a property plan needs that property in fm.assetplan.manage reach (404); a tenant-wide plan covers every
    // asset, so it needs tenant scope (403, INFERRED: the documented rule names no status for this case).
    const reach = scopeOf(currentContext()?.principal, 'fm.assetplan.manage');
    if (input.propertyId) {
      const prop = await this.tx
        .selectFrom('fm.properties')
        .select('id')
        .where('id', '=', input.propertyId)
        .where('deleted_at', 'is', null)
        .where((eb) => scopeWhere(eb, reach, { property: 'id', region: 'region_id', client: 'client_id' }))
        .executeTakeFirst();
      if (!prop) throw Errors.notFound('Property not found');
    } else if (!reach.all) {
      throw Errors.forbidden('A tenant-wide asset plan needs tenant-wide access; give a propertyId');
    }
    const escalationPct = input.escalationPct ?? 3.0;
    const escalationBps = Math.round(escalationPct * 100);
    let q = this.tx
      .selectFrom('fm.assets as a')
      .leftJoin('fm.asset_types as t', 't.id', 'a.asset_type_id')
      .select([
        'a.id',
        'a.install_date',
        'a.useful_life_years',
        'a.condition',
        'a.criticality',
        'a.replacement_cost_cents',
        't.default_useful_life_years',
        't.default_replacement_cost_cents',
      ])
      .where('a.deleted_at', 'is', null)
      // FIX-08: inactive and disposed assets are not replaced.
      .where('a.status', '=', 'active');
    if (input.propertyId) q = q.where('a.property_id', '=', input.propertyId);

    const assetRows = await q.execute();
    const assets: LifecycleAsset[] = assetRows.map((r) => {
      const installDate = r.install_date ? new Date(r.install_date) : new Date(Date.UTC(input.startYear - 5, 0, 1));
      return {
        assetId: r.id,
        installYear: installDate.getUTCFullYear(),
        usefulLifeYears: Number(r.useful_life_years ?? r.default_useful_life_years ?? 15),
        condition: clampCondition(r.condition ?? 3),
        criticality: clampCriticality(r.criticality ?? 3),
        replacementCostCents: Number(r.replacement_cost_cents ?? r.default_replacement_cost_cents ?? 100_000),
      };
    });

    const lines = planLines(assets, input.startYear, escalationBps);
    const id = randomUUID();
    const scope = input.propertyId ? { propertyId: input.propertyId } : { tenant: true };
    const plan = await this.tx
      .insertInto('fm.asset_plans')
      .values({
        id,
        tenant_id: this.tenantId,
        name: input.name,
        scope: JSON.stringify(scope),
        start_year: input.startYear,
        horizon_years: PLAN_HORIZON_YEARS,
        escalation_pct: escalationPct,
        status: 'draft',
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    if (lines.length) {
      await this.tx
        .insertInto('fm.asset_plan_lines')
        .values(
          lines.map((l) => ({
            id: randomUUID(),
            tenant_id: this.tenantId,
            plan_id: id,
            asset_id: l.assetId,
            year: l.year,
            action: l.action,
            cost_cents: l.costCents,
            priority: l.priority,
          })),
        )
        .execute();
    }

    await this.changes.record(
      this.tx,
      { action: 'fm.asset_plan.create', entityType: 'asset_plan', entityId: id, after: { ...assetPlanDto(plan, await this.currency()), lineCount: lines.length } },
      { type: 'fm.asset_plan.created', subject: { type: 'asset_plan', id }, data: { planId: id, lineCount: lines.length } },
    );

    return this.getPlan(id);
  }

  async getPlan(id: string) {
    const plan = await this.plansInReach().selectAll('ap').where('ap.id', '=', id).executeTakeFirst();
    if (!plan) throw Errors.notFound('Asset plan not found');

    const lines = await this.tx
      .selectFrom('fm.asset_plan_lines as l')
      .leftJoin('fm.assets as a', 'a.id', 'l.asset_id')
      .leftJoin('fm.asset_types as t', 't.id', 'a.asset_type_id')
      .select([
        'l.id', 'l.asset_id', 'l.year', 'l.action', 'l.cost_cents', 'l.priority', 'a.name as asset_name', 'a.code as asset_code',
        'a.install_date', 'a.useful_life_years', 'a.replacement_cost_cents', 'a.condition', 'a.criticality', 't.default_useful_life_years', 't.default_replacement_cost_cents',
      ])
      .where('l.plan_id', '=', id)
      .orderBy('l.year')
      .orderBy('l.priority', 'desc')
      .execute();

    const yearlyTotals = new Map<number, number>();
    for (let y = Number(plan.start_year); y < Number(plan.start_year) + Number(plan.horizon_years); y++) yearlyTotals.set(y, 0);
    for (const l of lines) yearlyTotals.set(Number(l.year), (yearlyTotals.get(Number(l.year)) ?? 0) + Number(l.cost_cents));

    return {
      ...assetPlanDto(plan, await this.currency()),
      yearlyCapex: [...yearlyTotals.entries()].map(([year, totalCents]) => ({ year, totalCents })),
      lines: lines.map((l) => ({
        id: l.id,
        assetId: l.asset_id,
        assetName: l.asset_name ?? null,
        assetCode: l.asset_code ?? null,
        year: Number(l.year),
        action: l.action,
        costCents: Number(l.cost_cents),
        priority: Number(l.priority),
        assumedInputs: assumedInputs(l),
      })),
    };
  }

  async publishPlan(id: string) {
    const plan = await this.plansInReach().selectAll('ap').where('ap.id', '=', id).executeTakeFirst();
    if (!plan) throw Errors.notFound('Asset plan not found');
    if (plan.status !== 'draft') throw new AppError(409, 'INVALID_STATE', { detail: `plan is ${plan.status}` });

    await this.tx.updateTable('fm.asset_plans').set({ status: 'published' }).where('id', '=', id).execute();
    await this.changes.record(
      this.tx,
      { action: 'fm.asset_plan.publish', entityType: 'asset_plan', entityId: id, before: { status: 'draft' }, after: { status: 'published' } },
      { type: 'fm.asset_plan.published', subject: { type: 'asset_plan', id }, data: { planId: id } },
    );
    return this.getPlan(id);
  }

  async exportCsv(id: string): Promise<string> {
    const plan = await this.getPlan(id);
    // currency last, so readers of the earlier columns are unaffected; cost_cents is in that currency (C6).
    const header = 'year,asset_id,asset_code,asset_name,action,cost_cents,priority,currency';
    // Asset code and name are typed by users: neutralised against spreadsheet formula injection (QA-337).
    const rows = plan.lines.map((l) => [l.year, l.assetId, csvCell(l.assetCode), csvQuoted(l.assetName), csvCell(l.action), l.costCents, csvCell(l.priority), plan.currency].join(','));
    return [header, ...rows].join('\n');
  }
}

/**
 * FIX-08: the planning inputs that had no recorded value on the asset (or its type) and were replaced by a default
 * (install year = start year - 5, replacement cost $1,000, useful life 15 years, condition and criticality 3; D-11,
 * default used, not signed off). Read from the asset now, so it reflects the asset's current record.
 */
function assumedInputs(r: { install_date: unknown; useful_life_years: unknown; default_useful_life_years: unknown; replacement_cost_cents: unknown; default_replacement_cost_cents: unknown; condition: unknown; criticality: unknown }) {
  const out: string[] = [];
  if (r.install_date == null) out.push('installYear');
  if (r.useful_life_years == null && r.default_useful_life_years == null) out.push('usefulLife');
  if (r.replacement_cost_cents == null && r.default_replacement_cost_cents == null) out.push('replacementCost');
  if (r.condition == null) out.push('condition');
  if (r.criticality == null) out.push('criticality');
  return out;
}
