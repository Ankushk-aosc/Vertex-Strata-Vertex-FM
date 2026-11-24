/**
 * VX-003 acceptance against a real, migrated Postgres, through HTTP, as app_user, authenticated with real JWTs (VX-004).
 * Test IDs refer to docs/12-testing/API_TESTS.md.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/bootstrap';
import { LogCapture } from '../support/log-capture';
import { type TestIssuer, createIdentity, startTestIssuer } from '../support/test-issuer';
import { ApiCoreTestModule } from './api-core.app';
import { connectAsApp } from './helpers';

const BASE = '/api/v1/_test/schemes';
const tenantA = randomUUID();
const tenantB = randomUUID();
const actor = 'user-a1';

let app: NestFastifyApplication;
let db: pg.Client;
let issuer: TestIssuer;
const tokens = new Map<string, string>();
const userIds: string[] = [];

/** Real signed access tokens (VX-004): one identity per (tenant, actor), created in beforeAll. */
async function login(tenantId: string, actorKey = actor): Promise<void> {
  const id = await createIdentity(db, tenantId, ['strata_manager']);
  userIds.push(id.userId);
  tokens.set(`${tenantId}|${actorKey}`, await issuer.sign({ sub: id.subject, tid: tenantId }, { exp: '30m' }));
}

function as(tenantId: string, actorKey = actor) {
  const token = tokens.get(`${tenantId}|${actorKey}`);
  if (!token) throw new Error(`no test identity for ${tenantId}|${actorKey}`);
  return { authorization: `Bearer ${token}` };
}

async function count(tenantId: string, where: string, params: unknown[]): Promise<number> {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM strata.schemes WHERE ${where}`, params);
    return rows[0].n;
  } finally {
    await db.query('COMMIT');
  }
}

async function cleanup(tenantId: string): Promise<void> {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  await db.query('DELETE FROM platform.idempotency_keys');
  await db.query('DELETE FROM strata.schemes');
  await db.query('DELETE FROM platform.role_assignments');
  await db.query('DELETE FROM platform.memberships');
  await db.query('COMMIT');
  await db.query('DELETE FROM platform.tenants WHERE id = $1', [tenantId]);
}

beforeAll(async () => {
  db = await connectAsApp();
  for (const id of [tenantA, tenantB]) {
    await db.query("INSERT INTO platform.tenants (id, name, slug, products, status) VALUES ($1, 'API core test', $2, ARRAY['strata'], 'active')", [
      id,
      `api-core-${id}`,
    ]);
  }
  issuer = await startTestIssuer();
  process.env.OIDC_JWKS_URL = issuer.jwksUrl;
  await login(tenantA);
  await login(tenantA, 'user-a2');
  await login(tenantB);
  app = await createApp({ module: ApiCoreTestModule, logDestination: new LogCapture() });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await app?.close();
  for (const id of [tenantA, tenantB]) await cleanup(id).catch(() => undefined);
  if (userIds.length) await db.query('DELETE FROM platform.users WHERE id = ANY($1)', [userIds]).catch(() => undefined);
  await issuer?.close();
  await db?.end();
});

describe('idempotency (IDEMPOTENCY.md)', () => {
  it('API-IDEM-01: same key and body twice -> one write, and the replay returns the original response', async () => {
    const key = `idem-${randomUUID()}`;
    const name = `Idem ${key}`;
    const first = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key }, payload: { name } });
    const second = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key }, payload: { name } });

    expect(first.statusCode).toBe(201);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(second.statusCode).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    // Byte-identical body, including the per-request nonce: the handler did not run again.
    expect(second.json()).toEqual(first.json());
    expect(await count(tenantA, 'name = $1', [name])).toBe(1);
  });

  it('treats a reordered but equal JSON body as the same request', async () => {
    const key = `idem-${randomUUID()}`;
    const name = `Reorder ${key}`;
    await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key, 'content-type': 'application/json' }, payload: `{"name":"${name}","delayMs":0}` });
    const replay = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key, 'content-type': 'application/json' }, payload: `{"delayMs":0,"name":"${name}"}` });
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(await count(tenantA, 'name = $1', [name])).toBe(1);
  });

  it('API-IDEM-02: same key with a different body -> 409 IDEMPOTENCY_KEY_REUSED, no second write', async () => {
    const key = `idem-${randomUUID()}`;
    await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key }, payload: { name: `First ${key}` } });
    const res = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key }, payload: { name: `Second ${key}` } });
    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
    expect(await count(tenantA, 'name = $1', [`Second ${key}`])).toBe(0);
  });

  it('API-IDEM-03: concurrent duplicates -> exactly one write; the other gets REQUEST_IN_PROGRESS or the replay', async () => {
    const key = `idem-${randomUUID()}`;
    const name = `Concurrent ${key}`;
    const send = () =>
      app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key }, payload: { name, delayMs: 800 } });
    const results = await Promise.all([send(), send()]);
    const fresh = results.filter((r) => r.statusCode === 201 && r.headers['idempotent-replayed'] === undefined);
    expect(fresh).toHaveLength(1);
    const other = results.find((r) => r !== fresh[0])!;
    if (other.statusCode === 409) {
      expect(other.json().code).toBe('REQUEST_IN_PROGRESS');
      expect(other.headers['retry-after']).toBe('1');
    } else {
      expect(other.statusCode).toBe(201);
      expect(other.headers['idempotent-replayed']).toBe('true');
    }
    expect(await count(tenantA, 'name = $1', [name])).toBe(1);
  });

  it('API-IDEM-04: a missing or too-short key -> 400 MALFORMED_REQUEST and nothing is written', async () => {
    const name = `NoKey ${randomUUID()}`;
    for (const headers of [as(tenantA), { ...as(tenantA), 'idempotency-key': 'short' }]) {
      const res = await app.inject({ method: 'POST', url: BASE, headers, payload: { name } });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'MALFORMED_REQUEST', errors: [{ path: '/headers/idempotency-key' }] });
    }
    expect(await count(tenantA, 'name = $1', [name])).toBe(0);
  });

  it('rolls back the write and the key together when the handler fails, so a retry succeeds once', async () => {
    const key = `idem-${randomUUID()}`;
    const name = `FailOnce ${key}`;
    const headers = { ...as(tenantA), 'idempotency-key': key };
    const failed = await app.inject({ method: 'POST', url: BASE, headers, payload: { name, failOnce: true } });
    expect(failed.statusCode).toBe(422);
    expect(await count(tenantA, 'name = $1', [name])).toBe(0);
    const retry = await app.inject({ method: 'POST', url: BASE, headers, payload: { name, failOnce: true } });
    expect(retry.statusCode).toBe(201);
    expect(retry.headers['idempotent-replayed']).toBeUndefined();
    expect(await count(tenantA, 'name = $1', [name])).toBe(1);
  });

  it('scopes keys by tenant and actor', async () => {
    const key = `idem-${randomUUID()}`;
    const name = `Scoped ${key}`;
    const a = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': key }, payload: { name } });
    const otherActor = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA, 'user-a2'), 'idempotency-key': key }, payload: { name } });
    const otherTenant = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantB), 'idempotency-key': key }, payload: { name } });
    for (const res of [a, otherActor, otherTenant]) {
      expect(res.statusCode).toBe(201);
      expect(res.headers['idempotent-replayed']).toBeUndefined();
    }
    expect(await count(tenantA, 'name = $1', [name])).toBe(2);
    expect(await count(tenantB, 'name = $1', [name])).toBe(1);
  });

  it('rejects an unauthenticated write with 401 before touching the database', async () => {
    const res = await app.inject({ method: 'POST', url: BASE, headers: { 'idempotency-key': `idem-${randomUUID()}` }, payload: { name: 'x' } });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('UNAUTHENTICATED');
  });
});

describe('cursor pagination (PAGINATION.md)', () => {
  const pageTenant = randomUUID();

  beforeAll(async () => {
    await db.query("INSERT INTO platform.tenants (id, name, slug, products, status) VALUES ($1, 'Paging', $2, ARRAY['strata'], 'active')", [pageTenant, `paging-${pageTenant}`]);
    await login(pageTenant);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [pageTenant]);
    // 120 rows in groups of 10 that share a created_at, each group 1 microsecond apart:
    // ties exercise the id tie-breaker, and microsecond steps would break a millisecond-precision cursor.
    await db.query(
      `INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address, status, created_at)
       SELECT gen_random_uuid(), $1, 'Scheme ' || lpad(i::text, 3, '0'), 'PG-' || i, 'AU-QLD', '{}'::jsonb,
              CASE WHEN i % 3 = 0 THEN 'inactive' ELSE 'active' END,
              '2026-11-23 00:00:00+00'::timestamptz + ((i / 10) * interval '1 microsecond')
       FROM generate_series(1, 120) AS i`,
      [pageTenant],
    );
    await db.query('COMMIT');
  });

  afterAll(async () => {
    await cleanup(pageTenant);
  });

  async function expectedIds(where = 'true'): Promise<string[]> {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [pageTenant]);
    const { rows } = await db.query(`SELECT id FROM strata.schemes WHERE ${where} ORDER BY created_at DESC, id ASC`);
    await db.query('COMMIT');
    return rows.map((r) => r.id);
  }

  async function walk(query: string): Promise<{ ids: string[]; pages: number }> {
    const ids: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url: string = `${BASE}?${query}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res = await app.inject({ method: 'GET', url, headers: as(pageTenant) });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      ids.push(...body.data.map((r: { id: string }) => r.id));
      expect(body.hasMore).toBe(body.nextCursor !== null);
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor && pages < 20);
    return { ids, pages };
  }

  it('API-PAGE-01: walks 120 rows in pages of 25 with no duplicates or gaps, in the default -createdAt,id order', async () => {
    const { ids, pages } = await walk('limit=25');
    expect(pages).toBe(5);
    expect(new Set(ids).size).toBe(120);
    expect(ids).toEqual(await expectedIds());
  });

  it('pages a filtered list and keeps the filter applied on every page', async () => {
    const { ids } = await walk('limit=7&status=inactive');
    expect(ids).toEqual(await expectedIds("status = 'inactive'"));
    expect(ids).toHaveLength(40);
  });

  it('returns a capped total only when asked', async () => {
    const plain = (await app.inject({ method: 'GET', url: `${BASE}?limit=5`, headers: as(pageTenant) })).json();
    expect(plain).not.toHaveProperty('total');
    const withTotal = (await app.inject({ method: 'GET', url: `${BASE}?limit=5&include=total`, headers: as(pageTenant) })).json();
    expect(withTotal.total).toBe(120);
    expect(withTotal.data).toHaveLength(5);
  });

  it('API-PAGE-02: a tampered cursor or one reused with other filters -> 400 INVALID_CURSOR', async () => {
    const first = (await app.inject({ method: 'GET', url: `${BASE}?limit=10`, headers: as(pageTenant) })).json();
    const cursor: string = first.nextCursor;
    const [data, mac] = cursor.split('.') as [string, string];
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
    payload.v[0] = '2099-01-01 00:00:00+00';
    const tampered = `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${mac}`;

    for (const url of [
      `${BASE}?limit=10&cursor=${encodeURIComponent(tampered)}`,
      `${BASE}?limit=10&cursor=not-a-cursor`,
      `${BASE}?limit=10&status=active&cursor=${encodeURIComponent(cursor)}`,
      `${BASE}?limit=10&sort=name&cursor=${encodeURIComponent(cursor)}`,
    ]) {
      const res = await app.inject({ method: 'GET', url, headers: as(pageTenant) });
      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.json()).toMatchObject({ code: 'INVALID_CURSOR', traceId: expect.stringMatching(/^[0-9a-f]{32}$/) });
    }
  });

  it('API-FILT-01: an unknown filter -> 400 UNKNOWN_FILTER', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}?colour=red`, headers: as(pageTenant) });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'UNKNOWN_FILTER', errors: [{ path: '/query/colour' }] });
  });

  it("never returns another tenant's rows", async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}?limit=100`, headers: as(tenantB) });
    const names: string[] = res.json().data.map((r: { name: string }) => r.name);
    expect(names.some((n) => n.startsWith('Scheme '))).toBe(false);
  });
});

describe('API-LOCK-01: optimistic locking with ETag / If-Match', () => {
  it('updates with the current version, rejects a stale one with 409 VERSION_CONFLICT, and requires If-Match', async () => {
    const created = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': `idem-${randomUUID()}` }, payload: { name: 'Lock test' } });
    const id: string = created.json().id;

    const got = await app.inject({ method: 'GET', url: `${BASE}/${id}`, headers: as(tenantA) });
    expect(got.headers.etag).toBe('"1"');

    const ok = await app.inject({ method: 'PATCH', url: `${BASE}/${id}`, headers: { ...as(tenantA), 'if-match': '"1"' }, payload: { name: 'Lock test v2' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers.etag).toBe('"2"');
    expect(ok.json()).toMatchObject({ name: 'Lock test v2', version: 2 });

    const stale = await app.inject({ method: 'PATCH', url: `${BASE}/${id}`, headers: { ...as(tenantA), 'if-match': '"1"' }, payload: { name: 'Lost update' } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('VERSION_CONFLICT');
    expect(await count(tenantA, 'id = $1 AND name = $2', [id, 'Lock test v2'])).toBe(1);

    const missing = await app.inject({ method: 'PATCH', url: `${BASE}/${id}`, headers: as(tenantA), payload: { name: 'No header' } });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().code).toBe('MALFORMED_REQUEST');
  });

  it("returns 404 (not 403 or 409) for another tenant's resource, on read and on update", async () => {
    const created = await app.inject({ method: 'POST', url: BASE, headers: { ...as(tenantA), 'idempotency-key': `idem-${randomUUID()}` }, payload: { name: 'Tenant A only' } });
    const id: string = created.json().id;
    const read = await app.inject({ method: 'GET', url: `${BASE}/${id}`, headers: as(tenantB) });
    expect(read.statusCode).toBe(404);
    expect(read.json().code).toBe('NOT_FOUND');
    const write = await app.inject({ method: 'PATCH', url: `${BASE}/${id}`, headers: { ...as(tenantB), 'if-match': '"1"' }, payload: { name: 'Hijack' } });
    expect(write.statusCode).toBe(404);
    expect(await count(tenantA, 'id = $1 AND name = $2', [id, 'Tenant A only'])).toBe(1);
  });
});

describe('probes', () => {
  it('/healthz is up and /readyz reports Postgres and Redis', async () => {
    expect((await app.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
    const ready = await app.inject({ method: 'GET', url: '/readyz' });
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toEqual({ status: 'ready', checks: { postgres: 'ok', redis: 'ok' } });
  });
});
