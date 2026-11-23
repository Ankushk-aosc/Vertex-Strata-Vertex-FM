import { describe, expect, it } from 'vitest';
import { AppError } from './errors';
import { canonicalJson, requestHash } from './idempotency';
import { type ListSpec, parseListQuery } from './list-query';
import { parseIfMatch } from './locking';
import { REDACTED, scrub } from './logging';
import { decodeCursor, encodeCursor, queryHash } from './pagination';
import { toAppError } from './problem.filter';

const spec: ListSpec = {
  filters: {
    status: { column: 'status', type: 'text' },
    schemeId: { column: 'scheme_id', type: 'uuid' },
    createdAt: { column: 'created_at', type: 'timestamptz' },
    amount: { column: 'amount_cents', type: 'bigint' },
    underWarranty: { column: 'under_warranty', type: 'bool' },
  },
  sortable: { createdAt: { column: 'created_at', type: 'timestamptz' }, name: { column: 'name', type: 'text' } },
  defaultSort: '-createdAt',
  search: true,
};

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (err) {
    return (err as AppError).code;
  }
  return undefined;
}

describe('parseListQuery (FILTERING.md)', () => {
  it('parses equality, IN, ranges, booleans, search, limit and the default sort with id tie-breaker', () => {
    const list = parseListQuery(
      {
        status: 'new,assigned',
        'createdAt[gte]': '2026-01-01',
        'amount[lt]': '100000',
        underWarranty: 'true',
        q: ' pump ',
        limit: '10',
      },
      spec,
    );
    expect(list.filters).toEqual([
      { field: 'status', op: 'in', value: ['new', 'assigned'] },
      { field: 'createdAt', op: 'gte', value: '2026-01-01' },
      { field: 'amount', op: 'lt', value: '100000' },
      { field: 'underWarranty', op: 'eq', value: true },
    ]);
    expect(list.q).toBe('pump');
    expect(list.limit).toBe(10);
    expect(list.sort.map((k) => [k.field, k.dir])).toEqual([
      ['createdAt', 'desc'],
      ['id', 'asc'],
    ]);
  });

  it('rejects unknown filters, unsupported operators and prototype keys with 400 UNKNOWN_FILTER', () => {
    expect(codeOf(() => parseListQuery({ colour: 'red' }, spec))).toBe('UNKNOWN_FILTER');
    expect(codeOf(() => parseListQuery({ 'status[gte]': 'a' }, spec))).toBe('UNKNOWN_FILTER');
    expect(codeOf(() => parseListQuery({ constructor: 'x' }, spec))).toBe('UNKNOWN_FILTER');
    expect(codeOf(() => parseListQuery({ __proto__: 'x', toString: 'y' }, spec))).toBe('UNKNOWN_FILTER');
    expect(codeOf(() => parseListQuery({ q: 'x' }, { ...spec, search: false }))).toBe('UNKNOWN_FILTER');
  });

  it('rejects bad values, limits and sorts with 422 VALIDATION_FAILED', () => {
    expect(codeOf(() => parseListQuery({ schemeId: 'not-a-uuid' }, spec))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseListQuery({ 'createdAt[gte]': 'yesterday' }, spec))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseListQuery({ limit: '0' }, spec))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseListQuery({ limit: '101' }, spec))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseListQuery({ sort: 'password' }, spec))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseListQuery({ sort: 'constructor' }, spec))).toBe('VALIDATION_FAILED');
    expect(codeOf(() => parseListQuery({ include: 'everything' }, spec))).toBe('VALIDATION_FAILED');
  });
});

describe('cursors (PAGINATION.md)', () => {
  const secret = 'unit-test-cursor-secret-0123456789abcdef';
  const list = parseListQuery({ status: 'open' }, spec);
  const good = encodeCursor({ v: ['2026-11-23 01:00:00.123456+00', '0192f000-0000-7000-8000-000000000001'], h: queryHash(list) }, secret);

  it('round-trips a signed cursor', () => {
    expect(decodeCursor(good, secret, { ...list, cursor: good })).toEqual([
      '2026-11-23 01:00:00.123456+00',
      '0192f000-0000-7000-8000-000000000001',
    ]);
  });

  it('API-PAGE-02: rejects tampered, foreign, malformed and re-targeted cursors with INVALID_CURSOR', () => {
    const [data, mac] = good.split('.') as [string, string];
    const forged = Buffer.from(JSON.stringify({ v: ['2000-01-01', 'x'], h: queryHash(list) })).toString('base64url');
    const cases = [
      `${forged}.${mac}`, // payload edited, old signature
      `${data}.${mac.slice(0, -2)}AA`, // signature edited
      encodeCursor({ v: ['a', 'b'], h: queryHash(list) }, 'another-secret-another-secret-0000'), // other key
      'garbage',
      `${data}.${mac}.extra`,
      '',
    ];
    for (const cursor of cases) expect(codeOf(() => decodeCursor(cursor, secret, list))).toBe('INVALID_CURSOR');
    // A valid cursor replayed against different filters is rejected too.
    const other = parseListQuery({ status: 'closed' }, spec);
    expect(codeOf(() => decodeCursor(good, secret, other))).toBe('INVALID_CURSOR');
  });
});

describe('idempotency request hash', () => {
  it('is independent of key order but sensitive to values, method and path', () => {
    expect(canonicalJson({ b: 2, a: { d: [1, { y: 1, x: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[1,{"x":2,"y":1}]},"b":2}');
    const h = requestHash('POST', '/api/v1/x', { a: 1, b: 2 });
    expect(requestHash('post', '/api/v1/x', { b: 2, a: 1 })).toBe(h);
    expect(requestHash('POST', '/api/v1/x', { a: 1, b: 3 })).not.toBe(h);
    expect(requestHash('POST', '/api/v1/y', { a: 1, b: 2 })).not.toBe(h);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('If-Match', () => {
  it('accepts quoted versions and rejects anything else', () => {
    expect(parseIfMatch('"3"')).toBe(3);
    expect(parseIfMatch('W/"12"')).toBe(12);
    for (const bad of [undefined, '', '3', '"abc"', '*']) expect(codeOf(() => parseIfMatch(bad))).toBe('MALFORMED_REQUEST');
  });
});

describe('log scrubbing', () => {
  it('redacts sensitive keys at any depth and keeps the rest', () => {
    expect(
      scrub({ user: { id: 'u1', password: 'p', apiKey: 'k' }, list: [{ access_token: 't', n: 1 }], bankAccountLast4: '1234' }),
    ).toEqual({ user: { id: 'u1', password: REDACTED, apiKey: REDACTED }, list: [{ access_token: REDACTED, n: 1 }], bankAccountLast4: REDACTED });
  });
});

describe('error mapping', () => {
  it('maps the ledger trigger errors to their documented codes', () => {
    const pgError = (message: string) => Object.assign(new Error(message), { severity: 'ERROR', code: '23514' });
    expect(toAppError(pgError('UNBALANCED_ENTRY abc (100 <> 90)'))).toMatchObject({ status: 422, code: 'UNBALANCED_ENTRY' });
    expect(toAppError(pgError('PERIOD_CLOSED 2026-10-01'))).toMatchObject({ status: 409, code: 'PERIOD_CLOSED' });
    expect(toAppError(pgError('duplicate key value violates unique constraint'))).toMatchObject({ status: 500, code: 'INTERNAL' });
  });
});
