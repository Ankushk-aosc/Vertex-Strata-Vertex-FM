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
