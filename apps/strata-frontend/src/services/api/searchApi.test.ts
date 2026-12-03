// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STRATA_SEARCH_TYPES, groupSearchHits, searchEntities, strataSearchLink, type SearchHit } from './searchApi';
import { ApiProblemError } from './vertexApi';

vi.mock('../auth/oidc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/oidc')>()),
  getAccessToken: () => Promise.resolve('test-token'),
}));

const json = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

const hit = (entityType: SearchHit['entityType'], entityId: string, title = entityId): SearchHit => ({ entityType, entityId, title, subtitle: null, score: 0.5 });

describe('global search API', () => {
  it('calls GET /search with the trimmed query, the Strata types and the limit, and returns items', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ items: [hit('scheme', 's1', 'Harbour View')] }));
    expect(await searchEntities('  harbour ', { types: STRATA_SEARCH_TYPES, limit: 20 })).toEqual([hit('scheme', 's1', 'Harbour View')]);
    const url = new URL(String(f.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/v1/search');
    expect(url.searchParams.get('q')).toBe('harbour');
    expect(url.searchParams.get('types')).toBe('scheme,lot,contact,document');
    expect(url.searchParams.get('limit')).toBe('20');
  });

  it('treats a missing items array as no results and surfaces API problems', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(json({})).mockImplementationOnce(json({ detail: 'q too short' }, 400));
    expect(await searchEntities('ab')).toEqual([]);
    const err = await searchEntities('ab').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
    expect((err as ApiProblemError).status).toBe(400);
  });

  it('links schemes, lots and documents to real Strata routes and leaves other types unlinked', () => {
    expect(strataSearchLink(hit('scheme', 's 1'))).toBe('/app/property/schemes?scheme=s%201');
    expect(strataSearchLink(hit('lot', 'l1'))).toBe('/app/property/lots/l1/ledger');
    expect(strataSearchLink(hit('document', 'd1'))).toBe('/app/documents');
    expect(strataSearchLink(hit('contact', 'c1'))).toBeNull();
    expect(strataSearchLink(hit('work_order', 'w1'))).toBeNull();
  });

  it('groups hits by type in the given order, keeping the ranking inside each group', () => {
    const groups = groupSearchHits([hit('lot', 'l1'), hit('scheme', 's1'), hit('lot', 'l2'), hit('asset', 'a1')], STRATA_SEARCH_TYPES);
    expect(groups.map((g) => [g.label, g.hits.map((h) => h.entityId)])).toEqual([
      ['Schemes', ['s1']],
      ['Lots', ['l1', 'l2']],
      ['Assets', ['a1']],
    ]);
  });
});
