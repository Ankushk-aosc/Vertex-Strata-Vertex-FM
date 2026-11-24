/**
 * VX-042 acceptance: FT-FM-13 (expired insurance → 422 SUPPLIER_NON_COMPLIANT), FT-FM-14 (WWC at child_safe only),
 * SEC-21 (bank account ciphertext in DB, last4 in API), SM-20 verify/reject, contractor reaches only its supplier.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { SuppliersService } from '../../src/common/suppliers/suppliers.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let childSafe: string;
let agedCare: string;
const PL_MIN = 2_000_000_000;
const sup = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, body?: unknown, role = 'fm_manager') => h.call(method, url, { role, body });
const inTenant = <T>(fn: (s: SuppliersService) => Promise<T>) => h.app.get(TenantTransaction).run(() => fn(h.app.get(SuppliersService)), { tenantId: h.tenants[0]! });

async function supplierWith(name: string, records: Array<{ typeCode: string; expiryDate?: string; coverCents?: number; verify?: boolean }>, trades = ['electrical']) {
  const s = (await sup('POST', '/suppliers', { name, trades })).json();
  for (const r of records) {
    const rec = await sup('POST', `/suppliers/${s.id}/compliance-records`, { typeCode: r.typeCode, expiryDate: r.expiryDate, coverCents: r.coverCents, number: 'X1' });
    expect(rec.statusCode).toBe(201);
    if (r.verify !== false) expect((await sup('POST', `/compliance-records/${rec.json().id}/verify`)).statusCode).toBe(200);
  }
  return (await sup('GET', `/suppliers/${s.id}`)).json() as { id: string; complianceStatus: string };
}

const fullSet = (plExpiry = '2027-12-31') => [
  { typeCode: 'PUBLIC_LIABILITY', expiryDate: plExpiry, coverCents: PL_MIN },
  { typeCode: 'WORKERS_COMP', expiryDate: '2027-12-31' },
  { typeCode: 'TRADE_LICENCE', expiryDate: '2028-06-30' },
  { typeCode: 'SWMS' },
];

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  childSafe = (await sup('POST', '/fm/properties', { name: 'Acme Kids', flags: ['child_safe'] })).json().id;
  agedCare = (await sup('POST', '/fm/properties', { name: 'Acme Care', flags: ['aged_care'] })).json().id;
});
afterAll(async () => h?.close());

describe('compliance status (BR-SUP-01, SM-20/21)', () => {
  it('a supplier becomes compliant only once every required record is verified; pending does not count', async () => {
    const s = (await sup('POST', '/suppliers', { name: 'Bright Electrical', trades: ['electrical'] })).json();
    expect(s.complianceStatus).toBe('non_compliant');
    const ids: string[] = [];
    for (const r of fullSet()) ids.push((await sup('POST', `/suppliers/${s.id}/compliance-records`, r)).json().id);
    expect((await sup('GET', `/suppliers/${s.id}`)).json().complianceStatus).toBe('non_compliant'); // all pending_review
    for (const id of ids) await sup('POST', `/compliance-records/${id}/verify`);
    expect((await sup('GET', `/suppliers/${s.id}`)).json().complianceStatus).toBe('compliant');
    expect((await sup('POST', `/compliance-records/${ids[0]}/verify`)).statusCode).toBe(409); // already verified
  });

  it('validates records: future expiry, minimum cover, known type (WF-20)', async () => {
    const s = (await sup('POST', '/suppliers', { name: 'Validation Co' })).json();
    expect((await sup('POST', `/suppliers/${s.id}/compliance-records`, { typeCode: 'PUBLIC_LIABILITY', expiryDate: '2020-01-01', coverCents: PL_MIN })).statusCode).toBe(422);
    expect((await sup('POST', `/suppliers/${s.id}/compliance-records`, { typeCode: 'PUBLIC_LIABILITY', expiryDate: '2027-01-01', coverCents: 1 })).statusCode).toBe(422);
    expect((await sup('POST', `/suppliers/${s.id}/compliance-records`, { typeCode: 'NOPE', expiryDate: '2027-01-01' })).statusCode).toBe(422);
  });

  it('expiring at ≤ 30 days', async () => {
    const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const s = await supplierWith('AquaFlow Plumbing', fullSet(soon), ['plumbing']);
    expect(s.complianceStatus).toBe('expiring');
  });
});

describe('assignment gate (BR-FM-07)', () => {
  it('FT-FM-13: a supplier with expired insurance cannot be assigned → 422 SUPPLIER_NON_COMPLIANT', async () => {
    const s = await supplierWith('Roofline', fullSet());
    // The insurance expires: the daily job marks it expired and recomputes (SM-20, BR-SUP-01).
    await asTenant(h.db, h.tenants[0]!, "UPDATE common.compliance_records r SET expiry_date = '2026-01-01' FROM common.compliance_types t WHERE t.id = r.type_id AND t.code = 'PUBLIC_LIABILITY' AND r.supplier_id = $1", [s.id]);
    const job = await inTenant((svc) => svc.expireAndRecompute());
    expect(job.expired).toBeGreaterThanOrEqual(1);
    expect((await sup('GET', `/suppliers/${s.id}`)).json().complianceStatus).toBe('non_compliant');
    const err = await inTenant((svc) => svc.assertAssignable(s.id, agedCare, '2026-12-01')).catch((e) => e);
    expect(err).toMatchObject({ status: 422, code: 'SUPPLIER_NON_COMPLIANT', extensions: { missing: ['PUBLIC_LIABILITY'] } });
  });

  it('FT-FM-14: at a child_safe property a contractor without verified WWC is blocked; the same contractor is allowed elsewhere', async () => {
    const s = await supplierWith('CleanCo', fullSet());
    const blocked = await inTenant((svc) => svc.assertAssignable(s.id, childSafe, '2026-12-01')).catch((e) => e);
    expect(blocked).toMatchObject({ status: 422, code: 'SUPPLIER_NON_COMPLIANT', extensions: { missing: ['WORKING_WITH_CHILDREN'] } });
    await expect(inTenant((svc) => svc.assertAssignable(s.id, agedCare, '2026-12-01'))).resolves.toMatchObject({ status: 'compliant' });

    // an unverified WWC still blocks; once verified, the child-safe site is allowed
    const wwc = (await sup('POST', `/suppliers/${s.id}/compliance-records`, { typeCode: 'WORKING_WITH_CHILDREN', expiryDate: '2029-01-01' })).json();
    expect((await sup('GET', `/suppliers/${s.id}/assignability?propertyId=${childSafe}&date=2026-12-01`)).json().status).toBe('non_compliant');
    await sup('POST', `/compliance-records/${wwc.id}/verify`);
    expect((await sup('GET', `/suppliers/${s.id}/assignability?propertyId=${childSafe}&date=2026-12-01`)).json().status).toBe('compliant');
    // evaluated on the scheduled date: a future date past the licence expiry is non-compliant
    expect((await sup('GET', `/suppliers/${s.id}/assignability?propertyId=${agedCare}&date=2028-01-15`)).json()).toMatchObject({ status: 'non_compliant', missing: expect.arrayContaining(['PUBLIC_LIABILITY']) });
  });
});

describe('bank details (SEC-21) and access', () => {
  it('stores the account number as ciphertext and exposes only last4', async () => {
    const s = (await sup('POST', '/suppliers', { name: 'Bank Test Pty Ltd', taxId: '51824753556' })).json();
    const res = await sup('PUT', `/suppliers/${s.id}/bank-details`, { bsb: '062-000', accountNo: '98765432', accountName: 'Bank Test Pty Ltd' });
    expect(res.statusCode).toBe(200);
    expect(res.json().bankAccount).toMatchObject({ last4: '5432' });
    expect(JSON.stringify(res.json())).not.toContain('98765432');
    const row = (await asTenant(h.db, h.tenants[0]!, 'SELECT bank_account_enc, bank_account_last4 FROM common.suppliers WHERE id = $1', [s.id])).rows[0];
    expect(row.bank_account_last4).toBe('5432');
    expect(Buffer.from(row.bank_account_enc).includes(Buffer.from('98765432'))).toBe(false);
    const audit = (await asTenant(h.db, h.tenants[0]!, "SELECT before::text || after::text AS j FROM platform.audit_events WHERE entity_id = $1 AND action = 'supplier.bank_details_changed'", [s.id])).rows[0];
    expect(audit.j).not.toContain('98765432');
    expect((await sup('POST', '/suppliers', { name: 'Dup', taxId: '51824753556' })).statusCode).toBe(409);
  });

  it('a contractor sees and uploads for its own supplier only; it cannot verify; other tenants get 404', async () => {
    const mine = (await sup('POST', '/suppliers', { name: 'Mine Electrical', trades: ['electrical'] })).json();
    const other = (await sup('POST', '/suppliers', { name: 'Other Electrical' })).json();
    const contractor = await h.identity([{ role: 'contractor', scopeType: 'supplier', scopeId: mine.id }]);
    const up = await h.call('POST', `/suppliers/${mine.id}/compliance-records`, { token: contractor.token, body: { typeCode: 'WORKERS_COMP', expiryDate: '2028-01-01' } });
    expect(up.statusCode).toBe(201);
    expect((await h.call('POST', `/suppliers/${other.id}/compliance-records`, { token: contractor.token, body: { typeCode: 'WORKERS_COMP', expiryDate: '2028-01-01' } })).statusCode).toBe(404);
    expect((await h.call('POST', `/compliance-records/${up.json().id}/verify`, { token: contractor.token })).statusCode).toBe(403);
    expect((await h.call('GET', `/suppliers/${mine.id}`, { role: 'fm_manager', tenant: 1 })).statusCode).toBe(404);
  });
});
