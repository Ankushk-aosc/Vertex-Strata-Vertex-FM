import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { CLOCK, type Clock } from '../../core/clock';
import { can } from '../../auth/rbac/rbac';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { TenantTransaction } from '../../core/database';
import { type Tx, currentContext } from '../../core/request-context';
import { WorkOrdersService } from '../work/work-orders.service';

export interface OpsCentreFilters {
  propertyId?: string;
  priority?: 'P1' | 'P2' | 'P3' | 'P4';
}

export interface AnalyticsFilters {
  propertyId?: string;
  from?: string;
  to?: string;
}

/** The `count` calendar months ending with the month of `asAt` (YYYY-MM-DD), oldest first, as YYYY-MM. */
export function monthsEnding(asAt: string, count: number): string[] {
  const y = Number(asAt.slice(0, 4));
  const m = Number(asAt.slice(5, 7)) - 1;
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(new Date(Date.UTC(y, m - i, 1)).toISOString().slice(0, 7));
  return out;
}

/** Work-order states that count a planned occurrence as done. A cancelled work order does not. */
const DONE_WO_STATUSES = new Set(['completed', 'verified', 'closed']);

@Injectable()
export class FmAnalyticsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly workOrders: WorkOrdersService,
  ) {}

  /**
   * Planned maintenance the caller reaches: plans on properties in their scope for `permission` (S2/S3 in
   * docs/14-traceability/BACKEND_AUDIT.md). "Own" roles (technicians, contractors) reach no plans here.
   */
  private schedulesQuery(permission: 'fm.workorder.read' | 'fm.analytics.read') {
    const scope = scopeOf(currentContext()?.principal, permission);
    return this.tx
      .selectFrom('fm.maintenance_schedules as s')
      .innerJoin('fm.maintenance_plans as p', 'p.id', 's.plan_id')
      .innerJoin('fm.properties as pr', 'pr.id', 'p.property_id')
      // A schedule is done when its generated work order is done (nothing sets maintenance_schedules.status to completed).
      .leftJoin('fm.work_orders as swo', 'swo.id', 's.work_order_id')
      .where((eb) => scopeWhere(eb, scope, { property: 'p.property_id', region: 'pr.region_id', client: 'pr.client_id' }));
  }

  private static scheduleDone(s: { status: string; wo_status: string | null }) {
    return s.status === 'completed' || DONE_WO_STATUSES.has(s.wo_status ?? '');
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  /** DB-FM-01 Ops Centre aggregates (KPI-FM-01, KPI-FM-04, KPI-FM-11). */
  async opsCentre(filters: OpsCentreFilters = {}) {
    const tenant = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const today = localDate(this.clock.now(), tenant?.timezone ?? 'Australia/Brisbane');

    // Only work orders the caller can open (tenant/region/property/client scope, or a technician's own jobs).
    let woQ = this.workOrders.listQuery('fm.workorder.read');
    if (filters.propertyId) woQ = woQ.where('w.property_id', '=', filters.propertyId);
    if (filters.priority) woQ = woQ.where('w.priority', '=', filters.priority);
    const wos = await woQ.execute();

    const closed = new Set(['completed', 'verified', 'closed', 'cancelled']);
    const openWos = wos.filter((w) => !closed.has(w.status));
    const openByStatus: Record<string, number> = {};
    for (const w of openWos) openByStatus[w.status] = (openByStatus[w.status] ?? 0) + 1;

    const atRisk = openWos.filter((w) => w.sla_state === 'at_risk');
    const breached = openWos.filter((w) => w.sla_state === 'breached');

    let schedQ = this.schedulesQuery('fm.workorder.read').select(['s.status', 'swo.status as wo_status']).where('s.due_date', '=', today);
    if (filters.propertyId) schedQ = schedQ.where('p.property_id', '=', filters.propertyId);
    const todayScheds = await schedQ.execute();

    // Supplier compliance is shown only to people who manage or verify suppliers; others get null, not an empty list.
    const principal = currentContext()?.principal;
    const seesSuppliers = !principal || can(principal, 'supplier.manage').allowed || can(principal, 'supplier.compliance.verify').allowed;
    const suppliers = seesSuppliers
      ? await this.tx.selectFrom('common.suppliers').select(['id', 'name', 'compliance_status', 'status']).where('deleted_at', 'is', null).where('status', '=', 'active').execute()
      : [];
    const nonCompliant = suppliers.filter((s) => s.compliance_status !== 'compliant');

    return {
      asAt: today,
      openTotal: openWos.length,
      openByStatus,
      unassignedCount: openWos.filter((w) => w.status === 'new').length,
      awaitingApprovalCount: openWos.filter((w) => w.status === 'awaiting_approval').length,
      sla: {
        atRiskCount: atRisk.length,
        breachedCount: breached.length,
        alerts: [...breached, ...atRisk].slice(0, 10).map((w) => ({ id: w.id, number: w.number, priority: w.priority, status: w.status, slaState: w.sla_state, description: w.description })),
      },
      todayPlanned: {
        total: todayScheds.length,
        done: todayScheds.filter((s) => FmAnalyticsService.scheduleDone(s)).length,
      },
      complianceAlerts: seesSuppliers
        ? {
            activeSuppliers: suppliers.length,
            nonCompliantCount: nonCompliant.length,
            suppliers: nonCompliant.slice(0, 10).map((s) => ({ id: s.id, name: s.name, status: s.compliance_status })),
          }
        : null,
    };
  }

  /**
   * FE-06 FM Dashboard: what the home screen shows, all in the caller's reach (read-only).
   * - kpis: properties, assets (fm.asset.read only), open work orders and open P1s, spend over the last 12 months
   *   (cost of work orders created in that window; fm.analytics.read only)
   * - assetCondition: counts by condition rating 1-2 good, 3 fair, 4-5 poor, none unrated (fm.asset.read only)
   * - monthly: work orders created and completed per calendar month, last 12 months
   * - properties: per property, open work orders and (fm.asset.read) assets
   * - recentWorkOrders: the 5 newest; upcomingMaintenance: planned occurrences due in the next 14 days, not yet done
   */
  async dashboard() {
    const principal = currentContext()?.principal;
    const seesAssets = !principal || can(principal, 'fm.asset.read').allowed;
    const seesSpend = !principal || can(principal, 'fm.analytics.read').allowed;
    const tenant = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const timezone = (tenant?.timezone as string | undefined) ?? 'Australia/Brisbane';
    const currency = ((tenant?.currency as string) ?? 'AUD').trim();
    const today = localDate(this.clock.now(), timezone);
    const months = monthsEnding(today, 12);
    const windowStart = new Date(`${months[0]}-01T00:00:00Z`);

    const scope = scopeOf(principal, 'fm.workorder.read');
    const properties = await this.tx
      .selectFrom('fm.properties')
      .select(['id', 'name', 'address'])
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'id', region: 'region_id', client: 'client_id' }))
      .orderBy('name')
      .execute();
    const propertyIds = properties.map((p) => p.id as string);

    const wos = await this.workOrders.listQuery('fm.workorder.read').select(['p.name as property_name']).execute();
    const closed = new Set(['completed', 'verified', 'closed', 'cancelled']);
    const open = wos.filter((w) => !closed.has(w.status));

    const assets =
      seesAssets && propertyIds.length
        ? await this.tx.selectFrom('fm.assets').select(['property_id', 'condition']).where('deleted_at', 'is', null).where('property_id', 'in', propertyIds).execute()
        : [];
    const assetCondition = { good: 0, fair: 0, poor: 0, unrated: 0 };
    for (const a of assets) {
      const c = a.condition == null ? null : Number(a.condition);
      if (c == null) assetCondition.unrated += 1;
      else if (c <= 2) assetCondition.good += 1;
      else if (c === 3) assetCondition.fair += 1;
      else assetCondition.poor += 1;
    }

    const monthOf = (d: unknown) => new Date(d as string).toISOString().slice(0, 7);
    const created = new Map<string, number>();
    const completedBy = new Map<string, number>();
    for (const w of wos) {
      if (new Date(w.created_at) >= windowStart) created.set(monthOf(w.created_at), (created.get(monthOf(w.created_at)) ?? 0) + 1);
      if (w.completed_at && new Date(w.completed_at) >= windowStart) completedBy.set(monthOf(w.completed_at), (completedBy.get(monthOf(w.completed_at)) ?? 0) + 1);
    }

    const openByProperty = new Map<string, number>();
    for (const w of open) openByProperty.set(w.property_id as string, (openByProperty.get(w.property_id as string) ?? 0) + 1);
    const assetsByProperty = new Map<string, number>();
    for (const a of assets) assetsByProperty.set(a.property_id as string, (assetsByProperty.get(a.property_id as string) ?? 0) + 1);

    const horizon = new Date(`${today}T00:00:00Z`);
    horizon.setUTCDate(horizon.getUTCDate() + 14);
    const upcoming = await this.schedulesQuery('fm.workorder.read')
      .select(['s.id', 's.due_date', 's.status', 'swo.status as wo_status', 'p.name as plan_name', 'p.trade', 'pr.name as property_name', 'p.is_statutory'])
      .where('s.due_date', '>=', today)
      .where('s.due_date', '<=', horizon.toISOString().slice(0, 10))
      .orderBy('s.due_date')
      .limit(50)
      .execute();
    const day = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

    return {
      asAt: today,
      currency,
      kpis: {
        properties: properties.length,
        assets: seesAssets ? assets.length : null,
        openWorkOrders: open.length,
        openP1: open.filter((w) => w.priority === 'P1').length,
        spendLast12MonthsCents: seesSpend ? wos.filter((w) => new Date(w.created_at) >= windowStart).reduce((s, w) => s + Number(w.cost_cents ?? 0), 0) : null,
      },
      assetCondition: seesAssets ? assetCondition : null,
      monthly: months.map((m) => ({ month: m, created: created.get(m) ?? 0, completed: completedBy.get(m) ?? 0 })),
      properties: properties.map((p) => {
        const address = (p.address ?? null) as Record<string, unknown> | null;
        return {
          propertyId: p.id as string,
          name: p.name as string,
          suburb: typeof address?.suburb === 'string' ? address.suburb : null,
          openWorkOrders: openByProperty.get(p.id as string) ?? 0,
          assets: seesAssets ? (assetsByProperty.get(p.id as string) ?? 0) : null,
        };
      }),
      recentWorkOrders: [...wos]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 5)
        .map((w) => ({ id: w.id as string, number: w.number as string, description: w.description as string, priority: w.priority as string, status: w.status as string, propertyName: (w.property_name as string | null) ?? null })),
      upcomingMaintenance: upcoming
        .filter((s) => !FmAnalyticsService.scheduleDone({ status: s.status as string, wo_status: (s.wo_status as string | null) ?? null }))
        .slice(0, 10)
        .map((s) => ({ scheduleId: s.id as string, planName: s.plan_name as string, propertyName: s.property_name as string, dueDate: day(s.due_date), trade: (s.trade as string | null) ?? null, statutory: Boolean(s.is_statutory) })),
    };
  }

  /** DB-FM-02 FM analytics (KPI-FM-02/03/05/06/08/09/10). */
  async analytics(filters: AnalyticsFilters = {}) {
    const tenant = await this.tx.selectFrom('platform.tenants').select(['currency', 'timezone']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const currency = ((tenant?.currency as string) ?? 'AUD').trim();

    // Only work orders in the caller's fm.analytics.read reach.
    let woQ = this.workOrders.listQuery('fm.analytics.read').select(['p.name as property_name']);
    if (filters.propertyId) woQ = woQ.where('w.property_id', '=', filters.propertyId);
    if (filters.from) woQ = woQ.where('w.created_at', '>=', new Date(`${filters.from}T00:00:00Z`));
    if (filters.to) woQ = woQ.where('w.created_at', '<=', new Date(`${filters.to}T23:59:59Z`));
    const wos = await woQ.execute();

    const completed = wos.filter((w) => w.completed_at);
    // KPI-FM-02: only work orders with a completion target count. One with no target (e.g. a planned job) used to
    // count as met, which inflated the SLA %.
    const withTarget = completed.filter((w) => w.complete_due_at);
    const completionMet = withTarget.filter((w) => {
      // complete_due_at already excludes on_hold pauses (WorkOrdersService.recomputeDue, BR-FM-02); adding
      // sla_paused_minutes again would count paused time twice and overstate the SLA %.
      return new Date(w.completed_at!).getTime() <= new Date(w.complete_due_at).getTime();
    });
    const responded = wos.filter((w) => w.responded_at);
    const responseMet = responded.filter((w) => !w.response_due_at || new Date(w.responded_at!).getTime() <= new Date(w.response_due_at).getTime());

    const slaCompletionPct = withTarget.length ? Number(((completionMet.length / withTarget.length) * 100).toFixed(1)) : 100;
    const responseSlaPct = responded.length ? Number(((responseMet.length / responded.length) * 100).toFixed(1)) : 100;

    const avgHours = completed.length
      ? Number(
          (
            completed.reduce((s, w) => s + (new Date(w.completed_at!).getTime() - new Date(w.created_at).getTime()) / 3_600_000, 0) /
            completed.length
          ).toFixed(1),
        )
      : 0;

    const costMap = new Map<string, { propertyId: string; propertyName: string; costCents: number; woCount: number }>();
    for (const w of wos) {
      const pid = w.property_id as string;
      const cur = costMap.get(pid) ?? { propertyId: pid, propertyName: (w.property_name as string | null) ?? 'Property', costCents: 0, woCount: 0 };
      cur.costCents += Number(w.cost_cents ?? 0);
      cur.woCount += 1;
      costMap.set(pid, cur);
    }

    // KPI-FM-05: schedules due in the period (default: due up to today); future occurrences are not yet due.
    let schedQ = this.schedulesQuery('fm.analytics.read').select(['s.status', 'swo.status as wo_status']);
    if (filters.propertyId) schedQ = schedQ.where('p.property_id', '=', filters.propertyId);
    schedQ = schedQ.where('s.due_date', '<=', filters.to ?? localDate(this.clock.now(), (tenant?.timezone as string | undefined) ?? 'Australia/Brisbane'));
    if (filters.from) schedQ = schedQ.where('s.due_date', '>=', filters.from);
    const scheds = await schedQ.execute();
    const ppmCompleted = scheds.filter((s) => FmAnalyticsService.scheduleDone(s)).length;
    const ppmCompliancePct = scheds.length ? Number(((ppmCompleted / scheds.length) * 100).toFixed(1)) : 100;

    const breakdownCount = wos.filter((w) => w.category === 'breakdown').length;

    return {
      currency,
      kpis: {
        totalWorkOrders: wos.length,
        completedCount: completed.length,
        slaCompletionPct,
        responseSlaPct,
        ppmCompliancePct,
        meanTimeToCompleteHours: avgHours,
        totalCostCents: wos.reduce((s, w) => s + Number(w.cost_cents ?? 0), 0),
        assetFailuresCount: breakdownCount,
      },
      costByProperty: [...costMap.values()].sort((a, b) => b.costCents - a.costCents),
    };
  }
}
