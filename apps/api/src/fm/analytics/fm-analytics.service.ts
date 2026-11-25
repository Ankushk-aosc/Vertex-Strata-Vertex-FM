import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { type Tx } from '../../core/request-context';

export interface OpsCentreFilters {
  propertyId?: string;
  priority?: 'P1' | 'P2' | 'P3' | 'P4';
}

export interface AnalyticsFilters {
  propertyId?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class FmAnalyticsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  /** DB-FM-01 Ops Centre aggregates (KPI-FM-01, KPI-FM-04, KPI-FM-11). */
  async opsCentre(filters: OpsCentreFilters = {}) {
    const tenant = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const today = localDate(this.clock.now(), tenant?.timezone ?? 'Australia/Brisbane');

    let woQ = this.tx.selectFrom('fm.work_orders').select(['id', 'number', 'property_id', 'priority', 'status', 'sla_state', 'description', 'complete_due_at']);
    if (filters.propertyId) woQ = woQ.where('property_id', '=', filters.propertyId);
    if (filters.priority) woQ = woQ.where('priority', '=', filters.priority);
    const wos = await woQ.execute();

    const closed = new Set(['completed', 'verified', 'closed', 'cancelled']);
    const openWos = wos.filter((w) => !closed.has(w.status));
    const openByStatus: Record<string, number> = {};
    for (const w of openWos) openByStatus[w.status] = (openByStatus[w.status] ?? 0) + 1;

    const atRisk = openWos.filter((w) => w.sla_state === 'at_risk');
    const breached = openWos.filter((w) => w.sla_state === 'breached');

    let schedQ = this.tx
      .selectFrom('fm.maintenance_schedules as s')
      .innerJoin('fm.maintenance_plans as p', 'p.id', 's.plan_id')
      .select(['s.status'])
      .where('s.due_date', '=', today);
    if (filters.propertyId) schedQ = schedQ.where('p.property_id', '=', filters.propertyId);
    const todayScheds = await schedQ.execute();

    const suppliers = await this.tx.selectFrom('common.suppliers').select(['id', 'name', 'compliance_status', 'status']).where('deleted_at', 'is', null).where('status', '=', 'active').execute();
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
        done: todayScheds.filter((s) => s.status === 'completed').length,
      },
      complianceAlerts: {
        activeSuppliers: suppliers.length,
        nonCompliantCount: nonCompliant.length,
        suppliers: nonCompliant.slice(0, 10).map((s) => ({ id: s.id, name: s.name, status: s.compliance_status })),
      },
    };
  }

  /** DB-FM-02 FM analytics (KPI-FM-02/03/05/06/08/09/10). */
  async analytics(filters: AnalyticsFilters = {}) {
    const tenant = await this.tx.selectFrom('platform.tenants').select(['currency']).where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    const currency = ((tenant?.currency as string) ?? 'AUD').trim();

    let woQ = this.tx
      .selectFrom('fm.work_orders as w')
      .leftJoin('fm.properties as p', 'p.id', 'w.property_id')
      .select(['w.id', 'w.property_id', 'p.name as property_name', 'w.category', 'w.status', 'w.cost_cents', 'w.created_at', 'w.responded_at', 'w.response_due_at', 'w.completed_at', 'w.complete_due_at', 'w.sla_paused_minutes']);
    if (filters.propertyId) woQ = woQ.where('w.property_id', '=', filters.propertyId);
    if (filters.from) woQ = woQ.where('w.created_at', '>=', new Date(`${filters.from}T00:00:00Z`));
    if (filters.to) woQ = woQ.where('w.created_at', '<=', new Date(`${filters.to}T23:59:59Z`));
    const wos = await woQ.execute();

    const completed = wos.filter((w) => w.completed_at);
    const completionMet = completed.filter((w) => {
      if (!w.complete_due_at) return true;
      const dueMs = new Date(w.complete_due_at).getTime() + Number(w.sla_paused_minutes ?? 0) * 60_000;
      return new Date(w.completed_at!).getTime() <= dueMs;
    });
    const responded = wos.filter((w) => w.responded_at);
    const responseMet = responded.filter((w) => !w.response_due_at || new Date(w.responded_at!).getTime() <= new Date(w.response_due_at).getTime());

    const slaCompletionPct = completed.length ? Number(((completionMet.length / completed.length) * 100).toFixed(1)) : 100;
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

    let schedQ = this.tx.selectFrom('fm.maintenance_schedules as s').innerJoin('fm.maintenance_plans as p', 'p.id', 's.plan_id').select(['s.status']);
    if (filters.propertyId) schedQ = schedQ.where('p.property_id', '=', filters.propertyId);
    const scheds = await schedQ.execute();
    const ppmCompleted = scheds.filter((s) => s.status === 'completed').length;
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
