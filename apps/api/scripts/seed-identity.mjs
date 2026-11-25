#!/usr/bin/env node
// Seeds tenants, users, memberships and role assignments from seed/identity.json (synthetic data only).
// Idempotent: fixed UUIDs, upserts. Runs as app_user, so tenant-scoped rows are written under each tenant's RLS context.
// Each user's id is also its Keycloak user id (infra/keycloak/vertex-realm.json), so kc_subject = id.
// SSO users (identity.json "sso") start with kc_subject NULL and are linked on first brokered sign-in.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(resolve(here, '../../../seed/identity.json'), 'utf8'));
const url = process.env.DATABASE_URL || 'postgres://app_user:dev-only-app-password@localhost:5432/vertex';

// Deterministic ids for memberships and role assignments, derived from the user id and tenant.
const derive = (userId, tenantId, n) => `${userId.slice(0, 8)}-${tenantId.slice(9, 13)}-4${n.toString(16).padStart(3, '0')}-9000-${userId.slice(-12)}`;

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  for (const t of seed.tenants) {
    await client.query(
      `INSERT INTO platform.tenants (id, name, slug, products, jurisdiction, status) VALUES ($1, $2, $3, $4, $5, 'active')
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, products = EXCLUDED.products, status = 'active'`,
      [t.id, t.name, t.slug, t.products, t.jurisdiction],
    );
  }
  for (const u of seed.users) {
    await client.query(
      `INSERT INTO platform.users (id, email, name, kc_subject, status) VALUES ($1, $2, $3, $4, 'active')
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, status = 'active'`,
      [u.id, u.email, u.name, u.sso ? null : u.id],
    );
    for (const m of u.memberships) {
      const membershipId = derive(u.id, m.tenant, 0);
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [m.tenant]);
      await client.query(
        `INSERT INTO platform.memberships (id, tenant_id, user_id, status) VALUES ($1, $2, $3, 'active')
         ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active'`,
        [membershipId, m.tenant, u.id],
      );
      const { rows } = await client.query('SELECT id FROM platform.memberships WHERE tenant_id = $1 AND user_id = $2', [m.tenant, u.id]);
      for (const [i, role] of m.roles.entries()) {
        await client.query(
          `INSERT INTO platform.role_assignments (id, tenant_id, membership_id, role, scope_type, scope_id)
           VALUES ($1, $2, $3, $4, 'tenant', NULL) ON CONFLICT (id) DO NOTHING`,
          [derive(u.id, m.tenant, i + 1), m.tenant, rows[0].id, role],
        );
      }
      await client.query('COMMIT');
    }
  }
  // API clients (client-credentials integrations, e.g. the mock resident app). Their Keycloak clients are in vertex-realm.json.
  for (const c of seed.apiClients ?? []) {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [c.tenant]);
    await client.query(
      `INSERT INTO platform.api_clients (id, tenant_id, name, kc_client_id, scopes, scope_property_ids, status) VALUES ($1, $2, $3, $4, $5, NULL, 'active')
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, scopes = EXCLUDED.scopes, status = 'active'`,
      [c.id, c.tenant, c.name, c.kcClientId, c.scopes],
    );
    await client.query('COMMIT');
  }
  console.info(`seeded ${seed.tenants.length} tenants, ${seed.users.length} users, ${(seed.apiClients ?? []).length} API clients`);
} catch (err) {
  await client.query('ROLLBACK').catch(() => undefined);
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
