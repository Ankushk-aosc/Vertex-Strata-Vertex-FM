/**
 * A test-only app for the API core: AppModule plus a small "schemes" resource that exercises the tenant
 * transaction, ScopedRepository, idempotency, keyset pagination and optimistic locking end to end.
 *
 * TestPrincipalGuard stands in for the VX-004 AuthGuard by reading x-test-tenant / x-test-actor headers.
 * It exists only in this test module; the real app never trusts a client-supplied tenant.
 */
import { randomUUID } from 'node:crypto';
import {
  Body,
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  Headers,
  Inject,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { AppModule } from '../../src/app.module';
import type { AppConfig } from '../../src/config';
import { APP_CONFIG } from '../../src/core/config.module';
import { TenantTransaction } from '../../src/core/database';
import { AppError } from '../../src/core/errors';
import { Idempotent } from '../../src/core/idempotency';
import { type ListSpec, applyFilters, parseListQuery } from '../../src/core/list-query';
import { parseIfMatch, setEtag } from '../../src/core/locking';
import { type Page, listPage } from '../../src/core/pagination';
import { ScopedRepository } from '../../src/core/scoped-repository';
import { ZodPipe } from '../../src/core/validation';

export interface SchemeRow {
  id: string;
  name: string;
  registration_no: string;
  status: string;
  version: number;
  created_at: Date;
}

@Injectable()
class TestPrincipalGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const tenantId = req.headers['x-test-tenant'];
    const actorId = req.headers['x-test-actor'];
    if (typeof tenantId === 'string' && typeof actorId === 'string') {
      req.principal = { tenantId, actorId, actorType: 'user' };
    }
    return true;
  }
}

@Injectable()
class SchemeRepository extends ScopedRepository<SchemeRow> {
  constructor(tenantTx: TenantTransaction) {
    super(tenantTx, 'strata.schemes');
  }

  async insert(name: string): Promise<SchemeRow> {
    return (await this.tx
      .insertInto('strata.schemes')
      .values({ id: randomUUID(), tenant_id: this.tenantId, name, registration_no: `REG-${randomUUID().slice(0, 8)}`, jurisdiction: 'AU-QLD', address: '{}' })
      .returning(['id', 'name', 'registration_no', 'status', 'version', 'created_at'])
      .executeTakeFirstOrThrow()) as SchemeRow;
  }
}

export const schemeSpec: ListSpec = {
  filters: { status: { column: 'status', type: 'text' }, name: { column: 'name', type: 'text' } },
  sortable: { createdAt: { column: 'created_at', type: 'timestamptz' }, name: { column: 'name', type: 'text' } },
  defaultSort: '-createdAt',
};

const createSchema = z.object({ name: z.string().min(1), delayMs: z.number().int().max(3000).optional(), failOnce: z.boolean().optional() });
const patchSchema = z.object({ name: z.string().min(1) });

/** Tracks failOnce per name so the first attempt fails after writing and the retry succeeds. */
const failedOnce = new Set<string>();

@Controller('_test/schemes')
class SchemeTestController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly schemes: SchemeRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post()
  @Idempotent()
  create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.tenantTx.run(async (tx) => {
      const row = await this.schemes.insert(body.name);
      if (body.delayMs) await sql`SELECT pg_sleep(${body.delayMs / 1000})`.execute(tx);
      if (body.failOnce && !failedOnce.has(body.name)) {
        failedOnce.add(body.name);
        throw new AppError(422, 'VALIDATION_FAILED', { detail: 'simulated failure after the write' });
      }
      return { id: row.id, name: row.name, requestNonce: randomUUID() };
    });
  }

  @Get()
  list(@Query() query: Record<string, unknown>): Promise<Page<Record<string, unknown>>> {
    const list = parseListQuery(query, schemeSpec);
    return this.tenantTx.run((tx) =>
      listPage(applyFilters(tx.selectFrom('strata.schemes').select(['id', 'name', 'status']), list, schemeSpec), list, {
        secret: this.config.CURSOR_SECRET,
        tx,
      }),
    );
  }

  @Get(':id')
  async get(@Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    const row = await this.tenantTx.run(() => this.schemes.getById(id));
    setEtag(reply, row.version);
    return { id: row.id, name: row.name, version: row.version };
  }

  @Patch(':id')
  async patch(
    @Param('id') id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodPipe(patchSchema)) body: z.infer<typeof patchSchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const version = parseIfMatch(ifMatch);
    const row = await this.tenantTx.run(() => this.schemes.updateVersioned(id, version, { name: body.name }));
    setEtag(reply, row.version);
    return { id: row.id, name: row.name, version: row.version };
  }
}

@Module({
  imports: [AppModule],
  controllers: [SchemeTestController],
  providers: [SchemeRepository, { provide: APP_GUARD, useClass: TestPrincipalGuard }],
})
export class ApiCoreTestModule {}
