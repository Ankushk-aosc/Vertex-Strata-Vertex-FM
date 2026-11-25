/**
 * Turns domain events into notifications (VX-009). Runs in the worker as an idempotent consumer, so an event delivered
 * twice notifies once. Routing (PROPOSED, flagged in Plane; the docs name the events, not the audiences):
 *   fm.workorder.assigned        → the assigned technician (NOT-05 / EV-092)
 *   fm.workorder.sla_at_risk|breached → the assigned technician and every fm_coordinator in the tenant (FT-FM-09)
 *   fm.workorder.completed       → every fm_coordinator (to verify)
 *   approval.requested           → each eligible approver given in the event (VX-010)
 *   approval.decided             → the requester (VX-010)
 *   approval.expired             → the requester and fm managers (variations) or strata managers (BR-FM-10)
 */
import { Injectable } from '@nestjs/common';
import { TenantTransaction } from '../../core/database';
import type { Tx } from '../../core/request-context';
import { IdempotentConsumer } from '../../events/consumer';
import type { EventEnvelope } from '../../events/relay';
import { NotificationsService } from './notifications.service';

@Injectable()
export class NotificationsConsumer extends IdempotentConsumer {
  readonly types = ['fm.workorder.assigned', 'fm.workorder.sla_at_risk', 'fm.workorder.sla_breached', 'fm.workorder.completed', 'approval.requested', 'approval.decided', 'approval.expired'] as const;

  constructor(
    tenantTx: TenantTransaction,
    private readonly notifications: NotificationsService,
  ) {
    super('notifications', tenantTx);
  }

  private async usersWithRole(tx: Tx, role: string): Promise<string[]> {
    const rows = await tx
      .selectFrom('platform.role_assignments as r')
      .innerJoin('platform.memberships as m', 'm.id', 'r.membership_id')
      .select('m.user_id')
      .distinct()
      .where('r.role', '=', role)
      .where('m.status', '=', 'active')
      .execute();
    return rows.map((r) => r.user_id as string);
  }

  private async workOrder(tx: Tx, id: string) {
    return tx.selectFrom('fm.work_orders').select(['number', 'priority', 'description']).where('id', '=', id).executeTakeFirst();
  }

  protected async handle(tx: Tx, event: EventEnvelope): Promise<void> {
    const d = event.data as Record<string, unknown>;
    const send = async (userIds: Array<string | null | undefined>, templateKey: string, data: Record<string, unknown>) => {
      for (const userId of new Set(userIds.filter((u): u is string => !!u))) await this.notifications.notify({ templateKey, userId, data });
    };
    switch (event.type) {
      case 'fm.workorder.assigned': {
        const wo = await this.workOrder(tx, String(d.workOrderId));
        if (wo) await send([d.assigneeUserId as string], event.type, { ...wo, workOrderId: d.workOrderId });
        return;
      }
      case 'fm.workorder.sla_at_risk':
      case 'fm.workorder.sla_breached':
        await send([d.assigneeUserId as string, ...(await this.usersWithRole(tx, 'fm_coordinator'))], event.type, { number: d.number, target: d.target, workOrderId: d.workOrderId });
        return;
      case 'fm.workorder.completed': {
        const wo = await this.workOrder(tx, String(d.workOrderId));
        if (wo) await send(await this.usersWithRole(tx, 'fm_coordinator'), event.type, { ...wo, workOrderId: d.workOrderId });
        return;
      }
      case 'approval.requested':
        await send((d.approverUserIds as string[]) ?? [], event.type, d);
        return;
      case 'approval.decided':
        await send([d.requestedBy as string], event.type, { ...d, commentSuffix: d.comment ? `: ${String(d.comment)}` : '' });
        return;
      case 'approval.expired':
        await send([d.requestedBy as string, ...(await this.usersWithRole(tx, d.subjectType === 'variation' ? 'fm_manager' : 'strata_manager'))], event.type, d);
        return;
    }
  }
}
