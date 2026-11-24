import { randomUUID } from 'node:crypto';
import pg from 'pg';

/** The API's runtime role. Every test connects as app_user, never as the owner or a superuser. */
export const APP_DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://app_user:dev-only-app-password@localhost:5432/vertex';

export const TENANT_SCHEMAS = ['platform', 'strata', 'fm', 'common', 'ai'] as const;

export async function connectAsApp(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: APP_DATABASE_URL });
  await client.connect();
  return client;
}

/** Runs fn inside a transaction that is always rolled back, so tests leave no data behind. */
export async function inRolledBackTx<T>(client: pg.Client, fn: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    return await fn();
  } finally {
    await client.query('ROLLBACK');
  }
}

/** Equivalent of the API's per-transaction `SET LOCAL app.tenant_id`. */
export async function setTenant(client: pg.Client, tenantId: string | null): Promise<void> {
  await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId ?? '']);
}

/** Runs a statement inside a savepoint and returns its error (or null), keeping the outer transaction usable. */
export async function errorOf(client: pg.Client, sql: string, params: unknown[] = []): Promise<Error | null> {
  await client.query('SAVEPOINT probe');
  try {
    await client.query(sql, params);
    await client.query('RELEASE SAVEPOINT probe');
    return null;
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT probe');
    return err as Error;
  }
}

export interface SchemeFixture {
  tenantId: string;
  schemeId: string;
  bankAccountId: string;
  incomeAccountId: string;
}

/** Creates a tenant (platform.tenants is not tenant-scoped) and a scheme with two GL accounts, under that tenant's context. */
export async function seedScheme(client: pg.Client): Promise<SchemeFixture> {
  const tenantId = randomUUID();
  await client.query(
    "INSERT INTO platform.tenants (id, name, slug, products) VALUES ($1, 'Test tenant', $2, ARRAY['strata'])",
    [tenantId, `t-${tenantId}`],
  );
  await setTenant(client, tenantId);
  const schemeId = randomUUID();
  await client.query(
    `INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address)
     VALUES ($1, $2, 'Test scheme', $3, 'AU-QLD', '{}'::jsonb)`,
    [schemeId, tenantId, `CTS-${schemeId.slice(0, 8)}`],
  );
  const bankAccountId = randomUUID();
  const incomeAccountId = randomUUID();
  await client.query(
    `INSERT INTO strata.gl_accounts (id, tenant_id, scheme_id, code, name, type) VALUES
       ($1, $3, $4, '1100', 'Cash at bank', 'asset'),
       ($2, $3, $4, '4000', 'Levy income', 'income')`,
    [bankAccountId, incomeAccountId, tenantId, schemeId],
  );
  return { tenantId, schemeId, bankAccountId, incomeAccountId };
}

export async function insertJournal(client: pg.Client, f: SchemeFixture, period = '2026-11-01'): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO strata.journal_entries (id, tenant_id, scheme_id, entry_date, period, source_type, posted_by)
     VALUES ($1, $2, $3, $4::date, $4::date, 'test', 'test')`,
    [id, f.tenantId, f.schemeId, period],
  );
  return id;
}

export async function insertLine(
  client: pg.Client,
  f: SchemeFixture,
  journalId: string,
  accountId: string,
  side: 'debit' | 'credit',
  cents: number,
): Promise<void> {
  await client.query(
    `INSERT INTO strata.ledger_lines (tenant_id, journal_entry_id, scheme_id, account_id, debit_cents, credit_cents)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [f.tenantId, journalId, f.schemeId, accountId, side === 'debit' ? cents : 0, side === 'credit' ? cents : 0],
  );
}
