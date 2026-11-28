/**
 * HTTP harness for domain DB tests: the real AppModule behind the real AuthGuard/PermissionGuard, with signed test
 * tokens per role. Each harness gets fresh tenants, so tests never see each other's rows.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type pg from 'pg';
import { AppModule } from '../../src/app.module';
import { createApp } from '../../src/bootstrap';
import { connectAsApp } from '../db/helpers';
import { LogCapture } from './log-capture';
import { assertResponseContract, attachResponseContract } from './response-contract';
import { type TestIssuer, addMembership, asTenant, createActiveTenant, createIdentity, startTestIssuer } from './test-issuer';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface Harness {
  app: NestFastifyApplication;
  db: pg.Client;
  /** Captured API log lines (pino JSON), for asserting on or debugging server-side errors. */
  logs: LogCapture;
  tenants: string[];
  /** Token for a user holding `role` (tenant scope) in tenants[tenantIndex]. */
  token(role: string, tenantIndex?: number): Promise<string>;
  /** A fresh user with the given role grants (scope defaults to tenant); returns its id and token. */
  identity(grants: Array<{ role: string; scopeType?: string; scopeId?: string; approvalLimitCents?: number }>, tenantIndex?: number): Promise<{ userId: string; token: string }>;
  call(method: Method, url: string, opts?: { role?: string; tenant?: number; token?: string; body?: unknown; headers?: Record<string, string> }): ReturnType<NestFastifyApplication['inject']>;
  /** Signs an arbitrary access token with the test issuer (e.g. a client-credentials token: azp, no tid). */
  sign(claims: Record<string, unknown>): Promise<string>;
  close(): Promise<void>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function startHarness(options: { tenants?: number; module?: any } = {}): Promise<Harness> {
  const db = await connectAsApp();
  const issuer: TestIssuer = await startTestIssuer();
  const tenants: string[] = [];
  for (let i = 0; i < (options.tenants ?? 2); i++) tenants.push(await createActiveTenant(db, `Harness tenant ${i + 1}`));
  process.env.OIDC_JWKS_URL = issuer.jwksUrl;
  // The API limits requests per client IP. Every simulated user here is the same in-process IP, so the default
  // (200 per 10 s) would count the whole file's traffic as one client and return 429 on a fast machine (CI). The
  // limiter's behaviour is tested on its own (security-hardening.test.ts API-RL-01); an explicit value still wins.
  process.env.RATE_LIMIT_MAX ??= '100000';
  const logs = new LogCapture();
  const app = await createApp({ module: options.module ?? AppModule, logDestination: logs });
  attachResponseContract(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  const cache = new Map<string, string>();
  const token = async (role: string, tenantIndex = 0) => {
    const key = `${role}@${tenantIndex}`;
    if (!cache.has(key)) {
      const id = await createIdentity(db, tenants[tenantIndex]!, role ? [role] : []);
      cache.set(key, await issuer.sign({ sub: id.subject, tid: tenants[tenantIndex] }, { exp: '30m' }));
    }
    return cache.get(key)!;
  };

  const identity = async (grants: Array<{ role: string; scopeType?: string; scopeId?: string; approvalLimitCents?: number }>, tenantIndex = 0) => {
    const tenantId = tenants[tenantIndex]!;
    const id = await createIdentity(db, tenantId, []);
    for (const g of grants) {
      await asTenant(db, tenantId, "INSERT INTO platform.role_assignments (id, tenant_id, membership_id, role, scope_type, scope_id, approval_limit_cents) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)", [
        tenantId,
        id.membershipId,
        g.role,
        g.scopeType ?? 'tenant',
        g.scopeId ?? null,
        g.approvalLimitCents ?? null,
      ]);
    }
    return { userId: id.userId, token: await issuer.sign({ sub: id.subject, tid: tenantId }, { exp: '30m' }) };
  };

  return {
    app,
    db,
    logs,
    tenants,
    token,
    identity,
    async call(method, url, opts = {}) {
      const bearer = opts.token ?? (await token(opts.role ?? 'tenant_admin', opts.tenant ?? 0));
      return app.inject({
        method,
        url: `/api/v1${url}`,
        headers: { authorization: `Bearer ${bearer}`, ...(opts.headers ?? {}) },
        payload: opts.body as never,
      });
    },
    sign: (claims) => issuer.sign(claims, { exp: '30m' }),
    async close() {
      await app.close();
      await issuer.close();
      await db.end();
      assertResponseContract();
    },
  };
}

export { addMembership };
