import { Inject, Injectable, Optional } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../core/audit';
import { CLOCK, type Clock, SystemClock } from '../core/clock';
import { DB, TenantTransaction } from '../core/database';
import { OutboxService } from '../core/outbox';
import type { Db, Tx } from '../core/request-context';

export interface SlaMonitorEvaluationResult {
  evaluatedCount: number;
  atRiskCount: number;
  breachedCount: number;
}

@Injectable()
export class SlaMonitorService {
  private readonly clock: Clock;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly txHelper: TenantTransaction,
    private readonly outboxService: OutboxService,
    private readonly auditService: AuditService,
    @Optional() @Inject(CLOCK) clock?: Clock,
  ) {
    this.clock = clock ?? new SystemClock();
  }

  /**
   * Scans open work orders for a tenant and flags at-risk or breached SLAs (docs/03-fm/WORK_MANAGEMENT.md).
   * Safe to run periodically (every 5 minutes) via Scheduler.
   */
  async evaluateTenantSlas(tx: Tx, tenantId: string): Promise<SlaMonitorEvaluationResult> {
    const now = this.clock.now();
    const nowIso = now.toISOString();

    // Query active open work orders that have not paused on hold or completed
    const openWos = await sql<{
      id: string;
      number: string;
      complete_due_at: string;
      created_at: string;
      sla_state: string;
      status: string;
    }>`
      SELECT id, number, complete_due_at::text, created_at::text, sla_state, status
      FROM fm.work_orders
      WHERE tenant_id = ${tenantId}::uuid
        AND status NOT IN ('completed', 'verified', 'closed', 'cancelled', 'on_hold')
        AND complete_due_at IS NOT NULL
        AND sla_state != 'breached'
    `.execute(tx);

    let atRiskCount = 0;
    let breachedCount = 0;

    for (const wo of openWos.rows) {
      const dueTime = new Date(wo.complete_due_at).getTime();
      const startTime = new Date(wo.created_at).getTime();
      const nowTime = now.getTime();
      const totalDuration = Math.max(1, dueTime - startTime);
      const elapsed = nowTime - startTime;

      if (nowTime >= dueTime) {
        // SLA BREACHED
        await sql`
          UPDATE fm.work_orders
          SET sla_state = 'breached'
          WHERE id = ${wo.id}::uuid AND tenant_id = ${tenantId}::uuid
        `.execute(tx);

        await sql`
          INSERT INTO fm.sla_events (tenant_id, work_order_id, type, target)
          VALUES (${tenantId}::uuid, ${wo.id}::uuid, 'breached', 'completion')
        `.execute(tx);

        await this.outboxService.insert(tx, {
          type: 'fm.workorder.sla_breached',
          tenantId,
          subjectType: 'work_order',
          subjectId: wo.id,
          payload: { workOrderId: wo.id, number: wo.number, breachedAt: nowIso },
        });

        await this.auditService.record(tx, {
          tenantId,
          action: 'work_order.sla_breached',
          entityType: 'work_order',
          entityId: wo.id,
          after: { sla_state: 'breached', number: wo.number },
        });

        breachedCount++;
      } else if (elapsed >= 0.8 * totalDuration && wo.sla_state === 'ok') {
        // SLA AT RISK (80% elapsed)
        await sql`
          UPDATE fm.work_orders
          SET sla_state = 'at_risk'
          WHERE id = ${wo.id}::uuid AND tenant_id = ${tenantId}::uuid
        `.execute(tx);

        await sql`
          INSERT INTO fm.sla_events (tenant_id, work_order_id, type, target)
          VALUES (${tenantId}::uuid, ${wo.id}::uuid, 'at_risk', 'completion')
        `.execute(tx);

        await this.outboxService.insert(tx, {
          type: 'fm.workorder.sla_at_risk',
          tenantId,
          subjectType: 'work_order',
          subjectId: wo.id,
          payload: { workOrderId: wo.id, number: wo.number, atRiskAt: nowIso },
        });

        atRiskCount++;
      }
    }

    return {
      evaluatedCount: openWos.rows.length,
      atRiskCount,
      breachedCount,
    };
  }
}
