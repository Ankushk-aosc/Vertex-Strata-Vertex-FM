import { describe, expect, it } from 'vitest';
import type { Principal } from '../../core/request-context';
import { allowedScopeKeys, licensedEntityTypes } from './search.service';

const basePrincipal: Principal = {
  actorType: 'user',
  actorId: 'u1',
  subject: 'sub-1',
  tenantId: 't1',
  products: ['strata', 'fm'],
  roles: [],
};

describe('search scope & product filtering (VX-011)', () => {
  it('grants tenant-wide search when any role has scopeType tenant', () => {
    const res = allowedScopeKeys({ ...basePrincipal, roles: [{ role: 'strata_manager', scopeType: 'tenant', scopeId: null, approvalLimitCents: null }] });
    expect(res.isTenantWide).toBe(true);
    expect(res.keys).toContain('tenant');
  });

  it('restricts scoped roles to their explicit scope keys', () => {
    const res = allowedScopeKeys({
      ...basePrincipal,
      roles: [
        { role: 'owner', scopeType: 'lot', scopeId: 'lot-1', approvalLimitCents: null },
        { role: 'committee_member', scopeType: 'scheme', scopeId: 'sch-1', approvalLimitCents: null },
      ],
    });
    expect(res.isTenantWide).toBe(false);
    expect(res.keys).toEqual(['lot:lot-1', 'scheme:sch-1']);
  });

  it('filters entity types by licensed products', () => {
    expect(licensedEntityTypes(['strata'])).toEqual(['scheme', 'lot', 'contact', 'document']);
    expect(licensedEntityTypes(['fm'])).toEqual(['contact', 'property', 'asset', 'work_order', 'document']);
    expect(licensedEntityTypes(['strata'], ['scheme', 'work_order'])).toEqual(['scheme']);
  });
});
