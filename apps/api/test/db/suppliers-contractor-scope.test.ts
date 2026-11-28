/**
 * BRD SF-08: a contractor holds supplier.manage at "own" level, which RBAC.md defines as O(profile): its own
 * supplier's profile only. Supplier bank details are a staff screen (SCR-113) under step-up MFA and dual control
 * (SECURITY_ARCHITECTURE.md, API_CATALOG.md).
 *  - POST /suppliers: staff only (contractor 403);
 *  - GET /suppliers: a contractor lists only its own supplier;
 *  - PATCH /suppliers/{id}: a contractor edits its own profile, but not the supplier's status (403);
 *  - PUT /suppliers/{id}/bank-details: staff only (contractor 403), so a contractor cannot redirect its own payments.
 * Tenant isolation A → B and B → A. The contractor cases failed on the earlier code.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let mine: string;
let other: string;
let contractor: string;
const bank = { bsb: '062-000', accountNo: '99887766', accountName: 'Changed Payee' };

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const create = async (name: string, tenant = 0) => {
    const r = await h.call('POST', '/suppliers', { role: 'fm_manager', tenant, body: { name } });
    expect(r.statusCode, r.body).toBe(201);
    return r.json().id as string;
  };
  mine = await create('Contractor Own Pty');
  other = await create('Someone Else Pty');
  contractor = (await h.identity([{ role: 'contractor', scopeType: 'supplier', scopeId: mine }])).token;
});
afterAll(async () => h?.close());

const as = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, body?: unknown) => h.call(method, url, { token: contractor, body });

describe('SF-08 contractor supplier access', () => {
  it('a contractor cannot create a supplier', async () => {
    const before = Number((await asTenant(h.db, h.tenants[0]!, 'SELECT count(*)::int AS n FROM common.suppliers', [])).rows[0].n);
    expect((await as('POST', '/suppliers', { name: 'Shadow Supplier' })).statusCode).toBe(403);
    expect(Number((await asTenant(h.db, h.tenants[0]!, 'SELECT count(*)::int AS n FROM common.suppliers', [])).rows[0].n)).toBe(before);
  });

  it('a contractor lists only its own supplier; staff list all', async () => {
    const r = await as('GET', '/suppliers?limit=100');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().data.map((s: { id: string }) => s.id)).toEqual([mine]);
    const staff = (await h.call('GET', '/suppliers?limit=100', { role: 'fm_manager' })).json().data.map((s: { id: string }) => s.id);
    expect(staff).toEqual(expect.arrayContaining([mine, other]));
    expect((await as('GET', `/suppliers/${other}`)).statusCode).toBe(404);
  });

  it('a contractor edits its own profile but not its status, and nothing of another supplier', async () => {
    const ok = await as('PATCH', `/suppliers/${mine}`, { phone: '0400 000 111' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().phone).toBe('0400 000 111');
    expect((await as('PATCH', `/suppliers/${mine}`, { status: 'inactive' })).statusCode).toBe(403);
    expect((await as('PATCH', `/suppliers/${other}`, { phone: '1' })).statusCode).toBe(404);
    expect((await h.call('GET', `/suppliers/${mine}`, { role: 'fm_manager' })).json().status).toBe('active');
  });

  it("a contractor cannot change its own supplier's bank details; staff can", async () => {
    const r = await as('PUT', `/suppliers/${mine}/bank-details`, bank);
    expect(r.statusCode, r.body).toBe(403);
    const row = (await asTenant(h.db, h.tenants[0]!, 'SELECT bank_account_last4 FROM common.suppliers WHERE id = $1', [mine])).rows[0];
    expect(row.bank_account_last4).toBeNull();
    const staff = await h.call('PUT', `/suppliers/${mine}/bank-details`, { role: 'fm_manager', body: bank });
    expect(staff.statusCode, staff.body).toBe(200);
  });

  it('tenants never reach each other', async () => {
    const otherTenant = (await h.call('POST', '/suppliers', { role: 'fm_manager', tenant: 1, body: { name: 'Tenant B supplier' } })).json().id;
    expect((await h.call('GET', `/suppliers/${otherTenant}`, { role: 'fm_manager' })).statusCode).toBe(404); // A → B
    expect((await h.call('GET', `/suppliers/${mine}`, { role: 'fm_manager', tenant: 1 })).statusCode).toBe(404); // B → A
    expect((await h.call('GET', '/suppliers?limit=100', { role: 'fm_manager', tenant: 1 })).json().data.map((s: { id: string }) => s.id)).not.toContain(mine);
  });
});
