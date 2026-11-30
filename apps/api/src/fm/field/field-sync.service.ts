/**
 * FM field app offline sync (BACKEND_AUDIT M10; FR-FM-10 "offline queue", NFR-13, US-33; OPENAPI POST /fm/me/sync).
 *
 * A technician or contractor works offline; the field app queues each action with a clientEventId and sends the queue
 * in one batch when the device is back online. Each event is applied through the same WorkOrdersService methods as the
 * online endpoints (same permissions, assignee check, state machine and evidence rules), in the order sent.
 *
 * - At most once: every event's outcome is kept in fm.sync_events (migration 0022). A clientEventId seen before
 *   returns its stored outcome with duplicate=true and changes nothing (time entries are not idempotent by
 *   themselves; transitions and check-ins also dedupe on fm.work_order_events.client_event_id).
 * - One bad event does not lose the others: each runs inside a savepoint. A rejected event is rolled back on its own,
 *   recorded with the API's error code and message, and the batch carries on; later events on the same work order
 *   may then be rejected too (e.g. complete after a refused check-in), which is what the device needs to know.
 * - Photos are not synced here: evidence needs the file uploaded first (documents API), so the app sends photos
 *   when online.
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { WorkOrdersService } from '../work/work-orders.service';

export type SyncEvent =
  | { clientEventId: string; workOrderId: string; type: 'transition'; to: 'accepted' | 'declined' | 'in_progress' | 'on_hold' | 'completed'; reason?: string; note?: string; geo?: { lat: number; lng: number; accuracyM?: number }; occurredAt?: string }
  | { clientEventId: string; workOrderId: string; type: 'check_in'; geo?: { lat: number; lng: number; accuracyM?: number }; occurredAt?: string }
  | { clientEventId: string; workOrderId: string; type: 'checklist'; items: Array<{ id: string; done: boolean }>; occurredAt?: string }
  | { clientEventId: string; workOrderId: string; type: 'time_entry'; minutes: number; occurredAt?: string };

export interface SyncResult {
  clientEventId: string;
  workOrderId: string;
  status: 'applied' | 'rejected';
  duplicate: boolean;
  code: string | null;
  detail: string | null;
  workOrderStatus: string | null;
}

@Injectable()
export class FieldSyncService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly workOrders: WorkOrdersService,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private async apply(e: SyncEvent) {
    switch (e.type) {
      case 'transition':
        return (await this.workOrders.transition(e.workOrderId, { to: e.to, clientEventId: e.clientEventId, reason: e.reason, note: e.note, geo: e.geo, occurredAt: e.occurredAt })).workOrder;
      case 'check_in':
        return (await this.workOrders.checkIn(e.workOrderId, { clientEventId: e.clientEventId, geo: e.geo, occurredAt: e.occurredAt })).workOrder;
      case 'checklist':
        return this.workOrders.checklist(e.workOrderId, e.items);
      case 'time_entry':
        await this.workOrders.addTimeEntry(e.workOrderId, { minutes: e.minutes });
        return null;
    }
  }

  async sync(events: SyncEvent[]) {
    const userId = currentContext()?.principal?.actorId;
    if (!userId) throw Errors.unauthenticated();
    const tenantId = this.tenantTx.currentTenantId();
    const results: SyncResult[] = [];
    for (const e of events) {
      const seen = await this.tx.selectFrom('fm.sync_events').selectAll().where('client_event_id', '=', e.clientEventId).executeTakeFirst();
      if (seen) {
        // Another user's event id is not theirs to replay: report it without revealing that event's work order.
        if (seen.user_id !== userId) {
          results.push({ clientEventId: e.clientEventId, workOrderId: e.workOrderId, status: 'rejected', duplicate: false, code: 'IDEMPOTENCY_KEY_REUSED', detail: 'This clientEventId was already used', workOrderStatus: null });
          continue;
        }
        results.push({ clientEventId: e.clientEventId, workOrderId: seen.work_order_id as string, status: seen.status as 'applied' | 'rejected', duplicate: true, code: (seen.code as string | null) ?? null, detail: (seen.detail as string | null) ?? null, workOrderStatus: null });
        continue;
      }
      await sql`SAVEPOINT fm_sync_event`.execute(this.tx);
      let outcome: { status: 'applied' | 'rejected'; code: string | null; detail: string | null; woStatus: string | null };
      try {
        const wo = await this.apply(e);
        await sql`RELEASE SAVEPOINT fm_sync_event`.execute(this.tx);
        outcome = { status: 'applied', code: null, detail: null, woStatus: (wo as { status?: string } | null)?.status ?? null };
      } catch (err) {
        await sql`ROLLBACK TO SAVEPOINT fm_sync_event`.execute(this.tx);
        if (!(err instanceof AppError)) throw err; // an unexpected failure fails the whole batch (and is logged)
        outcome = { status: 'rejected', code: err.code, detail: err.errors?.length ? err.errors.map((x) => x.message).join('; ') : (err.detail ?? err.message ?? null), woStatus: null };
      }
      await this.tx
        .insertInto('fm.sync_events')
        .values({ tenant_id: tenantId, client_event_id: e.clientEventId, user_id: userId, work_order_id: e.workOrderId, type: e.type, status: outcome.status, code: outcome.code, detail: outcome.detail })
        .execute();
      results.push({ clientEventId: e.clientEventId, workOrderId: e.workOrderId, status: outcome.status, duplicate: false, code: outcome.code, detail: outcome.detail, workOrderStatus: outcome.woStatus });
    }
    return {
      results,
      applied: results.filter((r) => r.status === 'applied' && !r.duplicate).length,
      rejected: results.filter((r) => r.status === 'rejected' && !r.duplicate).length,
      duplicates: results.filter((r) => r.duplicate).length,
    };
  }
}
