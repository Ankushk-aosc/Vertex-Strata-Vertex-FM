// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answeredText, createInspection, fetchInspections, pendingFollowUps, raiseFollowUps, recordResults } from './fmInspectionsApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());
const ok = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }));

const item = (id: string, outcome: 'pass' | 'fail' | 'na' | null, followUpWorkOrderId: string | null = null) => ({ id, label: id, critical: false, outcome, note: null, followUpWorkOrderId });

describe('FM inspections API (FE-08)', () => {
  it('filters the list by outcome', async () => {
    const f = ok({ data: [] });
    await fetchInspections('fail');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/fm/inspections?outcome=fail');
  });

  it('creates an inspection and records results', async () => {
    const f = ok({ id: 'i' });
    await createInspection({ propertyId: 'p', templateId: 't', priority: 'P2' });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ propertyId: 'p', templateId: 't', priority: 'P2' });
    await recordResults('i1', [{ itemId: 'a', outcome: 'fail', note: 'broken' }]);
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/fm/inspections/i1/results');
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toEqual({ results: [{ itemId: 'a', outcome: 'fail', note: 'broken' }] });
  });

  it('raises follow-ups for every failed item by default', async () => {
    const f = ok({ created: [], inspection: {} });
    await raiseFollowUps('i1');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({});
  });

  it('counts answers and failed items still without a follow-up', () => {
    const i = { items: [item('a', 'fail'), item('b', 'fail', 'wo-1'), item('c', 'pass'), item('d', null)] };
    expect(answeredText(i)).toBe('3 of 4 answered');
    expect(pendingFollowUps(i).map((x) => x.id)).toEqual(['a']);
  });
});
