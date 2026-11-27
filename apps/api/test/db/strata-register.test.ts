/**
 * VX-021 acceptance: scheme provisioning, duplicate 409s, ownership transfer and the roll (FT-ST-01, FT-ST-02).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
});
afterAll(async () => h?.close());

const scheme = (over: Record<string, unknown> = {}) => ({
  name: 'Harbour View',
  registrationNo: 'CTS 50123',
  jurisdiction: 'AU-QLD',
  address: { line1: '1 Harbour St', suburb: 'Brisbane', state: 'QLD', postcode: '4000', country: 'AU' },
  levyFrequency: 'quarterly',
  firstDueDate: '2026-07-01',
  ...over,
});

const person = (first: string, last: string) => ({ kind: 'person', firstName: first, lastName: last, email: `${first.toLowerCase()}@owners.example`, roles: ['owner'] });

describe('scheme provisioning (BR-ST-01, TRUST_ACCOUNTING.md, EV-032)', () => {
  let schemeId: string;

  it('creates a scheme with exactly one admin and one capital works fund, the chart of accounts, a trust account and a portal site', async () => {
    const res = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme({ trustAccount: { bank: 'Test Bank', bsb: '064-000', accountNo: '12345678' } }) });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    schemeId = body.id;
    expect(body).toMatchObject({ name: 'Harbour View', registrationNo: 'CTS 50123', levyFrequency: 'quarterly', fyStartMonth: 7, lotCount: 0 });
    expect(body.portalUrl).toMatch(new RegExp(`/portal/${schemeId}$`));

    const funds = (await h.call('GET', `/strata/schemes/${schemeId}/funds`, { role: 'strata_manager' })).json().data;
    expect(funds.map((f: { type: string }) => f.type).sort()).toEqual(['admin', 'capital_works']);

    const t = h.tenants[0]!;
    const coa = (await asTenant(h.db, t, 'SELECT code, fund_id FROM strata.gl_accounts WHERE scheme_id = $1 ORDER BY code', [schemeId])).rows;
    expect(coa.map((a) => a.code)).toEqual(['1000', '1010', '1200', '1210', '2000', '2100', '2200', '2900', '3000', '3100', '4000', '4100', '4200', '5100', '5200', '5300', '5400', '5500', '5600', '5900']);
    expect(coa.filter((a) => a.fund_id).map((a) => a.code)).toEqual(['3000', '3100']);

    const bank = (await asTenant(h.db, t, 'SELECT account_last4, account_no_enc, g.code FROM strata.bank_accounts b JOIN strata.gl_accounts g ON g.id = b.gl_account_id WHERE b.scheme_id = $1', [schemeId])).rows;
    expect(bank).toHaveLength(1);
    expect(bank[0]).toMatchObject({ account_last4: '5678', code: '1000' });
    expect(Buffer.from(bank[0].account_no_enc).includes(Buffer.from('12345678'))).toBe(false); // ciphertext only

    expect((await asTenant(h.db, t, 'SELECT count(*)::int AS n FROM strata.portal_sites WHERE scheme_id = $1', [schemeId])).rows[0].n).toBe(1);

    const events = (await asTenant(h.db, t, "SELECT type FROM platform.outbox_events WHERE payload->>'schemeId' = $1", [schemeId])).rows.map((r) => r.type);
    expect(events).toContain('strata.scheme.created');
  });

  it('a duplicate registration number in the same jurisdiction → 409; the same number elsewhere or in another tenant is fine', async () => {
    const dup = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme({ name: 'Copy' }) });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ code: 'DUPLICATE_REGISTRATION_NO' });
    expect((await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme({ jurisdiction: 'AU-NSW' }) })).statusCode).toBe(201);
    expect((await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant: 1, body: scheme() })).statusCode).toBe(201);
  });

  it('a duplicate lot number in the scheme → 409; lots get a Luhn CRN', async () => {
    const lot = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '1', entitlement: 10 } });
    expect(lot.statusCode).toBe(201);
    expect(lot.json().crn).toMatch(/^501230001\d$/);
    const dup = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '1', entitlement: 12 } });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ code: 'DUPLICATE_LOT_NUMBER' });
    const bad = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: 'G1', entitlement: 12 } });
    expect(bad.statusCode).toBe(422);
  });

  it('validates input (422) and enforces permissions (owner cannot create schemes)', async () => {
    expect((await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: { name: 'x' } })).statusCode).toBe(422);
    expect((await h.call('POST', '/strata/schemes', { role: 'owner', body: scheme({ registrationNo: 'CTS 1' }) })).statusCode).toBe(403);
  });

  it('ownership transfer: the previous ownership ends the day before and the roll shows the new owner', async () => {
    const lot = (await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '2', entitlement: 8 } })).json();
    const alice = (await h.call('POST', '/contacts', { role: 'strata_manager', body: person('Alice', 'Old') })).json();
    const bob = (await h.call('POST', '/contacts', { role: 'strata_manager', body: person('Bob', 'New') })).json();

    expect((await h.call('POST', `/strata/lots/${lot.id}/ownerships`, { role: 'strata_manager', body: { contactId: alice.id, validFrom: '2020-01-01' } })).statusCode).toBe(201);
    const transfer = await h.call('POST', `/strata/lots/${lot.id}/ownerships`, { role: 'strata_manager', body: { contactId: bob.id, validFrom: '2026-11-25', ownershipType: 'investor' } });
    expect(transfer.statusCode).toBe(201);
    expect(transfer.json().ended).toEqual([expect.objectContaining({ contactId: alice.id, validTo: '2026-11-24' })]);

    const before = (await h.call('GET', `/strata/schemes/${schemeId}/roll?asAt=2026-11-24`, { role: 'strata_manager' })).json();
    const after = (await h.call('GET', `/strata/schemes/${schemeId}/roll?asAt=2026-11-25`, { role: 'strata_manager' })).json();
    const ownersOf = (roll: { lots: Array<{ lotId: string; owners: Array<{ name: string }> }> }) => roll.lots.find((l) => l.lotId === lot.id)!.owners.map((o) => o.name);
    expect(ownersOf(before)).toEqual(['Alice Old']);
    expect(ownersOf(after)).toEqual(['Bob New']);

    // BACKEND_AUDIT B6: the ownership list names each owner (OPENAPI promises contactName).
    const list = (await h.call('GET', `/strata/lots/${lot.id}/ownerships`, { role: 'strata_manager' })).json();
    expect(list.data.map((o: { contactName: string | null }) => o.contactName).sort()).toEqual(['Alice Old', 'Bob New']);

    // a transfer dated on or before the current ownership's start is rejected
    const early = await h.call('POST', `/strata/lots/${lot.id}/ownerships`, { role: 'strata_manager', body: { contactId: alice.id, validFrom: '2026-11-25' } });
    expect(early.statusCode).toBe(422);

    const events = (await asTenant(h.db, h.tenants[0]!, "SELECT count(*)::int AS n FROM platform.outbox_events WHERE type = 'strata.ownership.changed' AND payload->>'lotId' = $1", [lot.id])).rows[0].n;
    expect(events).toBe(2);
  });

  it('lists schemes with lot counts, and another tenant cannot see them (404 by id)', async () => {
    const list = (await h.call('GET', '/strata/schemes?q=Harbour', { role: 'strata_manager' })).json();
    expect(list.data.find((s: { id: string }) => s.id === schemeId)).toMatchObject({ lotCount: 2, totalEntitlement: 18 });
    expect((await h.call('GET', `/strata/schemes/${schemeId}`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/schemes/${schemeId}/roll`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
  });
});
