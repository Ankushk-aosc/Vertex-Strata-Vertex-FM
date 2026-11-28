/**
 * BACKEND_AUDIT M6 (Vertex Owner Portal, F-ST-12, EV-034/038/050) against real Postgres (the payments provider is
 * spied: no checkout leaves the test):
 *  - home: the caller's own lots (owned and occupied, today), what is owed (open, overdue, next due), committee seats;
 *    nothing about other lots or other people; a login without a contact gets an empty home;
 *  - committee summary: fund tiles equal the staff dashboard's trust cash by fund, arrears = overdue charges;
 *    committee members of the scheme and staff only (owners and other schemes' committee 404);
 *  - payment intent: owner of the lot today only (other lots, former owners, occupiers refused), only that lot's open
 *    charges, Idempotency-Key required and replayed; the provider gets the lot reference and metadata;
 *  - tenant isolation: A → A allowed, A → B and B → A 404.
 */
import { randomUUID } from 'node:crypto';
import { type MockInstance, afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PaymentsProvider } from '../../src/strata/finance/finance.controller';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let today: string;
let checkout: MockInstance<PaymentsProvider['createCheckout']>;
type Method = 'GET' | 'POST';
const as = (role: string, method: Method, url: string, body?: unknown, tenant = 0, headers?: Record<string, string>) => h.call(method, url, { role, body, tenant, headers });
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => as('strata_manager', method, url, body, tenant);
const q = (text: string, params: unknown[] = [], tenant = t0) => asTenant(h.db, tenant, text, params);
const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const key = () => ({ 'idempotency-key': `pi-${randomUUID()}` });

async function scheme(name: string, tenant = 0) {
  const s = (await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-NSW', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant)).json().id as string;
  const lot = async (n: string) => (await mgr('POST', `/strata/schemes/${s}/lots`, { lotNumber: n, entitlement: 1 }, tenant)).json().id as string;
  return { schemeId: s, lot };
}
/** A person contact linked to a new login holding `role` (scoped to a scheme for committee members). */
async function person(first: string, role: string, opts: { schemeId?: string; tenant?: number } = {}) {
  const tenant = opts.tenant ?? 0;
  const contactId = (await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Portal' }, tenant)).json().id as string;
  const u = await h.identity([role === 'committee_member' ? { role, scopeType: 'scheme', scopeId: opts.schemeId } : { role }], tenant);
  await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId], h.tenants[tenant]!);
  return { contactId, token: u.token };
}
const own = (lotId: string, contactId: string, validFrom = '2020-01-01', validTo?: string, tenant = 0) => mgr('POST', `/strata/lots/${lotId}/ownerships`, { contactId, validFrom, ...(validTo ? { validTo } : {}) }, tenant);
const charge = async (schemeId: string, lotId: string, amountCents: number, dueDate: string, tenant = 0) => {
  const r = await h.call('POST', '/strata/charges', { role: 'strata_manager', tenant, headers: key(), body: { schemeId, lotId, description: `Charge ${amountCents}`, amount: { amountCents }, dueDate } });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
};
const call = (token: string, method: Method, url: string, body?: unknown, headers?: Record<string, string>) => h.call(method, url, { token, body, headers });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  const tz = (await h.db.query('SELECT timezone FROM platform.tenants WHERE id = $1', [t0])).rows[0]?.timezone ?? 'Australia/Brisbane';
  today = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  checkout = vi.spyOn(h.app.get(PaymentsProvider), 'createCheckout').mockImplementation(async (input) => ({ id: `cs_${randomUUID().slice(0, 6)}`, url: `http://mock/payments/checkout?amount=${input.amountCents}` }));
});
afterAll(async () => h?.close());

describe('Owner portal home (M6)', () => {
  it('shows only the caller’s own lots, what is owed and their committee seats', async () => {
    const { schemeId, lot } = await scheme('Portal One');
    const [l1, l2, l3] = [await lot('1'), await lot('2'), await lot('3')];
    const olive = await person('Olive', 'owner');
    await own(l1, olive.contactId);
    await own(l3, olive.contactId, '2019-01-01', '2020-06-30'); // sold: not hers any more
    const other = await person('Oscar', 'owner');
    await own(l2, other.contactId);
    expect((await mgr('POST', `/strata/lots/${l2}/occupancies`, { contactId: olive.contactId, validFrom: '2020-01-01' })).statusCode).toBe(201);
    await q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), t0, schemeId, olive.contactId, 'treasurer', '2020-01-01']);
    await charge(schemeId, l1, 12_050, day(-10));
    await charge(schemeId, l1, 30_000, day(20));
    await charge(schemeId, l2, 99_999, day(-5)); // Oscar's: never shown to Olive

    const home = await call(olive.token, 'GET', '/portal/home');
    expect(home.statusCode, home.body).toBe(200);
    const b = home.json();
    expect(b.asAt).toBe(today);
    expect(b.lots).toHaveLength(2);
    expect(b.lots.find((x: { lotId: string }) => x.lotId === l1)).toMatchObject({ relation: 'owner', schemeName: 'Portal One', lotNumber: '1', outstanding: { amountCents: 42_050 }, overdue: { amountCents: 12_050 }, nextDueDate: day(20), openCharges: 2, canPay: true });
    expect(b.lots.find((x: { lotId: string }) => x.lotId === l2)).toMatchObject({ relation: 'occupier', outstanding: null, canPay: false });
    expect(home.body).not.toContain('99999');
    expect(home.body).not.toContain(l3);
    // the owner role is not the committee role: her seat is listed but the fund summary is not hers to read
    expect(b.committee).toEqual([{ schemeId, schemeName: 'Portal One', position: 'treasurer', summary: false }]);

    // a login with no contact record has an empty home; staff see their own contacts only
    expect((await mgr('GET', '/portal/home')).json()).toMatchObject({ lots: [], committee: [] });
    // roles without strata.scheme.read
    expect((await as('fm_manager', 'GET', '/portal/home')).statusCode).toBe(403);
  });
});

describe('Committee summary (M6, EV-038)', () => {
  it('equals the staff dashboard by fund; committee of that scheme and staff only', async () => {
    const { schemeId, lot } = await scheme('Portal Two');
    const other = await scheme('Portal Three');
    const l1 = await lot('1');
    await charge(schemeId, l1, 40_000, day(-3));
    await charge(schemeId, l1, 10_000, day(30));
    const paid = await h.call('POST', '/strata/payments', { role: 'strata_accountant', headers: key(), body: { schemeId, lotId: l1, amount: { amountCents: 25_000 } } });
    expect(paid.statusCode, paid.body).toBe(201);
    const committee = await person('Cara', 'committee_member', { schemeId });
    const res = await call(committee.token, 'GET', `/portal/schemes/${schemeId}/summary`);
    expect(res.statusCode, res.body).toBe(200);
    const dash = (await mgr('GET', `/strata/dashboard?schemeId=${schemeId}`)).json();
    expect(res.json()).toMatchObject({
      schemeId,
      schemeName: 'Portal Two',
      asAt: today,
      trustCash: { amountCents: dash.kpis.trustCashCents },
      adminCash: { amountCents: dash.kpis.trustCashByFund.admin },
      capitalWorksCash: { amountCents: dash.kpis.trustCashByFund.capitalWorks },
      unassignedCash: { amountCents: dash.kpis.trustCashByFund.unassigned },
      investments: { amountCents: 0 },
      schemeArrears: { amountCents: 15_000 }, // 40 000 overdue less the 25 000 receipt; the 10 000 not yet due
      bankBalance: null, // no statement imported
    });
    expect(res.json().trustCash.amountCents).toBe(25_000); // the receipt
    expect(res.json().adminCash.amountCents + res.json().capitalWorksCash.amountCents + res.json().unassignedCash.amountCents).toBe(25_000);
    expect((await mgr('GET', `/portal/schemes/${schemeId}/summary`)).statusCode).toBe(200);
    // other schemes, owners and occupiers
    expect((await call(committee.token, 'GET', `/portal/schemes/${other.schemeId}/summary`)).statusCode).toBe(404);
    const owner = await person('Omar', 'owner');
    await own(l1, owner.contactId);
    expect((await call(owner.token, 'GET', `/portal/schemes/${schemeId}/summary`)).statusCode).toBe(404);
    expect((await as('occupier', 'GET', `/portal/schemes/${schemeId}/summary`)).statusCode).toBe(403);
    // the committee member's home shows the summary for their scheme
    await q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), t0, schemeId, committee.contactId, 'chair', '2020-01-01']);
    expect((await call(committee.token, 'GET', '/portal/home')).json().committee).toEqual([{ schemeId, schemeName: 'Portal Two', position: 'chair', summary: true }]);
  });
});

describe('Portal payments (M6, EV-050)', () => {
  it('starts a checkout only for an owner, only for that lot’s open charges, once per key', async () => {
    const { schemeId, lot } = await scheme('Portal Four');
    const [l1, l2] = [await lot('1'), await lot('2')];
    const olive = await person('Pia', 'owner');
    await own(l1, olive.contactId);
    const c1 = await charge(schemeId, l1, 12_050, day(-10));
    const c2 = await charge(schemeId, l1, 30_000, day(20));
    const foreign = await charge(schemeId, l2, 5_000, day(-1));

    expect((await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l1 })).statusCode).toBe(400); // no Idempotency-Key
    checkout.mockClear();
    const k = key();
    const first = await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l1, chargeIds: [c1] }, k);
    expect(first.statusCode, first.body).toBe(201);
    expect(first.json()).toMatchObject({ amount: { amountCents: 12_050 }, chargeIds: [c1] });
    expect(first.json().checkoutUrl).toContain('amount=12050');
    expect(checkout).toHaveBeenCalledTimes(1);
    expect(checkout.mock.calls[0]![0]).toMatchObject({ amountCents: 12_050, metadata: { tenantId: t0, lotId: l1, chargeIds: [c1], source: 'portal' } });
    expect(String(checkout.mock.calls[0]![0].successUrl)).toMatch(/\/portal\?paid=1$/);
    // the same key replays the same session without a second checkout
    const again = await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l1, chargeIds: [c1] }, k);
    expect(again.json().checkoutSessionId).toBe(first.json().checkoutSessionId);
    expect(checkout).toHaveBeenCalledTimes(1);
    // all open charges by default
    expect((await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l1 }, key())).json()).toMatchObject({ amount: { amountCents: 42_050 } });
    expect((await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l1, chargeIds: [c2] }, key())).json().chargeIds).toEqual([c2]);

    // another lot's charge, another lot, an occupier and a former owner are refused
    const mixed = await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l1, chargeIds: [c1, foreign] }, key());
    expect(mixed.statusCode).toBe(422);
    expect(mixed.json().errors[0].code).toBe('NOT_OPEN_CHARGE');
    expect((await call(olive.token, 'POST', '/portal/payments/intent', { lotId: l2 }, key())).statusCode).toBe(404);
    const former = await person('Fred', 'owner');
    await own(l2, former.contactId, '2019-01-01', '2020-06-30');
    expect((await call(former.token, 'POST', '/portal/payments/intent', { lotId: l2 }, key())).statusCode).toBe(404);
    expect((await as('occupier', 'POST', '/portal/payments/intent', { lotId: l1 }, 0, key())).statusCode).toBe(403);
    // staff hold strata.payment.create but do not own the lot
    expect((await as('strata_accountant', 'POST', '/portal/payments/intent', { lotId: l1 }, 0, key())).statusCode).toBe(404);
    // nothing to pay
    const { schemeId: s2, lot: lot2 } = await scheme('Portal Five');
    const empty = await lot2('1');
    await own(empty, olive.contactId);
    expect((await call(olive.token, 'POST', '/portal/payments/intent', { lotId: empty }, key())).json().errors[0].code).toBe('NOTHING_TO_PAY');
    expect(s2).toBeTruthy();
    // nothing was recorded: payments come only from the provider webhook
    expect((await q('SELECT count(*)::int AS n FROM strata.payments WHERE lot_id = $1', [l1])).rows[0].n).toBe(0);
  });

  it('tenant isolation: A → A allowed, A → B and B → A 404', async () => {
    const a = await scheme('Portal A');
    const la = await a.lot('1');
    const owner = await person('Ana', 'owner');
    await own(la, owner.contactId);
    await charge(a.schemeId, la, 1_000, day(5));
    const b = await scheme('Portal B', 1);
    const lb = await b.lot('1');
    const ownerB = await person('Ben', 'owner', { tenant: 1 });
    await own(lb, ownerB.contactId, '2020-01-01', undefined, 1);
    await charge(b.schemeId, lb, 2_000, day(5), 1);
    expect((await call(owner.token, 'GET', '/portal/home')).json().lots.map((l: { lotId: string }) => l.lotId)).toEqual([la]);
    expect((await call(ownerB.token, 'GET', '/portal/home')).json().lots.map((l: { lotId: string }) => l.lotId)).toEqual([lb]);
    expect((await call(owner.token, 'POST', '/portal/payments/intent', { lotId: lb }, key())).statusCode).toBe(404);
    expect((await call(ownerB.token, 'POST', '/portal/payments/intent', { lotId: la }, key())).statusCode).toBe(404);
    expect((await mgr('GET', `/portal/schemes/${b.schemeId}/summary`)).statusCode).toBe(404);
    expect((await mgr('GET', `/portal/schemes/${a.schemeId}/summary`, undefined, 1)).statusCode).toBe(404);
    expect((await mgr('GET', `/portal/schemes/${a.schemeId}/summary`)).statusCode).toBe(200);
  });
});
