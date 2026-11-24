import { type SelectQueryBuilder, sql } from 'kysely';
import type { TenantTransaction } from './database';
import { Errors } from './errors';
import type { Tx } from './request-context';

/**
 * Base for domain repositories. Every query runs on the open tenant transaction, so Postgres RLS
 * (app.tenant_id) always applies; there is no way to get a connection without a tenant.
 * Rows of another tenant, or outside the caller's scope, are simply not found (404, no enumeration).
 *
 * VX-005 adds the RBAC scope predicate (scopeFilter(user, perm)) via scoped().
 */
export abstract class ScopedRepository<Row extends { id: string }> {
  protected constructor(
    protected readonly tenantTx: TenantTransaction,
    /** Schema-qualified table, e.g. "strata.schemes". Fixed per repository, never from input. */
    protected readonly table: string,
  ) {}

  protected get tx(): Tx {
    return this.tenantTx.current();
  }

  protected get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  /** The base query for this table. Subclasses extend it with scope predicates (VX-005) and soft-delete rules. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected scoped(): SelectQueryBuilder<any, any, Row> {
    return this.tx.selectFrom(this.table).selectAll() as never;
  }

  async findById(id: string): Promise<Row | undefined> {
    return (await this.scoped().where(sql.ref('id'), '=', id).executeTakeFirst()) as Row | undefined;
  }

  async getById(id: string): Promise<Row> {
    const row = await this.findById(id);
    if (!row) throw Errors.notFound();
    return row;
  }

  /**
   * Optimistic-locked update: applies the patch and bumps `version` only if it still equals expectedVersion.
   * Missing (or out of scope) -> 404 NOT_FOUND; changed meanwhile -> 409 VERSION_CONFLICT.
   */
  async updateVersioned(id: string, expectedVersion: number, patch: Partial<Omit<Row, 'id'>>): Promise<Row> {
    const updated = await this.tx
      .updateTable(this.table)
      .set({ ...patch, version: sql`version + 1` })
      .where(sql.ref('id'), '=', id)
      .where(sql.ref('version'), '=', expectedVersion)
      .returningAll()
      .executeTakeFirst();
    if (updated) return updated as Row;
    await this.getById(id);
    throw Errors.versionConflict();
  }
}
