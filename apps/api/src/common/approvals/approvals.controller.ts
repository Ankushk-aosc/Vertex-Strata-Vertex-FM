/**
 * Approvals API (API_CATALOG rows 43–44): GET /approvals?status=&mine=, GET /approvals/{id},
 * POST /approvals/{id}/decision. Requests are created by the owning modules (e.g. POST /fm/work-orders/{id}/approval-requests).
 * Route permission is "authenticated": what a caller sees and may decide is decided per request (approver scope,
 * subject permission, approval limit) in ApprovalsService.
 */
import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AUTHENTICATED, Permission } from '../../auth/rbac/rbac';
import { DB, TenantTransaction } from '../../core/database';
import type { Db } from '../../core/request-context';
import { ZodPipe } from '../../core/validation';
import { ApprovalsService, approvalDto } from './approvals.service';

const listQuery = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'expired', 'cancelled']).optional(), mine: z.enum(['true', 'false']).optional() }).strict();
const decisionSchema = z.object({ decision: z.enum(['approve', 'reject']), comment: z.string().max(2000).optional() }).strict();

@Controller('approvals')
export class ApprovalsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly approvals: ApprovalsService,
  ) {}

  @Get()
  @Permission(AUTHENTICATED)
  list(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.tenantTx.run(async () => ({ data: await this.approvals.list({ status: q.status, mine: q.mine === 'true' }) }));
  }

  @Get(':id')
  @Permission(AUTHENTICATED)
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => approvalDto(await this.approvals.get(id)));
  }

  @Post(':id/decision')
  @Permission(AUTHENTICATED)
  @HttpCode(200)
  decide(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(decisionSchema)) body: z.infer<typeof decisionSchema>) {
    return this.tenantTx.run(() => this.approvals.decide(id, body.decision, body.comment));
  }
}

export const APPROVAL_EXPIRY_JOB = 'approval-expiry';

/** Hourly: expires pending requests older than their expires_at, per active tenant (BR-FM-10). */
@Injectable()
export class ApprovalExpiryJob {
  readonly name = APPROVAL_EXPIRY_JOB;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly approvals: ApprovalsService,
  ) {}

  async run(at?: Date): Promise<number> {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', '=', 'active').execute();
    let n = 0;
    for (const t of tenants) n += await this.tenantTx.run(() => this.approvals.expireDue(at), { tenantId: t.id as string });
    return n;
  }
}

@Module({ controllers: [ApprovalsController], providers: [ApprovalsService, ApprovalExpiryJob], exports: [ApprovalsService, ApprovalExpiryJob] })
export class ApprovalsModule {}
