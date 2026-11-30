/**
 * FM SLA policies API (API-01): GET /fm/sla-policies, GET /fm/sla-policies/{id}, PATCH /fm/sla-policies/{id}.
 * Rules are in SlaPoliciesService.
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { PRIORITIES, SlaPoliciesService } from './sla-policies.service';

const MAX_MINUTES = 366 * 24 * 60; // a year
const target = z
  .object({
    priority: z.enum(PRIORITIES),
    responseMinutes: z.number().int().min(1).max(MAX_MINUTES),
    completionMinutes: z.number().int().min(1).max(MAX_MINUTES),
    clock: z.enum(['business', '24x7']),
  })
  .strict()
  .refine((t) => t.completionMinutes >= t.responseMinutes, { message: 'completionMinutes must not be less than responseMinutes', path: ['completionMinutes'] });
const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    calendarId: z.string().uuid().nullable().optional(),
    targets: z
      .array(target)
      .length(PRIORITIES.length)
      .refine((ts) => PRIORITIES.every((p) => ts.filter((t) => t.priority === p).length === 1), 'targets must have exactly one entry for each of P1, P2, P3 and P4')
      .optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');

@Controller('fm')
export class SlaPoliciesController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly policies: SlaPoliciesService,
  ) {}

  @Get('sla-policies')
  @Permission('fm.sla.manage')
  list() {
    return this.tenantTx.run(async () => ({ data: await this.policies.list() }));
  }

  @Get('sla-policies/:id')
  @Permission('fm.sla.manage')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.policies.get(id));
  }

  @Patch('sla-policies/:id')
  @Permission('fm.sla.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchSchema)) body: z.infer<typeof patchSchema>) {
    return this.tenantTx.run(() => this.policies.update(id, body));
  }
}
