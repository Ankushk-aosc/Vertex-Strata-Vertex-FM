/**
 * Strata Arrears API (VX-025; FR-ST-11..14).
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Idempotent } from '../../core/idempotency';
import { ZodPipe } from '../../core/validation';
import { ArrearsService } from './arrears.service';

const levelRuleSchema = z
  .object({
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    daysOverdue: z.number().int().min(1).max(365),
    minBalanceCents: z.number().int().min(0).optional(),
    feeCents: z.number().int().min(0),
    templateKey: z.string().min(1).max(100),
    action: z.enum(['notice', 'notice_and_task', 'eligible_for_referral']).optional(),
  })
  .strict();
const policySchema = z
  .object({ levels: z.array(levelRuleSchema).min(1).max(3) })
  .strict()
  .superRefine((p, ctx) => {
    const levels = p.levels.map((l) => l.level);
    if (new Set(levels).size !== levels.length) ctx.addIssue({ code: 'custom', path: ['levels'], message: 'each level may appear once' });
    const sorted = [...p.levels].sort((a, b) => a.level - b.level);
    for (let i = 1; i < sorted.length; i++) if (sorted[i]!.daysOverdue <= sorted[i - 1]!.daysOverdue) ctx.addIssue({ code: 'custom', path: ['levels'], message: 'a higher level needs more days overdue' });
  });
const holdSchema = z.object({ reason: z.string().max(500).optional() }).strict();
const planSchema = z.object({ instalments: z.array(z.object({ dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amountCents: z.number().int().positive() }).strict()).min(1).max(24) }).strict();

@Controller('strata')
export class ArrearsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly arrears: ArrearsService,
  ) {}

  @Get('schemes/:id/arrears-policy')
  @Permission('strata.arrears.manage')
  getPolicy(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.arrears.getPolicy(id));
  }

  @Put('schemes/:id/arrears-policy')
  @Permission('strata.arrears.manage')
  putPolicy(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(policySchema)) body: z.infer<typeof policySchema>) {
    return this.tenantTx.run(() => this.arrears.upsertPolicy(id, body.levels));
  }

  @Get('schemes/:id/arrears-cases')
  @Permission('strata.arrears.manage')
  listCases(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.arrears.listCases(id));
  }

  @Post('schemes/:id/arrears/evaluate')
  @Permission('strata.arrears.manage')
  evaluate(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.arrears.evaluateScheme(id));
  }

  @Post('arrears-cases/:id/hold')
  @Permission('strata.arrears.manage')
  hold(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(holdSchema)) body: z.infer<typeof holdSchema>) {
    return this.tenantTx.run(() => this.arrears.setHold(id, true, body.reason));
  }

  @Post('arrears-cases/:id/release')
  @Permission('strata.arrears.manage')
  release(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.arrears.setHold(id, false));
  }

  @Post('lots/:id/payment-plans')
  @Permission('strata.arrears.manage')
  paymentPlan(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(planSchema)) body: z.infer<typeof planSchema>) {
    return this.tenantTx.run(() => this.arrears.createPaymentPlan(id, body.instalments));
  }

  @Post('arrears-cases/:id/refer')
  @Permission('strata.arrears.refer')
  @Idempotent()
  refer(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.arrears.referToCollections(id));
  }
}
