/**
 * SLA monitor (VX-043; BR-FM-03, FT-FM-09): every 5 minutes, for each active tenant licensing FM, records at_risk /
 * breached SLA events on open work orders and publishes fm.workorder.sla_* (the notification dispatcher turns those
 * into notifications, VX-009). Scheduled by the worker (src/worker.ts SCHEDULED_JOBS).
 */
import { Inject, Injectable } from '@nestjs/common';
import { DB, TenantTransaction } from '../../core/database';
import type { Db } from '../../core/request-context';
import { WorkOrdersService } from './work-orders.service';

export const SLA_MONITOR_JOB = 'fm-sla-monitor';

@Injectable()
export class SlaMonitorJob {
  readonly name = SLA_MONITOR_JOB;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly workOrders: WorkOrdersService,
  ) {}

  async run(at?: Date): Promise<number> {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', '=', 'active').where('products', '@>', ['fm']).execute();
    let changes = 0;
    for (const t of tenants) {
      changes += (await this.tenantTx.run(() => this.workOrders.evaluateSla(at), { tenantId: t.id as string })).length;
    }
    return changes;
  }
}
