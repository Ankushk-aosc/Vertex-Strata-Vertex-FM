/**
 * Vertex Owner Portal API (BACKEND_AUDIT M6; docs/07-api/OPENAPI.yaml tag Portal). Rules are in PortalService.
 * - GET  /portal/home                  strata.scheme.read (owners, occupiers, committee; staff see their own contacts)
 * - GET  /portal/schemes/:id/summary   strata.ledger.read over the whole scheme (committee, staff); owners 404
 * - POST /portal/payments/intent       strata.payment.create, owner of the lot today; Idempotency-Key (24 h)
 * Meetings and voting (/strata/my-meetings, /strata/meetings/:id/ballot, /strata/motions/:id/votes) and the walls
 * (/strata/schemes/:id/wall) are the M3 and M4 APIs, which the portal screens use directly.
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Idempotent } from '../../core/idempotency';
import { ZodPipe } from '../../core/validation';
import { PortalService } from './portal.service';

const intentSchema = z.object({ lotId: z.string().uuid(), chargeIds: z.array(z.string().uuid()).min(1).max(50).optional() }).strict();

@Controller('portal')
export class PortalController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly portal: PortalService,
  ) {}

  @Get('home')
  @Permission('strata.scheme.read')
  home() {
    return this.tenantTx.run(() => this.portal.home());
  }

  @Get('schemes/:id/summary')
  @Permission('strata.ledger.read')
  summary(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.portal.schemeSummary(id));
  }

  @Post('payments/intent')
  @Permission('strata.payment.create')
  @Idempotent({ ttlHours: 24 })
  intent(@Body(new ZodPipe(intentSchema)) body: z.infer<typeof intentSchema>) {
    return this.tenantTx.run(() => this.portal.paymentIntent(body));
  }
}
