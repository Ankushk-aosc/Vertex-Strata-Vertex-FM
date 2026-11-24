import { Global, Inject, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import type { AppConfig } from '../config';
import { APP_CONFIG } from './config.module';
import { Errors } from './errors';
import { type Db, type Tx, currentContext, requestContext } from './request-context';

export const DB = Symbol('DB');

/**
 * Postgres `date` columns are calendar dates (due dates, ownership periods) and stay 'YYYY-MM-DD' strings. The pg
 * default turns them into a Date at local midnight, which shifts by a day when serialised in a non-UTC zone (AEST).
 */
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);

/**
 * Kysely over a pg pool, connected as app_user (no BYPASSRLS). The pool connects lazily,
 * so building the app (unit tests) does not need a database.
 */
export function createDb(databaseUrl: string): Db {
  return new Kysely({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: databaseUrl, max: 10 }) }),
  });
}

/**
 * Runs work in a transaction pinned to one tenant: `SET LOCAL app.tenant_id` (via set_config(..., true)),
 * which every RLS policy reads. The setting ends with the transaction, so a pooled connection never
 * carries a tenant into the next request.
 *
 * Nested calls for the same tenant join the open transaction (AsyncLocalStorage), so an interceptor
 * (idempotency) and the handler's repositories share one atomic unit.
 */
@Injectable()
export class TenantTransaction {
  constructor(@Inject(DB) private readonly db: Db) {}

  async run<T>(fn: (tx: Tx) => Promise<T>, options: { tenantId?: string } = {}): Promise<T> {
    const store = currentContext() ?? {};
    const tenantId = options.tenantId ?? store.principal?.tenantId;
    if (!tenantId) throw Errors.unauthenticated('No tenant context');

    if (store.tx) {
      // A different tenant inside an open transaction is a programming error, never a silent switch.
      if (store.txTenantId !== tenantId) throw new Error('TenantTransaction: nested call for a different tenant');
      return fn(store.tx);
    }

    return this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`.execute(tx);
      return requestContext.run({ ...store, tx, txTenantId: tenantId }, () => fn(tx));
    });
  }

  /** The open transaction; throws if called outside run(). Repositories use this so they can never skip the tenant. */
  current(): Tx {
    const tx = currentContext()?.tx;
    if (!tx) throw new Error('No open tenant transaction: call TenantTransaction.run() first');
    return tx;
  }

  /** The tenant of the open transaction, for writing tenant_id on inserts (RLS rejects any other value). */
  currentTenantId(): string {
    const tenantId = currentContext()?.txTenantId;
    if (!tenantId) throw new Error('No open tenant transaction: call TenantTransaction.run() first');
    return tenantId;
  }
}

@Global()
@Module({
  providers: [
    { provide: DB, inject: [APP_CONFIG], useFactory: (config: AppConfig): Db => createDb(config.DATABASE_URL) },
    TenantTransaction,
  ],
  exports: [DB, TenantTransaction],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DB) private readonly db: Db) {}

  async onModuleDestroy(): Promise<void> {
    await this.db.destroy();
  }
}
