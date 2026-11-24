/**
 * VX-005 acceptance through HTTP with real signed tokens: route permissions (RBAC-N08, RBAC-N09) and fail-closed routes.
 */
import { Controller, Get, Module, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { Permission } from '../../src/auth/rbac/rbac';
import { createApp } from '../../src/bootstrap';
import { LogCapture } from '../support/log-capture';
import { type TestIssuer, asTenant, createActiveTenant, createIdentity, startTestIssuer } from '../support/test-issuer';
import { connectAsApp } from './helpers';

@Controller('_rbac')
class RbacProbeController {
  @Get('tenants')
  @Permission('platform.tenant.manage')
  listTenants() {
    return { ok: true };
  }

  @Post('arrears')
  @Permission('strata.arrears.manage')
  holdArrears() {
    return { ok: true };
  }

  @Get('arrears')
  @Permission('strata.arrears.manage')
  readArrears() {
    return { ok: true };
  }

  @Get('undeclared')
  undeclared() {
    return { leaked: true };
  }
}

@Module({ imports: [AppModule], controllers: [RbacProbeController] })
class RbacTestModule {}

let app: NestFastifyApplication;
let db: pg.Client;
let issuer: TestIssuer;
let tenant: string;
const users: string[] = [];
const tokenFor = new Map<string, string>();

const call = (method: 'GET' | 'POST', url: string, role: string) =>
  app.inject({ method, url: `/api/v1/_rbac/${url}`, headers: { authorization: `Bearer ${tokenFor.get(role)}` }, payload: method === 'POST' ? {} : undefined });

beforeAll(async () => {
  db = await connectAsApp();
  tenant = await createActiveTenant(db, 'RBAC test');
  issuer = await startTestIssuer();
  for (const role of ['platform_admin', 'strata_manager', 'strata_accountant', 'auditor', 'occupier']) {
    const id = await createIdentity(db, tenant, [role]);
    users.push(id.userId);
    tokenFor.set(role, await issuer.sign({ sub: id.subject, tid: tenant }, { exp: '30m' }));
  }
  process.env.OIDC_JWKS_URL = issuer.jwksUrl;
  app = await createApp({ module: RbacTestModule, logDestination: new LogCapture() });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await app?.close();
  await asTenant(db, tenant, 'DELETE FROM platform.role_assignments').catch(() => undefined);
  await asTenant(db, tenant, 'DELETE FROM platform.memberships').catch(() => undefined);
  await db.query('DELETE FROM platform.tenants WHERE id = $1', [tenant]).catch(() => undefined);
  await db.query('DELETE FROM platform.users WHERE id = ANY($1)', [users]).catch(() => undefined);
  await issuer?.close();
  await db?.end();
});

describe('route permissions', () => {
  it('RBAC-N08: strata_manager calling a platform.tenant.manage route → 403 FORBIDDEN; platform_admin → 200', async () => {
    const res = await call('GET', 'tenants', 'strata_manager');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'FORBIDDEN' });
    expect((await call('GET', 'tenants', 'platform_admin')).statusCode).toBe(200);
  });

  it('RBAC-N09: the auditor can read arrears but every write is 403', async () => {
    expect((await call('GET', 'arrears', 'auditor')).statusCode).toBe(200);
    expect((await call('POST', 'arrears', 'auditor')).statusCode).toBe(403);
    expect((await call('POST', 'arrears', 'strata_accountant')).statusCode).toBe(201);
  });

  it('a role without the permission is refused even for reads', async () => {
    expect((await call('GET', 'arrears', 'occupier')).statusCode).toBe(403);
  });

  it('fails closed: a non-public route with no @Permission is refused for everyone', async () => {
    for (const role of ['platform_admin', 'strata_manager']) expect((await call('GET', 'undeclared', role)).statusCode).toBe(403);
  });

  it('authentication still comes first: no token → 401, not 403', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/_rbac/tenants' });
    expect(res.statusCode).toBe(401);
  });
});
