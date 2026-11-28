/**
 * FM technicians API (BACKEND_AUDIT M9; API_CATALOG GET/POST /fm/technicians, fm.workorder.assign; FR-FM-11).
 * Rules are in TechniciansService. Assigning a work order to a technician stays POST /fm/work-orders/{id}/assign.
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { TechniciansService } from './technicians.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');
const trades = z.array(z.string().trim().min(1).max(50)).min(1).max(20);
const rate = z.number().int().min(0).max(10_000_000);
const createSchema = z.object({ userId: z.string().uuid(), trades, hourlyRateCents: rate, regionId: z.string().uuid().nullable().optional(), calendarId: z.string().uuid().nullable().optional() }).strict();
const patchSchema = z
  .object({ trades: trades.optional(), hourlyRateCents: rate.optional(), regionId: z.string().uuid().nullable().optional(), calendarId: z.string().uuid().nullable().optional(), active: z.boolean().optional() })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');
const listQuery = z
  .object({ trade: z.string().trim().min(1).max(50).optional(), regionId: z.string().uuid().optional(), active: z.enum(['true', 'false']).transform((v) => v === 'true').optional(), date: date.optional() })
  .strict();
const getQuery = z.object({ date: date.optional() }).strict();

@Controller('fm')
export class TechniciansController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly technicians: TechniciansService,
  ) {}

  @Get('technicians')
  @Permission('fm.workorder.assign')
  list(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.tenantTx.run(() => this.technicians.list(q));
  }

  @Get('technician-candidates')
  @Permission('fm.workorder.assign')
  candidates() {
    return this.tenantTx.run(() => this.technicians.candidates());
  }

  @Get('technicians/:id')
  @Permission('fm.workorder.assign')
  get(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(getQuery)) q: z.infer<typeof getQuery>) {
    return this.tenantTx.run(() => this.technicians.get(id, q.date));
  }

  @Post('technicians')
  @Permission('fm.workorder.assign')
  create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.tenantTx.run(() => this.technicians.create(body));
  }

  @Patch('technicians/:id')
  @Permission('fm.workorder.assign')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchSchema)) body: z.infer<typeof patchSchema>) {
    return this.tenantTx.run(() => this.technicians.update(id, body));
  }
}
