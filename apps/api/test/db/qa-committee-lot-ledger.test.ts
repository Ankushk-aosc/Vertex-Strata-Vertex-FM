/**
 * QA-D13 (QA audit 2026-11-29, probes QA-20 and QA-127): a committee member could read the full ledger of any lot in
 * their scheme (GET /strata/lots/{id}/ledger: 200). RBAC.md grants the committee strata.ledger.read as
 * "R(scheme summary)", and BR-ST-20 says the committee sees the scheme-level financial summary. Now that grant does
 * not reach an individual lot ledger: 404, as for any lot outside the caller's scope (RBAC-N01). The scheme summary
 * still answers, and a committee member who owns a lot still reads that lot's ledger as its owner.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const mgr = (method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { role: 'strata_manager', body });
const get = (token: string, url: string) => h.call('GET', url, { token });
const q = (text: string, params: unknown[]) => asTenant(h.db, h.tenants[0]!, text, params);

let scheme: string;
let ownLot: string;
let otherLot: string;
let committeeOnly: string;
let committeeOwner: string;

async function contact(first: string) {
  const r = await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Committee' });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

/** A user with `roles` (tenant-wide), linked to a new contact who sits on the scheme's committee. */
async function committeeUser(first: string, roles: string[]) {
  const contactId = await contact(first);
  const u = await h.identity(roles.map((role) => ({ role })));
  await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId]);
  await q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), h.tenants[0], scheme, contactId, 'member', '2020-01-01']);
  return { token: u.token, contactId };
}

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  const s = await mgr('POST', '/strata/schemes', { name: 'Committee ledger', registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' });
  expect(s.statusCode, s.body).toBe(201);
  scheme = s.json().id;
  ownLot = (await mgr('POST', `/strata/schemes/${scheme}/lots`, { lotNumber: '1', entitlement: 1 })).json().id;
  otherLot = (await mgr('POST', `/strata/schemes/${scheme}/lots`, { lotNumber: '2', entitlement: 1 })).json().id;
  expect((await mgr('POST', `/strata/lots/${otherLot}/ownerships`, { contactId: await contact('Neighbour'), validFrom: '2020-01-01' })).statusCode).toBe(201);

  committeeOnly = (await committeeUser('Cam', ['committee_member'])).token;
  const both = await committeeUser('Cara', ['committee_member', 'owner']);
  expect((await mgr('POST', `/strata/lots/${ownLot}/ownerships`, { contactId: both.contactId, validFrom: '2020-01-01' })).statusCode).toBe(201);
  committeeOwner = both.token;
}, 180_000);
afterAll(async () => h?.close());

describe('QA-D13: the committee sees the scheme summary, not individual lot ledgers', () => {
  it('a committee member reads the scheme summary but no lot ledger (404)', async () => {
    expect((await get(committeeOnly, `/portal/schemes/${scheme}/summary`)).statusCode).toBe(200);
    for (const lot of [ownLot, otherLot]) {
      const r = await get(committeeOnly, `/strata/lots/${lot}/ledger`);
      expect(r.statusCode, r.body).toBe(404);
    }
  });

  it('a committee member who owns a lot reads that lot’s ledger as its owner, and no other', async () => {
    expect((await get(committeeOwner, `/strata/lots/${ownLot}/ledger`)).statusCode).toBe(200);
    expect((await get(committeeOwner, `/strata/lots/${otherLot}/ledger`)).statusCode).toBe(404);
    expect((await get(committeeOwner, `/portal/schemes/${scheme}/summary`)).statusCode).toBe(200);
  });

  it('staff are unchanged: the strata manager reads every lot ledger', async () => {
    for (const lot of [ownLot, otherLot]) expect((await mgr('GET', `/strata/lots/${lot}/ledger`)).statusCode).toBe(200);
  });
});
