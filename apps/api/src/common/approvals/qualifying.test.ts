import { describe, expect, it } from 'vitest';
import type { Principal, RoleGrant } from '../../core/request-context';
import { type ApproverScope, qualifying } from './approvals.service';

const grant = (role: string, scopeType = 'tenant', scopeId: string | null = null): RoleGrant => ({ role, scopeType, scopeId, approvalLimitCents: null });
const who = (...roles: RoleGrant[]): Principal => ({ tenantId: 't', actorId: 'u', actorType: 'user', roles });
const committeeOf = (scopeId: string): ApproverScope => ({ roles: ['committee_member'], scopeType: 'scheme', scopeId });

describe('approver qualification (SF-14 follow-up)', () => {
  it("a tenant-wide committee member qualifies only for its committees' schemes", () => {
    expect(qualifying(who(grant('committee_member')), committeeOf('s1'), new Set(['s1']))).toHaveLength(1);
    expect(qualifying(who(grant('committee_member')), committeeOf('s2'), new Set(['s1']))).toHaveLength(0);
    expect(qualifying(who(grant('committee_member')), committeeOf('s1'))).toHaveLength(0); // on no committee
    expect(qualifying(who(grant('committee_member')), { roles: ['committee_member'], scopeType: 'tenant' }, new Set(['s1']))).toHaveLength(0);
  });

  it('a tenant-wide fm_client approves no client variation; a client-scoped one approves its own (SEC-15)', () => {
    const variation = (scopeId: string): ApproverScope => ({ roles: ['fm_client'], scopeType: 'client', scopeId });
    expect(qualifying(who(grant('fm_client')), variation('c1'))).toHaveLength(0);
    expect(qualifying(who(grant('fm_client', 'client', 'c1')), variation('c1'))).toHaveLength(1);
    expect(qualifying(who(grant('fm_client', 'client', 'c1')), variation('c2'))).toHaveLength(0);
  });

  it('scheme-scoped committee members and tenant-wide staff are unchanged', () => {
    expect(qualifying(who(grant('committee_member', 'scheme', 's2')), committeeOf('s2'))).toHaveLength(1);
    expect(qualifying(who(grant('committee_member', 'scheme', 's2')), committeeOf('s1'))).toHaveLength(0);
    expect(qualifying(who(grant('strata_manager')), { roles: ['strata_manager'], scopeType: 'scheme', scopeId: 's9' })).toHaveLength(1);
    expect(qualifying(who(grant('fm_manager')), { roles: ['fm_manager'], scopeType: 'tenant' })).toHaveLength(1);
  });
});
