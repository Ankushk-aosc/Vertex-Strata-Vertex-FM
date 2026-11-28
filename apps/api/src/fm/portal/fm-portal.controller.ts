/**
 * FM field app sync and customer portal API (BACKEND_AUDIT M10; FR-FM-10, SCR-251/252/261).
 * - POST /fm/me/sync              fm.workorder.execute (technicians, contractors): queued offline actions, once each
 * - GET  /fm/portal/requests      fm.request.create: requests the caller reaches (see FmPortalService)
 * - POST /fm/portal/requests      fm.request.create: raise one as the caller
 * - GET  /fm/portal/requests/{id} fm.request.create: with the client-facing status timeline
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { FieldSyncService, type SyncEvent } from '../field/field-sync.service';
import { FmPortalService } from './fm-portal.service';

const geo = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyM: z.number().min(0).optional() }).strict();
const at = z.string().datetime({ offset: true }).optional();
const base = { clientEventId: z.string().uuid(), workOrderId: z.string().uuid(), occurredAt: at };
const eventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('transition'), to: z.enum(['accepted', 'declined', 'in_progress', 'on_hold', 'completed']), reason: z.string().max(200).optional(), note: z.string().max(2000).optional(), geo: geo.optional() }).strict(),
  z.object({ ...base, type: z.literal('check_in'), geo: geo.optional() }).strict(),
  z.object({ ...base, type: z.literal('checklist'), items: z.array(z.object({ id: z.string().uuid(), done: z.boolean() }).strict()).min(1).max(50) }).strict(),
  z.object({ ...base, type: z.literal('time_entry'), minutes: z.number().int().min(1).max(24 * 60) }).strict(),
]);
const syncSchema = z
  .object({ events: z.array(eventSchema).min(1).max(200) })
  .strict()
  .refine((b) => new Set(b.events.map((e) => e.clientEventId)).size === b.events.length, { message: 'each clientEventId once per batch', path: ['events'] });
const requestSchema = z
  .object({
    propertyId: z.string().uuid(),
    locationId: z.string().uuid().optional(),
    category: z.string().trim().min(1).max(60),
    description: z.string().trim().min(1).max(4000),
    accessConsent: z.object({ granted: z.boolean(), window: z.string().max(200).optional() }).strict().optional(),
  })
  .strict();
const listQuery = z.object({ status: z.enum(['submitted', 'triaged', 'converted', 'rejected', 'duplicate', 'closed']).optional() }).strict();

@Controller('fm')
export class FmPortalController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly sync: FieldSyncService,
    private readonly portal: FmPortalService,
  ) {}

  @Post('me/sync')
  @HttpCode(200)
  @Permission('fm.workorder.execute')
  syncEvents(@Body(new ZodPipe(syncSchema)) body: z.infer<typeof syncSchema>) {
    return this.tenantTx.run(() => this.sync.sync(body.events as SyncEvent[]));
  }

  @Get('portal/requests')
  @Permission('fm.request.create')
  list(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.tenantTx.run(() => this.portal.list(q));
  }

  @Post('portal/requests')
  @Permission('fm.request.create')
  create(@Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>) {
    return this.tenantTx.run(() => this.portal.create(body));
  }

  @Get('portal/requests/:id')
  @Permission('fm.request.create')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.portal.get(id));
  }
}
