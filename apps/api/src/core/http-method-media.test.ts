import { describe, expect, it } from 'vitest';
import { RouteTable, isJsonMediaType, isUnsupportedBody } from './http-method-media';

describe('QA-D06 helpers', () => {
  it('RouteTable: params match one segment, * the rest; methods are listed sorted', () => {
    const t = new RouteTable();
    t.add(['GET', 'HEAD'], '/api/v1/strata/lots/:id/ledger');
    t.add('POST', '/api/v1/strata/lots/:id/ledger');
    t.add('OPTIONS', '*');
    expect(t.allowed('/api/v1/strata/lots/abc/ledger')).toEqual(['GET', 'HEAD', 'OPTIONS', 'POST']);
    expect(t.allowed('/api/v1/nope')).toEqual([]); // a catch-all route alone does not make a path exist
    const noStar = new RouteTable();
    noStar.add('GET', '/api/v1/me');
    expect(noStar.allowed('/api/v1/me')).toEqual(['GET']);
    expect(noStar.allowed('/api/v1/me/')).toEqual(['GET']);
    expect(noStar.allowed('/api/v1/me/x')).toEqual([]);
    expect(noStar.allowed('/api/v1/mex')).toEqual([]);
  });

  it('JSON media types, and which requests carry an unsupported body', () => {
    expect(['application/json', 'application/json; charset=utf-8', 'APPLICATION/JSON', 'application/merge-patch+json'].every(isJsonMediaType)).toBe(true);
    expect(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', '', undefined].some((t) => isJsonMediaType(t))).toBe(false);
    expect(isUnsupportedBody('POST', { 'content-type': 'text/plain', 'content-length': '3' })).toBe(true);
    expect(isUnsupportedBody('POST', { 'content-length': '3' })).toBe(true);
    expect(isUnsupportedBody('PATCH', { 'content-type': 'text/plain', 'transfer-encoding': 'chunked' })).toBe(true);
    expect(isUnsupportedBody('POST', { 'content-type': 'text/plain', 'content-length': '0' })).toBe(false);
    expect(isUnsupportedBody('GET', { 'content-type': 'text/plain', 'content-length': '3' })).toBe(false);
    expect(isUnsupportedBody('POST', { 'content-type': 'application/json', 'content-length': '2' })).toBe(false);
  });
});
