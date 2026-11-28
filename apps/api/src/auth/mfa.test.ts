import { describe, expect, it } from 'vitest';
import type { Principal } from '../core/request-context';
import { hasMfa, hasStepUpMfa, isFreshAuth } from './jwt-verifier';
import { MFA_STAFF_ROLES, mfaDecision } from './mfa';

const user = (roles: string[], extra: Partial<Principal> = {}): Principal => ({
  tenantId: 't',
  actorId: 'u',
  actorType: 'user',
  roles: roles.map((role) => ({ role, scopeType: 'tenant', scopeId: null, approvalLimitCents: null })),
  ...extra,
});
const plain = { exempt: false, stepUp: false };
const stepUp = { exempt: false, stepUp: true };
const code = (p: Principal, route = plain, enforcement: 'required' | 'off' = 'required') => mfaDecision(p, route, enforcement)?.code;

describe('P0-05 MFA decision table (default used, not signed off)', () => {
  it('staff roles need MFA evidence on ordinary routes', () => {
    for (const role of MFA_STAFF_ROLES) {
      expect(code(user([role])), role).toBe('MFA_REQUIRED');
      expect(code(user([role], { mfa: true })), role).toBeUndefined();
    }
  });

  it('portal roles (contractor INFERRED as portal) do not need MFA; a portal role plus a staff role does', () => {
    for (const role of ['owner', 'occupier', 'committee_member', 'fm_client', 'contractor']) expect(code(user([role])), role).toBeUndefined();
    expect(code(user(['owner', 'fm_coordinator']))).toBe('MFA_REQUIRED');
  });

  it('exempt routes, SSO tokens and MFA_ENFORCEMENT=off skip the baseline', () => {
    expect(code(user(['tenant_admin']), { exempt: true, stepUp: false })).toBeUndefined();
    expect(code(user(['tenant_admin'], { isSso: true }))).toBeUndefined();
    expect(code(user(['tenant_admin']), plain, 'off')).toBeUndefined();
  });

  it('step-up routes need fresh MFA from everyone, even with enforcement off or on an SSO token', () => {
    expect(code(user(['tenant_admin'], { mfa: true }), stepUp)).toBe('STEP_UP_MFA_REQUIRED');
    expect(code(user(['tenant_admin'], { mfa: true }), stepUp, 'off')).toBe('STEP_UP_MFA_REQUIRED');
    expect(code(user(['tenant_admin'], { isSso: true }), stepUp)).toBe('STEP_UP_MFA_REQUIRED');
    expect(code(user(['owner']), stepUp)).toBe('STEP_UP_MFA_REQUIRED');
    expect(code(user(['tenant_admin'], { mfa: true, mfaVerified: true }), stepUp)).toBeUndefined();
  });

  it('service principals (API clients) are out of scope', () => {
    expect(code({ tenantId: 't', actorId: 'c', actorType: 'service' }, stepUp)).toBeUndefined();
  });
});

describe('P0-05 token evidence', () => {
  const now = 1_700_000_000;
  it('baseline MFA accepts amr or acr of any age; step-up needs auth_time within 15 minutes', () => {
    expect(hasMfa({ sub: 's', amr: ['pwd'] })).toBe(false);
    expect(hasMfa({ sub: 's', acr: '1' })).toBe(false);
    expect(hasMfa({ sub: 's', amr: ['pwd', 'otp'], auth_time: now - 86_400 })).toBe(true);
    expect(hasMfa({ sub: 's', acr: 'aal2' })).toBe(true);
    expect(hasStepUpMfa({ sub: 's', amr: ['otp'] }, now)).toBe(false); // no auth_time: never fresh
    expect(hasStepUpMfa({ sub: 's', amr: ['otp'], auth_time: now - 900 }, now)).toBe(true);
    expect(hasStepUpMfa({ sub: 's', amr: ['otp'], auth_time: now - 901 }, now)).toBe(false);
    expect(isFreshAuth({ sub: 's', auth_time: now - 60 }, now)).toBe(true);
    expect(isFreshAuth({ sub: 's' }, now)).toBe(false);
  });
});
