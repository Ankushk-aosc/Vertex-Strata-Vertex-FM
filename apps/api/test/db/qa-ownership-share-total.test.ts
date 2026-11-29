/**
 * QA-D12 (QA audit 2026-11-29, probes QA-11 and QA-117): co-owners added with endCurrentOwnership=false could take a
 * lot's ownership shares above 100% (100% + 100%, 60% + 60%: both 201). FORMS.md says the shares sum to 100. Now the
 * shares of the owners on or after validFrom plus the new share may not exceed 100%, or it is 409
 * SHARE_TOTAL_EXCEEDED and nothing is written.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { seedFixtures } from '../support/fixtures';

let h: Harness;
const A: Record<string, string> = {};
let lotNo = 8000; // lot numbers are 1..9999 (payment reference); well clear of the fixture lots

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  await seedFixtures(h, 0, A, 'Share');
}, 180_000);
afterAll(async () => h?.close());

const mgr = (method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { role: 'strata_manager', body });

async function newLot() {
  const r = await mgr('POST', `/strata/schemes/${A.scheme}/lots`, { lotNumber: String(++lotNo), entitlement: 1 });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

async function contact(name: string) {
  const r = await mgr('POST', '/contacts', { kind: 'person', firstName: name, lastName: 'Owner' });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

const own = async (lot: string, name: string, validFrom: string, sharePct?: number, endCurrentOwnership?: boolean) =>
  mgr('POST', `/strata/lots/${lot}/ownerships`, { contactId: await contact(name), validFrom, sharePct, endCurrentOwnership });

const owners = async (lot: string) => (await mgr('GET', `/strata/lots/${lot}/ownerships`)).json().data as Array<{ sharePct: number; validTo: string | null }>;

describe('QA-D12: a lot’s ownership shares may not exceed 100%', () => {
  it('60% + 60% is refused with 409 SHARE_TOTAL_EXCEEDED and nothing is written (QA-117)', async () => {
    const lot = await newLot();
    expect((await own(lot, 'Sixty', '2021-01-01', 60)).statusCode).toBe(201);
    const r = await own(lot, 'SixtyToo', '2021-06-01', 60, false);
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().code).toBe('SHARE_TOTAL_EXCEEDED');
    expect(r.json().errors[0]).toMatchObject({ path: '/sharePct', code: 'SHARE_TOTAL_EXCEEDED', message: 'at most 40.00 is available' });
    expect((await owners(lot)).map((o) => o.sharePct)).toEqual([60]);
  });

  it('100% + 100% is refused (QA-11); a co-owner with the default share of 100% is refused too', async () => {
    const lot = await newLot();
    expect((await own(lot, 'Whole', '2021-01-01', 100)).statusCode).toBe(201);
    expect((await own(lot, 'WholeToo', '2022-01-01', 100, false)).statusCode).toBe(409);
    expect((await own(lot, 'Default', '2022-01-01', undefined, false)).statusCode).toBe(409);
  });

  it('co-owners up to exactly 100% are accepted, including 33.33 + 33.33 + 33.34; then 0.01 more is refused', async () => {
    const lot = await newLot();
    expect((await own(lot, 'Third1', '2021-01-01', 33.33)).statusCode).toBe(201);
    expect((await own(lot, 'Third2', '2021-01-01', 33.33, false)).statusCode).toBe(201);
    expect((await own(lot, 'Third3', '2021-01-01', 33.34, false)).statusCode).toBe(201);
    expect((await own(lot, 'Extra', '2021-01-01', 0.01, false)).statusCode).toBe(409);
  });

  it('an ownership that ended before validFrom does not count; one still running on validFrom does', async () => {
    const lot = await newLot();
    const first = await own(lot, 'Earlier', '2020-01-01', 100);
    expect((await mgr('POST', `/strata/ownerships/${first.json().id}/end`, { validTo: '2020-12-31' })).statusCode).toBeLessThan(300);
    expect((await own(lot, 'Later', '2021-01-01', 100, false)).statusCode).toBe(201); // the earlier one ended the day before
    const lot2 = await newLot();
    const running = await own(lot2, 'Running', '2020-01-01', 100);
    expect((await mgr('POST', `/strata/ownerships/${running.json().id}/end`, { validTo: '2021-03-31' })).statusCode).toBeLessThan(300);
    expect((await own(lot2, 'Overlap', '2021-01-01', 100, false)).statusCode).toBe(409); // both would own it in Q1 2021
  });

  it('a transfer (the default) still replaces the current owners at 100%', async () => {
    const lot = await newLot();
    expect((await own(lot, 'Half1', '2021-01-01', 50)).statusCode).toBe(201);
    expect((await own(lot, 'Half2', '2021-01-01', 50, false)).statusCode).toBe(201);
    const t = await own(lot, 'Buyer', '2023-01-01', 100);
    expect(t.statusCode, t.body).toBe(201);
    expect(t.json().ended).toHaveLength(2);
    expect((await owners(lot)).filter((o) => o.validTo === null).map((o) => o.sharePct)).toEqual([100]);
  });

  it('two co-owners of 60% added at the same time: one is accepted, the other refused', async () => {
    const lot = await newLot();
    expect((await own(lot, 'Base', '2021-01-01', 40)).statusCode).toBe(201);
    const [c1, c2] = await Promise.all([contact('Race1'), contact('Race2')]);
    const results = await Promise.all(
      [c1, c2].map((contactId) => mgr('POST', `/strata/lots/${lot}/ownerships`, { contactId, validFrom: '2021-06-01', sharePct: 60, endCurrentOwnership: false })),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect((await owners(lot)).reduce((sum, o) => sum + o.sharePct, 0)).toBe(100);
  });
});
