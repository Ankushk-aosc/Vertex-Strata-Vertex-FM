/**
 * BACKEND_AUDIT S1: who may grant which role. Platform roles are never grantable from inside a tenant; tenant-wide
 * user managers (tenant_admin) may grant any tenant role; everyone else may grant none.
 */
import { describe, expect, it } from 'vitest';
import type { Principal } from '../../core/request-context';
import { PLATFORM_ROLES, canGrant } from './rbac';

const user = (roles: Array<{ role: string; scopeType?: string; scopeId?: string | null }>): Principal =>
  ({
    tenantId: 't1',
    actorId: 'u1',
    actorType: 'user',
    roles: roles.map((r) => ({ role: r.role, scopeType: r.scopeType ?? 'tenant', scopeId: r.scopeId ?? null })),
  }) as unknown as Principal;

describe('canGrant (BACKEND_AUDIT S1)', () => {
  it('never lets anyone grant a platform role from inside a tenant, even a platform admin', () => {
    expect(PLATFORM_ROLES.has('platform_admin')).toBe(true);
    expect(canGrant(user([{ role: 'tenant_admin' }]), 'platform_admin')).toBe(false);
    expect(canGrant(user([{ role: 'platform_admin' }, { role: 'tenant_admin' }]), 'platform_admin')).toBe(false);
  });

  it('lets a tenant-wide tenant admin grant tenant roles, including tenant_admin', () => {
    const admin = user([{ role: 'tenant_admin' }]);
    for (const role of ['tenant_admin', 'strata_manager', 'fm_manager', 'owner', 'fm_client', 'auditor']) expect(canGrant(admin, role)).toBe(true);
  });

  it('refuses roles that do not exist', () => {
    expect(canGrant(user([{ role: 'tenant_admin' }]), 'superuser')).toBe(false);
  });

  it('refuses users without tenant-wide user management, and service principals', () => {
    expect(canGrant(user([{ role: 'strata_manager' }]), 'owner')).toBe(false);
    expect(canGrant(user([{ role: 'fm_manager' }]), 'technician')).toBe(false);
    expect(canGrant(user([{ role: 'auditor' }]), 'owner')).toBe(false);
    expect(canGrant(user([{ role: 'tenant_admin', scopeType: 'scheme', scopeId: 's1' }]), 'owner')).toBe(false);
    expect(canGrant({ ...user([{ role: 'tenant_admin' }]), actorType: 'service' } as Principal, 'owner')).toBe(false);
    expect(canGrant(undefined, 'owner')).toBe(false);
  });
});
