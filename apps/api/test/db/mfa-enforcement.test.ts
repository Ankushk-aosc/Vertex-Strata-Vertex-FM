/**
 * P0-05 / BRD SF-10 (BACKEND_AUDIT S6): staff MFA is enforced by the API, not only by the login page.
 * Documented default (docs/04-shared-platform/IDENTITY_AND_AUTH.md: "TOTP MFA | staff required; portal optional";
 * "Step-up MFA for: bank details change, payment batch submit, period close, SSO config"), default used, not signed off.
 *  - A user holding any staff role needs MFA evidence in the token (amr otp/mfa/..., or an MFA acr) on every route
 *    except GET /me and POST /me/logout: otherwise 403 MFA_REQUIRED. Any age is enough for the baseline.
 *  - Portal-only users (owner, occupier, committee_member, fm_client, contractor) are not asked for MFA ("optional").
 *  - SSO tokens pass: MFA is the corporate identity provider's job (INFERRED, needs sign-off). For step-up, an SSO user
 *    signs in again at the identity provider (fresh auth_time) (INFERRED).
 *  - Step-up routes need MFA no older than 15 minutes (auth_time): otherwise 403 STEP_UP_MFA_REQUIRED, checked before
 *    the record is looked up. Supplier bank details, payment batch submit and approve, period close (and SSO config,
 *    GAP-01).
 * The staff-without-MFA and stale-step-up cases failed on the earlier code, which only checked MFA for SSO config.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { createIdentity } from '../support/test-issuer';

let h: Harness;
const now = () => Math.floor(Date.now() / 1000);
const subjects = new Map<string, string>();

/** A token for a fresh user holding `roles` in tenant 0, with exactly the given extra claims (no default MFA). */
async function tokenFor(roles: string[], claims: Record<string, unknown> = {}): Promise<string> {
  const key = roles.join('+');
  if (!subjects.has(key)) subjects.set(key, (await createIdentity(h.db, h.tenants[0]!, roles)).subject);
  return h.sign({ sub: subjects.get(key), tid: h.tenants[0], amr: undefined, auth_time: undefined, ...claims });
}
const otp = (ageSeconds = 0) => ({ amr: ['pwd', 'otp'], auth_time: now() - ageSeconds });
const get = (token: string, url: string) => h.call('GET', url, { token });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
});
afterAll(async () => h?.close());

describe('P0-05 staff MFA baseline', () => {
  it('a staff user without MFA evidence gets 403 MFA_REQUIRED', async () => {
    for (const claims of [{}, { amr: ['pwd'] }, { acr: '1' }]) {
      const r = await get(await tokenFor(['strata_manager'], claims), '/strata/schemes');
      expect(r.statusCode, r.body).toBe(403);
      expect(r.json().code).toBe('MFA_REQUIRED');
    }
  });

  it('every staff role is covered, including a portal role combined with a staff role', async () => {
    for (const roles of [['tenant_admin'], ['strata_accountant'], ['fm_manager'], ['fm_coordinator'], ['technician'], ['auditor'], ['platform_admin'], ['owner', 'strata_manager']]) {
      const r = await get(await tokenFor(roles), '/notifications/unread-count');
      expect(r.statusCode, `${roles.join('+')}: ${r.body}`).toBe(403);
      expect(r.json().code).toBe('MFA_REQUIRED');
    }
  });

  it('MFA evidence of any age satisfies the baseline (amr or acr)', async () => {
    expect((await get(await tokenFor(['strata_manager'], otp(4 * 3600)), '/strata/schemes')).statusCode).toBe(200);
    expect((await get(await tokenFor(['strata_manager'], { acr: 'aal2', auth_time: now() }), '/strata/schemes')).statusCode).toBe(200);
  });

  it('GET /me stays reachable without MFA so the app can send the user to set up an authenticator', async () => {
    const r = await get(await tokenFor(['strata_manager']), '/me');
    expect(r.statusCode, r.body).toBe(200);
  });

  it('portal-only users are not asked for MFA', async () => {
    for (const roles of [['owner'], ['fm_client'], ['contractor']]) {
      const r = await get(await tokenFor(roles), '/notifications/unread-count');
      expect(r.statusCode, `${roles.join('+')}: ${r.body}`).toBe(200);
    }
  });

  it('an SSO token passes without local MFA claims', async () => {
    const r = await get(await tokenFor(['strata_manager'], { identity_provider: 'corp-idp' }), '/strata/schemes');
    expect(r.statusCode, r.body).toBe(200);
  });
});

describe('P0-05 step-up MFA (15 minutes)', () => {
  let supplierId: string;
  beforeAll(async () => {
    const s = await h.call('POST', '/suppliers', { token: await tokenFor(['tenant_admin'], otp()), body: { name: 'Step-up Plumbing' } });
    expect(s.statusCode, s.body).toBe(201);
    supplierId = s.json().id;
  });
  const bank = { bsb: '062-000', accountNo: '12345678', accountName: 'Step-up Plumbing' };

  it('supplier bank details: stale MFA is refused before anything changes, fresh MFA succeeds', async () => {
    const stale = await h.call('PUT', `/suppliers/${supplierId}/bank-details`, { token: await tokenFor(['tenant_admin'], otp(20 * 60)), body: bank });
    expect(stale.statusCode, stale.body).toBe(403);
    expect(stale.json().code).toBe('STEP_UP_MFA_REQUIRED');
    const before = await h.call('GET', `/suppliers/${supplierId}`, { token: await tokenFor(['tenant_admin'], otp()) });
    expect(JSON.stringify(before.json())).not.toContain('5678');
    const fresh = await h.call('PUT', `/suppliers/${supplierId}/bank-details`, { token: await tokenFor(['tenant_admin'], otp(60)), body: bank });
    expect(fresh.statusCode, fresh.body).toBeLessThan(300);
  });

  it('payment batch submit and approve, and period close, need fresh MFA (checked before the record is looked up)', async () => {
    const submit = await h.call('POST', '/strata/payment-batches', { token: await tokenFor(['strata_accountant', 'strata_manager'], otp(20 * 60)), body: {}, headers: { 'idempotency-key': randomUUID() } });
    expect(submit.json().code, submit.body).toBe('STEP_UP_MFA_REQUIRED');
    const urls = [`/strata/payment-batches/${randomUUID()}/approve`, `/strata/schemes/${randomUUID()}/periods/2026-01/close`];
    for (const url of urls) {
      const stale = await h.call('POST', url, { token: await tokenFor(['strata_accountant', 'strata_manager'], otp(20 * 60)), headers: { 'idempotency-key': randomUUID() } });
      expect(stale.statusCode, `${url}: ${stale.body}`).toBe(403);
      expect(stale.json().code).toBe('STEP_UP_MFA_REQUIRED');
      const noTime = await h.call('POST', url, { token: await tokenFor(['strata_accountant', 'strata_manager'], { amr: ['pwd', 'otp'] }), headers: { 'idempotency-key': randomUUID() } });
      expect(noTime.json().code, `${url}: a token without auth_time is not fresh`).toBe('STEP_UP_MFA_REQUIRED');
      const fresh = await h.call('POST', url, { token: await tokenFor(['strata_accountant', 'strata_manager'], otp(30)), headers: { 'idempotency-key': randomUUID() } });
      expect(fresh.statusCode, `${url}: ${fresh.body}`).toBe(404);
    }
  });

  it('an SSO user steps up by signing in again at the identity provider within 15 minutes (INFERRED)', async () => {
    for (const claims of [{ identity_provider: 'corp-idp' }, { identity_provider: 'corp-idp', auth_time: now() - 20 * 60 }]) {
      const r = await h.call('PUT', `/suppliers/${supplierId}/bank-details`, { token: await tokenFor(['tenant_admin'], claims), body: bank });
      expect(r.statusCode, r.body).toBe(403);
      expect(r.json().code).toBe('STEP_UP_MFA_REQUIRED');
    }
    const fresh = await h.call('PUT', `/suppliers/${supplierId}/bank-details`, { token: await tokenFor(['tenant_admin'], { identity_provider: 'corp-idp', auth_time: now() - 60 }), body: bank });
    expect(fresh.statusCode, fresh.body).toBeLessThan(300);
  });
});
