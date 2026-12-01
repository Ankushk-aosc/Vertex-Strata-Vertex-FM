/**
 * TD-01 Strata term deposits HTTP API.
 * - GET  /strata/schemes/:id/term-deposits   strata.ledger.read
 * - GET  /strata/term-deposits/:id           strata.ledger.read
 * - POST /strata/schemes/:id/term-deposits   strata.journal.post, Idempotency-Key (posts DR 1010 / CR 1000)
 * - POST /strata/term-deposits/:id/mature    strata.journal.post, Idempotency-Key (posts DR 1000 / CR 1010, CR 4100)
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Idempotent } from '../../core/idempotency';
import { ZodPipe } from '../../core/validation';
import { TermDepositsService } from './term-deposits.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cents = z.object({ amountCents: z.number().int(), currency: z.string().regex(/^[A-Z]{3}$/).optional() }).strict();
const placeSchema = z
  .object({
    fund: z.enum(['admin', 'capital_works']),
    bank: z.string().trim().min(1).max(100),
    accountRef: z.string().trim().min(1).max(60),
    principal: cents.refine((m) => m.amountCents > 0, { message: 'must be more than zero' }),
    rateBps: z.number().int().min(0).max(5000),
    placedOn: date,
    maturesOn: date,
    notes: z.string().max(1000).optional(),
  })
  .strict();
const matureSchema = z.object({ maturedOn: date, interest: cents.refine((m) => m.amountCents >= 0, { message: 'cannot be negative' }) }).strict();
const listQuery = z.object({ status: z.enum(['active', 'matured']).optional() }).strict();

@Controller('strata')
export class TermDepositsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly deposits: TermDepositsService,
  ) {}

  @Get('schemes/:id/term-deposits')
  @Permission('strata.ledger.read')
  list(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.tenantTx.run(() => this.deposits.list(id, q.status));
  }

  @Get('term-deposits/:id')
  @Permission('strata.ledger.read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.deposits.get(id));
  }

  @Post('schemes/:id/term-deposits')
  @Permission('strata.journal.post')
  @Idempotent({ ttlHours: 168 })
  place(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(placeSchema)) body: z.infer<typeof placeSchema>) {
    const { principal, ...rest } = body;
    return this.tenantTx.run(() => this.deposits.place(id, { ...rest, principalCents: principal.amountCents }));
  }

  @Post('term-deposits/:id/mature')
  @Permission('strata.journal.post')
  @Idempotent({ ttlHours: 168 })
  @HttpCode(200)
  mature(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(matureSchema)) body: z.infer<typeof matureSchema>) {
    return this.tenantTx.run(() => this.deposits.mature(id, { maturedOn: body.maturedOn, interestCents: body.interest.amountCents }));
  }
}
