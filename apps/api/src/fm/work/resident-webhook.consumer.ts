/**
 * Outbound status webhooks to the resident app (VX-043 INT-T-14; docs/07-api/WEBHOOKS.md, EV-086 "real-time status
 * back"). For a work order raised from an api-sourced service request (platform.external_refs), each status event is
 * POSTed to RESIDENT_APP_WEBHOOK_URL, signed with HMAC-SHA256 over `timestamp.body` (headers X-Vertex-Timestamp /
 * X-Vertex-Signature `v1=<hex>`). Completion carries completed_at and a 5-minute signed URL of the "after" photo.
 * A non-2xx or unreachable subscriber throws, so the event is retried by the worker (BullMQ: 5 attempts, exponential);
 * the idempotent consumer marker makes a successful delivery happen once. The subscriber is the MOCK resident app.
 */
import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import type { Tx } from '../../core/request-context';
import { IdempotentConsumer } from '../../events/consumer';
import type { EventEnvelope } from '../../events/relay';
import { ObjectStorage } from '../../platform/documents/object-storage';

export const RESIDENT_STATUS_EVENTS = ['fm.workorder.assigned', 'fm.workorder.in_progress', 'fm.workorder.completed', 'fm.workorder.cancelled'] as const;

export function signWebhook(secret: string, timestamp: number, body: string) {
  return `v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

@Injectable()
export class ResidentAppWebhookConsumer extends IdempotentConsumer {
  readonly types = RESIDENT_STATUS_EVENTS;

  constructor(
    tenantTx: TenantTransaction,
    private readonly storage: ObjectStorage,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super('resident-app-webhooks', tenantTx);
  }

  protected async handle(tx: Tx, event: EventEnvelope): Promise<void> {
    const workOrderId = String(event.data.workOrderId ?? '');
    const wo = await tx.selectFrom('fm.work_orders').select(['id', 'number', 'status', 'completed_at', 'service_request_id']).where('id', '=', workOrderId).executeTakeFirst();
    if (!wo?.service_request_id) return;
    const ref = await tx.selectFrom('platform.external_refs').select(['provider', 'external_id']).where('entity_type', '=', 'service_request').where('entity_id', '=', wo.service_request_id as string).executeTakeFirst();
    if (!ref) return; // not raised through the resident app
    let photoUrl: string | null = null;
    if (event.type === 'fm.workorder.completed') {
      const photo = await tx
        .selectFrom('fm.work_order_evidence as e')
        .innerJoin('platform.documents as d', 'd.id', 'e.document_id')
        .select(['d.storage_key', 'd.title'])
        .where('e.work_order_id', '=', workOrderId)
        .where('d.scan_status', '=', 'clean')
        .orderBy('e.kind', 'asc') // 'after' sorts before 'before'
        .orderBy('e.captured_at', 'desc')
        .executeTakeFirst();
      if (photo) photoUrl = await this.storage.downloadUrl(photo.storage_key as string, photo.title as string, true);
    }
    const body = JSON.stringify({
      id: event.id,
      type: event.type,
      created: event.occurred_at,
      data: {
        provider: ref.provider,
        externalRef: ref.external_id,
        workOrderNumber: wo.number,
        status: event.type.replace('fm.workorder.', ''),
        completed_at: wo.completed_at ? new Date(wo.completed_at as string).toISOString() : null,
        photoUrl,
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const res = await fetch(this.config.RESIDENT_APP_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-vertex-timestamp': String(ts), 'x-vertex-signature': signWebhook(this.config.RESIDENT_APP_WEBHOOK_SECRET, ts, body) },
      body,
      signal: AbortSignal.timeout(10_000),
    }).catch((e: unknown) => {
      throw new Error(`resident-app webhook unreachable: ${e instanceof Error ? e.message : String(e)}`);
    });
    if (!res.ok) throw new Error(`resident-app webhook returned ${res.status}`); // retried by the worker
  }
}
