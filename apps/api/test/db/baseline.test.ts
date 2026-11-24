/**
 * VX-002 acceptance: schema baseline, RLS, ledger triggers and grants, verified as the API role (app_user).
 * Test IDs refer to docs/12-testing (TEN = tenant isolation, FIN = financial integrity, SEC = security).
 */
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  TENANT_SCHEMAS,
  connectAsApp,
  errorOf,
  inRolledBackTx,
  insertJournal,
  insertLine,
  seedScheme,
  setTenant,
} from './helpers';

let client: pg.Client;

beforeAll(async () => {
  client = await connectAsApp();
});

afterAll(async () => {
  await client?.end();
});

async function tenantTables(): Promise<string[]> {
  const { rows } = await client.query<{ fq: string }>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS fq
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
     WHERE c.relkind = 'r' AND n.nspname = ANY($1)
     ORDER BY 1`,
    [TENANT_SCHEMAS],
  );
  return rows.map((r) => r.fq);
}

describe('roles', () => {
  it('connects as app_user, which is neither superuser nor allowed to bypass RLS', async () => {
    const { rows } = await client.query(
      'SELECT current_user AS who, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
    );
    expect(rows[0]).toEqual({ who: 'app_user', rolsuper: false, rolbypassrls: false });
  });

  it('migrator (table owner) cannot bypass RLS either', async () => {
    const { rows } = await client.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'migrator'");
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });
});

describe('RLS coverage', () => {
  it('every tenant_id table has RLS enabled, forced, and the tenant_isolation policy', async () => {
    const tables = await tenantTables();
    expect(tables.length).toBeGreaterThan(90);
    const { rows } = await client.query(
      `SELECT format('%I.%I', n.nspname, c.relname) AS fq
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
       WHERE c.relkind = 'r' AND n.nspname = ANY($1)
         AND NOT (c.relrowsecurity AND c.relforcerowsecurity
                  AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'tenant_isolation'))`,
      [TENANT_SCHEMAS],
    );
    expect(rows).toEqual([]);
  });
});

describe('TEN-05: no tenant context means no rows', () => {
  it('returns 0 rows from every tenant table on a connection that never set app.tenant_id', async () => {
    const fresh = await connectAsApp();
    try {
      for (const table of await tenantTables()) {
        const { rows } = await fresh.query(`SELECT count(*)::int AS n FROM ${table}`);
        expect({ table, n: rows[0].n }).toEqual({ table, n: 0 });
      }
    } finally {
      await fresh.end();
    }
  });

  it("hides a tenant's rows when the context is empty, another tenant, or reset after SET LOCAL", async () => {
    await inRolledBackTx(client, async () => {
      const a = await seedScheme(client);
      const count = async () => (await client.query('SELECT count(*)::int AS n FROM strata.schemes')).rows[0].n;

      expect(await count()).toBe(1);
      await setTenant(client, randomUUID());
      expect(await count()).toBe(0);
      // An empty setting is what a pooled connection sees after a SET LOCAL ends; it must not error.
      await setTenant(client, null);
      expect(await count()).toBe(0);
      await setTenant(client, a.tenantId);
      expect(await count()).toBe(1);
    });
  });
});

describe('TEN-12: writes are pinned to the current tenant', () => {
  it("rejects inserting a row with another tenant's id", async () => {
    await inRolledBackTx(client, async () => {
      const a = await seedScheme(client);
      const otherTenant = randomUUID();
      const err = await errorOf(
        client,
        `INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address)
         VALUES ($1, $2, 'Smuggled', 'X-1', 'AU-QLD', '{}'::jsonb)`,
        [randomUUID(), otherTenant],
      );
      expect(err?.message).toMatch(/row-level security/);
      // Sanity: the same insert with the current tenant succeeds.
      expect(
        await errorOf(
          client,
          `INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address)
           VALUES ($1, $2, 'Legit', 'X-2', 'AU-QLD', '{}'::jsonb)`,
          [randomUUID(), a.tenantId],
        ),
      ).toBeNull();
    });
  });

  it("rejects moving an existing row into another tenant", async () => {
    await inRolledBackTx(client, async () => {
      const a = await seedScheme(client);
      const err = await errorOf(client, 'UPDATE strata.schemes SET tenant_id = $1 WHERE id = $2', [
        randomUUID(),
        a.schemeId,
      ]);
      expect(err?.message).toMatch(/row-level security/);
    });
  });
});

describe('FIN-03: journal entries must balance', () => {
  it('fails the commit with UNBALANCED_ENTRY when debits and credits differ', async () => {
    await client.query('BEGIN');
    let commitError: Error | null = null;
    try {
      const f = await seedScheme(client);
      const j = await insertJournal(client, f);
      await insertLine(client, f, j, f.bankAccountId, 'debit', 10_000);
      await insertLine(client, f, j, f.incomeAccountId, 'credit', 9_000);
      await client.query('COMMIT');
    } catch (err) {
      commitError = err as Error;
      await client.query('ROLLBACK').catch(() => undefined);
    }
    expect(commitError?.message).toMatch(/UNBALANCED_ENTRY/);
  });

  it('accepts a balanced entry (checked immediately, then rolled back)', async () => {
    await inRolledBackTx(client, async () => {
      const f = await seedScheme(client);
      const j = await insertJournal(client, f);
      await insertLine(client, f, j, f.bankAccountId, 'debit', 10_000);
      await insertLine(client, f, j, f.incomeAccountId, 'credit', 10_000);
      expect(await errorOf(client, 'SET CONSTRAINTS strata.je_balanced IMMEDIATE')).toBeNull();
    });
  });

  it('rejects a line that is both debit and credit, or negative', async () => {
    await inRolledBackTx(client, async () => {
      const f = await seedScheme(client);
      const j = await insertJournal(client, f);
      const both = await errorOf(
        client,
        `INSERT INTO strata.ledger_lines (tenant_id, journal_entry_id, scheme_id, account_id, debit_cents, credit_cents)
         VALUES ($1, $2, $3, $4, 100, 100)`,
        [f.tenantId, j, f.schemeId, f.bankAccountId],
      );
      expect(both?.message).toMatch(/check constraint/);
      const negative = await errorOf(
        client,
        `INSERT INTO strata.ledger_lines (tenant_id, journal_entry_id, scheme_id, account_id, debit_cents, credit_cents)
         VALUES ($1, $2, $3, $4, -5, 0)`,
        [f.tenantId, j, f.schemeId, f.bankAccountId],
      );
      expect(negative?.message).toMatch(/check constraint/);
    });
  });
});

describe('FIN-09: closed periods are locked', () => {
  it('rejects a journal entry dated into a closed month with PERIOD_CLOSED', async () => {
    await inRolledBackTx(client, async () => {
      const f = await seedScheme(client);
      await client.query(
        "INSERT INTO strata.periods (tenant_id, scheme_id, month, status) VALUES ($1, $2, '2026-10-01', 'closed'), ($1, $2, '2026-11-01', 'open')",
        [f.tenantId, f.schemeId],
      );
      const closed = await errorOf(
        client,
        `INSERT INTO strata.journal_entries (id, tenant_id, scheme_id, entry_date, period, source_type, posted_by)
         VALUES ($1, $2, $3, '2026-10-15', '2026-10-01', 'test', 'test')`,
        [randomUUID(), f.tenantId, f.schemeId],
      );
      expect(closed?.message).toMatch(/PERIOD_CLOSED/);
      expect(await errorOf(client, 'SELECT 1')).toBeNull();
      await expect(insertJournal(client, f, '2026-11-01')).resolves.toBeTypeOf('string');
    });
  });
});

describe('SEC-12: audit and ledger are append-only for app_user', () => {
  it('allows INSERT but denies UPDATE, DELETE and TRUNCATE on audit_events, journal_entries and ledger_lines', async () => {
    await inRolledBackTx(client, async () => {
      const f = await seedScheme(client);
      const j = await insertJournal(client, f);
      await insertLine(client, f, j, f.bankAccountId, 'debit', 500);
      await insertLine(client, f, j, f.incomeAccountId, 'credit', 500);
      await client.query(
        `INSERT INTO platform.audit_events (id, tenant_id, actor_type, action, hash)
         VALUES ($1, $2, 'system', 'test.event', repeat('0', 64))`,
        [randomUUID(), f.tenantId],
      );

      const denied = [
        'UPDATE platform.audit_events SET action = action',
        'DELETE FROM platform.audit_events',
        'UPDATE strata.journal_entries SET memo = memo',
        'DELETE FROM strata.journal_entries',
        'UPDATE strata.ledger_lines SET debit_cents = debit_cents',
        'DELETE FROM strata.ledger_lines',
        'TRUNCATE strata.ledger_lines',
      ];
      for (const sql of denied) {
        const err = await errorOf(client, sql);
        expect({ sql, error: err?.message }).toEqual({ sql, error: expect.stringMatching(/permission denied/) });
      }
    });
  });

  it('still allows normal DML on ordinary tenant tables', async () => {
    await inRolledBackTx(client, async () => {
      const f = await seedScheme(client);
      expect(await errorOf(client, "UPDATE strata.schemes SET name = 'Renamed' WHERE id = $1", [f.schemeId])).toBeNull();
    });
  });
});
