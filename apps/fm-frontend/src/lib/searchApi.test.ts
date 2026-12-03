// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError } from './apiClient';
import { FM_SEARCH_TYPES, fmSearchLink, groupSearchHits, searchEntities, type SearchHit } from './searchApi';

vi.mock('./oidc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./oidc')>()),
  getAccessToken: () => Promise.resolve('test-token'),
}));

const json = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

const hit = (entityType: SearchHit['entityType'], entityId: string, title = entityId): SearchHit => ({ entityType, entityId, title, subtitle: null, score: 0.5 });

describe('global search API (FM)', () => {
  it('calls GET /search with the trimmed query, the FM types and the limit', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ items: [hit('work_order', 'w1', 'Lift fault')] }));
    expect(await searchEntities(' lift ', { types: FM_SEARCH_TYPES, limit: 20 })).toEqual([hit('work_order', 'w1', 'Lift fault')]);
    const url = new URL(String(f.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/v1/search');
    expect(url.searchParams.get('q')).toBe('lift');
    expect(url.searchParams.get('types')).toBe('work_order,asset,property,contact,document');
    expect(url.searchParams.get('limit')).toBe('20');
  });

  it('treats a missing items array as no results and surfaces API problems', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(json({})).mockImplementationOnce(json({ detail: 'nope' }, 403));
    expect(await searchEntities('ab')).toEqual([]);
    const err = await searchEntities('ab').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
  });

  it('links each FM type to its real route and leaves Strata types unlinked', () => {
    expect(fmSearchLink(hit('work_order', 'w 1'))).toBe('/app/fm/work-orders/w%201');
    expect(fmSearchLink(hit('asset', 'a1'))).toBe('/app/fm/assets/a1');
    expect(fmSearchLink(hit('property', 'p1'))).toBe('/app/fm/properties');
    expect(fmSearchLink(hit('contact', 'c1'))).toBe('/app/fm/contacts');
    expect(fmSearchLink(hit('document', 'd1'))).toBe('/app/documents');
    expect(fmSearchLink(hit('scheme', 's1'))).toBeNull();
    expect(fmSearchLink(hit('lot', 'l1'))).toBeNull();
  });

  it('groups hits by type in the given order', () => {
    const groups = groupSearchHits([hit('asset', 'a1'), hit('work_order', 'w1'), hit('asset', 'a2')], FM_SEARCH_TYPES);
    expect(groups.map((g) => [g.label, g.hits.map((h) => h.entityId)])).toEqual([
      ['Work orders', ['w1']],
      ['Assets', ['a1', 'a2']],
    ]);
  });
});
