// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addOwner, entitlementPct, fetchAllSchemes, lotLabel } from './strataPropertyApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('strata property API (FE-07)', () => {
  it('follows the cursor to read every scheme', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ data: [{ id: 'a' }], nextCursor: 'c1' }))
      .mockResolvedValueOnce(json({ data: [{ id: 'b' }], nextCursor: null }));
    expect((await fetchAllSchemes()).map((s) => s.id)).toEqual(['a', 'b']);
    expect(String(f.mock.calls[0][0])).toBe('http://api.test/api/v1/strata/schemes?limit=100');
    expect(String(f.mock.calls[1][0])).toBe('http://api.test/api/v1/strata/schemes?limit=100&cursor=c1');
  });

  it('adds an owner as a new contact, then an ownership of the lot', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ id: 'contact-1' }, 201)).mockResolvedValueOnce(json({ id: 'own-1' }, 201));
    await addOwner('lot-1', { firstName: 'Priya', lastName: 'Shah', validFrom: '2026-12-01', ownershipType: 'investor', endCurrentOwnership: true });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/contacts');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ kind: 'person', firstName: 'Priya', lastName: 'Shah', roles: ['owner'] });
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/strata/lots/lot-1/ownerships');
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toEqual({ contactId: 'contact-1', validFrom: '2026-12-01', ownershipType: 'investor', endCurrentOwnership: true });
  });

  it('does not record an ownership when the contact cannot be created', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ code: 'FORBIDDEN', detail: 'no' }, 403));
    await expect(addOwner('lot-1', { firstName: 'A', lastName: 'B', validFrom: '2026-12-01', ownershipType: 'investor', endCurrentOwnership: false })).rejects.toBeTruthy();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('formats lots and entitlement shares', () => {
    expect(lotLabel({ lotNumber: '3', unitLabel: 'A3' })).toBe('Lot 3 (A3)');
    expect(lotLabel({ lotNumber: '7', unitLabel: null })).toBe('Lot 7');
    expect(entitlementPct(10, 117)).toBe(8.5);
    expect(entitlementPct(1, 0)).toBe(0);
  });
});
