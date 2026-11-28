import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import type { Principal, RoleGrant } from '../../core/request-context';
import { GRANTS, PERMISSIONS, ROLES } from './catalog.generated';
import { CLIENT_SCOPE_PERMISSIONS, can, permissionsOf, scopeContains } from './rbac';
import { scopeOf } from './scope';
import { listRoutes, unguardedRoutes } from './route-coverage';

const grant = (role: string, scopeType = 'tenant', scopeId: string | null = null): RoleGrant => ({ role, scopeType, scopeId, approvalLimitCents: null });
const who = (...roles: RoleGrant[]): Principal => ({ tenantId: 't', actorId: 'u', actorType: 'user', roles });

describe('permission catalogue', () => {
  it('matches the matrix in docs/04-shared-platform/RBAC.md exactly (regenerate with gen:rbac)', async () => {
    // @ts-expect-error — plain ESM script without type declarations
    const { buildCatalog } = await import('../../../scripts/gen-rbac-catalog.mjs');
    const doc = readFileSync(resolve(__dirname, '../../../../../docs/04-shared-platform/RBAC.md'), 'utf8');
    const fromDoc = buildCatalog(doc);
    expect(fromDoc.roles).toEqual([...ROLES]);
    expect(fromDoc.permissions).toEqual([...PERMISSIONS]);
    expect(fromDoc.grants).toEqual(GRANTS);
  });

  it('has the 13 system roles from PERSONAS.md', () => {
    expect(ROLES).toHaveLength(13);
    expect(ROLES).toContain('auditor');
  });

  it('contains only well-formed permission keys, each granted to at least one role', () => {
    const granted = new Set(Object.values(GRANTS).flatMap((g) => Object.keys(g)));
    for (const p of PERMISSIONS) {
      expect(p).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
      expect(granted.has(p), p).toBe(true);
    }
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });
});

describe('can()', () => {
  it('follows the matrix: strata_manager may approve budgets but not manage tenants (RBAC-N08)', () => {
    const p = who(grant('strata_manager'));
    expect(can(p, 'strata.budget.approve').allowed).toBe(true);
    expect(can(p, 'platform.tenant.manage').allowed).toBe(false);
  });

  it('never lets read-only grants or the auditor write (RBAC-N09)', () => {
    const auditor = who(grant('auditor'));
    expect(can(auditor, 'strata.arrears.manage').allowed).toBe(true); // R in the matrix: read
    expect(can(auditor, 'strata.arrears.manage', undefined, true).allowed).toBe(false);
    for (const p of PERMISSIONS) expect(can(auditor, p, undefined, true).allowed).toBe(false);
    const committee = who(grant('committee_member', 'scheme', 's1'));
    expect(can(committee, 'strata.scheme.read', { schemeId: 's1' }, true).allowed).toBe(false); // R(scheme)
  });

  it('respects assignment scope: scheme, lot, region/property, supplier and client', () => {
    const committee = who(grant('committee_member', 'scheme', 's1'));
    expect(can(committee, 'strata.invoice.approve', { schemeId: 's1' }, true).allowed).toBe(true);
    expect(can(committee, 'strata.invoice.approve', { schemeId: 's2' }, true).allowed).toBe(false); // RBAC-N02 → service returns 404
    expect(scopeContains(grant('owner', 'lot', 'l1'), { schemeId: 's1', lotId: 'l1' })).toBe(true);
    expect(scopeContains(grant('owner', 'lot', 'l1'), { schemeId: 's1', lotId: 'l2' })).toBe(false);
    expect(scopeContains(grant('fm_client', 'client', 'c1'), { propertyId: 'p1', clientId: 'c2' })).toBe(false);
    expect(scopeContains(grant('contractor', 'supplier', 'x'), { supplierId: 'x' })).toBe(true);
    expect(scopeContains(grant('strata_manager', 'tenant'), {})).toBe(true);
  });

  it('reports the access kind services must enforce (own, acl)', () => {
    expect(can(who(grant('owner', 'lot', 'l1')), 'strata.ledger.read', { lotId: 'l1' })).toMatchObject({ allowed: true, access: 'own', note: 'lot' });
    expect(can(who(grant('owner', 'lot', 'l1')), 'document.read', { lotId: 'l1' })).toMatchObject({ allowed: true, access: 'acl' });
    expect(can(undefined, 'strata.scheme.read').allowed).toBe(false);
    expect(can(who(grant('not_a_role')), 'strata.scheme.read').allowed).toBe(false);
  });

  it('lists permissions for /me', () => {
    const perms = permissionsOf([grant('fm_coordinator')]);
    expect(perms).toContain('fm.request.triage');
    expect(perms).not.toContain('fm.sla.manage');
  });
});

describe('API clients (service principals)', () => {
  const svc = (clientScopes: string[], clientPropertyIds: string[] | null = null, roles: RoleGrant[] = []): Principal => ({ tenantId: 't1', actorId: 'c1', actorType: 'service', roles, clientScopes, clientPropertyIds });

  it('are allowed only what their client scopes map to, never by roles', () => {
    expect(can(svc(['fm.requests:write']), 'fm.request.create', undefined, true).allowed).toBe(true);
    expect(can(svc(['fm.requests:write']), 'fm.request.triage', undefined, true).allowed).toBe(false);
    expect(can(svc(['fm.requests:write']), 'fm.workorder.manage', undefined, true).allowed).toBe(false);
    expect(can(svc(['strata.read', 'unknown:scope']), 'fm.request.create').allowed).toBe(false); // unmapped scopes grant nothing
    expect(can(svc([], null, [grant('tenant_admin')]), 'fm.request.create').allowed).toBe(false); // a role row on a client is ignored
  });

  it('are limited to their property list when they have one', () => {
    const limited = svc(['fm.requests:write'], ['p1']);
    expect(can(limited, 'fm.request.create', { propertyId: 'p1' }, true).allowed).toBe(true);
    expect(can(limited, 'fm.request.create', { propertyId: 'p2' }, true).allowed).toBe(false);
    expect(can(limited, 'fm.request.create', { schemeId: 's1' }, true).allowed).toBe(false);
    expect(scopeOf(limited, 'fm.request.create')).toMatchObject({ all: false, propertyIds: ['p1'] });
    expect(scopeOf(svc(['fm.requests:write']), 'fm.request.create').all).toBe(true);
    expect(scopeOf(svc(['fm.requests:write']), 'fm.workorder.manage')).toMatchObject({ all: false, propertyIds: [] });
  });

  it('map every client scope to permissions that exist', () => {
    for (const perms of Object.values(CLIENT_SCOPE_PERMISSIONS)) for (const p of perms) expect(PERMISSIONS).toContain(p);
  });
});

describe('SF-14: R(scheme) for portal roles', () => {
  it('a tenant-wide owner, occupier or committee member reaches only its own schemes, never the whole tenant', () => {
    expect(scopeOf(who(grant('owner')), 'strata.scheme.read')).toMatchObject({ all: false, memberSchemes: { userId: 'u', via: ['owner'] } });
    expect(scopeOf(who(grant('occupier')), 'strata.scheme.read')).toMatchObject({ all: false, memberSchemes: { via: ['occupier'] } });
    expect(scopeOf(who(grant('owner'), grant('committee_member')), 'strata.scheme.read').memberSchemes?.via).toEqual(['owner', 'committee']);
    for (const p of ['strata.lot.read', 'strata.ledger.read', 'strata.report.run'] as const) {
      expect(scopeOf(who(grant('committee_member')), p), p).toMatchObject({ all: false, memberSchemes: { via: ['committee'] } });
    }
  });

  it('scheme-scoped portal assignments and staff keep their scope', () => {
    expect(scopeOf(who(grant('committee_member', 'scheme', 's1')), 'strata.scheme.read')).toMatchObject({ all: false, schemeIds: ['s1'] });
    expect(scopeOf(who(grant('committee_member', 'scheme', 's1')), 'strata.scheme.read').memberSchemes).toBeUndefined();
    expect(scopeOf(who(grant('strata_manager')), 'strata.scheme.read').all).toBe(true);
    expect(scopeOf(who(grant('owner'), grant('strata_manager')), 'strata.scheme.read').all).toBe(true);
    expect(scopeOf(who(grant('owner')), 'strata.ledger.read')).toMatchObject({ all: false, ownLotsOf: 'u' }); // own lot, unchanged
  });
});

describe('SEC-15: fm_client reaches only its scoped client or property', () => {
  it('a tenant-wide fm_client reaches nothing; client- and property-scoped ones keep their scope', () => {
    for (const p of ['fm.workorder.read', 'fm.asset.read', 'fm.analytics.read', 'fm.request.create', 'document.read'] as const) {
      expect(scopeOf(who(grant('fm_client')), p), p).toMatchObject({ all: false, clientIds: [], propertyIds: [] });
    }
    expect(scopeOf(who(grant('fm_client', 'client', 'c1')), 'fm.workorder.read')).toMatchObject({ all: false, clientIds: ['c1'] });
    expect(scopeOf(who(grant('fm_client', 'property', 'p1')), 'fm.asset.read')).toMatchObject({ all: false, propertyIds: ['p1'] });
    expect(scopeOf(who(grant('fm_client'), grant('fm_manager')), 'fm.workorder.read').all).toBe(true); // staff role unchanged
  });
});

describe('API-PERM-01: route coverage', () => {
  it('every route in the application declares @Permission or @Public', async () => {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    try {
      const routes = listRoutes(app);
      expect(routes.length).toBeGreaterThan(0);
      expect(unguardedRoutes(app)).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it('detects a route that has neither', async () => {
    @Controller('leaky')
    class LeakyController {
      @Get()
      read() {
        return 'x';
      }
      @Post()
      write() {
        return 'y';
      }
    }
    @Module({ controllers: [LeakyController], imports: [AppModule] })
    class LeakyModule {}
    const app = await NestFactory.createApplicationContext(LeakyModule, { logger: false });
    try {
      expect(unguardedRoutes(app).map((r) => `${r.method} ${r.path}`)).toEqual(['GET /leaky', 'POST /leaky']);
    } finally {
      await app.close();
    }
  });
});
