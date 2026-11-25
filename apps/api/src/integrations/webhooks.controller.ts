/**
 * Inbound provider webhooks (docs/10-integrations/WEBHOOKS.md; API_CATALOG.md rows 173/175):
 * verify signature → persist the raw event in platform.integration_events (unique provider event id) → 204.
 * Payments (VX-024): a newly stored payment.succeeded event is processed in the same transaction — a receipt for the
 * lot named in the metadata, idempotent on the provider payment id — and marked processed.
 * Collections (VX-025, FT-ST-14): a newly stored referral.status_changed event moves the matching debt referral to the
 * reported status. Other events stay `received`.
 *
 * Signature: HMAC-SHA256 over `timestamp.body`, ±5 min, constant time, per-provider secret (AUTHENTICATION.md);
 * headers X-Signature-Timestamp / X-Signature (`v1=<hex>`). A bad signature is 401 and nothing is stored; only a
 * security log line is written (INT-T-07). The tenant comes from the event's metadata, which Vertex sets when it
 * creates the checkout session / referral; an event without a known tenant is refused (422).
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Controller, HttpCode, Inject, Logger, Module, Param, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { Public } from '../auth/public.decorator';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { AppError } from '../core/errors';
import { ArrearsService } from '../strata/arrears/arrears.service';
import { FinanceModule } from '../strata/finance/finance.controller';
import { FinanceService } from '../strata/finance/finance.service';
import { StrataModule } from '../strata/strata.module';

export const SIGNATURE_TOLERANCE_SECONDS = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function verifySignature(secret: string, timestamp: string | undefined, body: Buffer, signature: string | undefined, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(`v1=${createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')}`);
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

@Controller('integrations')
export class WebhooksController {
  private readonly log = new Logger('Security');

  constructor(
    private readonly tenantTx: TenantTransaction,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly finance: FinanceService,
    private readonly arrears: ArrearsService,
  ) {}

  @Public()
  @Post(':kind/:provider/webhook')
  @HttpCode(204)
  async receive(@Param('kind') kind: string, @Param('provider') provider: string, @Req() req: RawBodyRequest<FastifyRequest>) {
    const secret = kind === 'payments' ? this.config.PAYMENTS_WEBHOOK_SECRET : kind === 'collections' ? this.config.COLLECTIONS_WEBHOOK_SECRET : undefined;
    if (!secret || provider !== 'mock') throw new AppError(404, 'NOT_FOUND', { detail: 'Unknown webhook endpoint' });
    const raw = req.rawBody ?? Buffer.alloc(0);
    if (!verifySignature(secret, req.headers['x-signature-timestamp'] as string | undefined, raw, req.headers['x-signature'] as string | undefined)) {
      // Security log only — never the body or the signature (LOGGING.md).
      this.log.warn(`webhook.signature_invalid kind=${kind} provider=${provider} ip=${req.ip} trace_id=${req.traceId}`);
      throw new AppError(401, 'UNAUTHENTICATED', { detail: 'Invalid webhook signature' });
    }
    const event = JSON.parse(raw.toString('utf8')) as { id?: string; type?: string; data?: { metadata?: { tenantId?: string } } };
    const tenantId = event.data?.metadata?.tenantId;
    if (!event.id || !event.type) throw new AppError(422, 'VALIDATION_FAILED', { detail: 'Event id and type are required' });
    if (!tenantId || !UUID.test(tenantId)) throw new AppError(422, 'VALIDATION_FAILED', { detail: 'The event does not identify a tenant' });
    await this.tenantTx.run(
      async (tx) => {
        // Duplicate deliveries (same provider event id) are absorbed here: idempotent (INT-T-06).
        const stored = await sql<{ id: string }>`INSERT INTO platform.integration_events (id, tenant_id, provider, provider_event_id, type, payload)
            VALUES (${randomUUID()}, ${tenantId}, ${`${kind}:${provider}`}, ${event.id}, ${event.type}, ${raw.toString('utf8')}::jsonb)
            ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id`.execute(tx);
        const id = stored.rows[0]?.id;
        if (!id) return;
        let handled: boolean;
        if (kind === 'payments' && event.type === 'payment.succeeded') {
          handled = Boolean(await this.finance.providerPayment(event as never, provider, (event as { created?: string }).created ?? new Date().toISOString()));
        } else if (kind === 'collections' && event.type === 'referral.status_changed') {
          const d = (event as { data?: { referralId?: string; to?: string } }).data ?? {};
          if (!d.referralId || !d.to) throw new AppError(422, 'VALIDATION_FAILED', { detail: 'referralId and to are required' });
          handled = await this.arrears.applyReferralStatus(provider, d.referralId, d.to);
        } else {
          return;
        }
        await sql`UPDATE platform.integration_events SET status = ${handled ? 'processed' : 'ignored'}, processed_at = now() WHERE id = ${id}`.execute(tx);
      },
      { tenantId },
    );
  }
}

@Module({ imports: [FinanceModule, StrataModule], controllers: [WebhooksController] })
export class WebhooksModule {}
