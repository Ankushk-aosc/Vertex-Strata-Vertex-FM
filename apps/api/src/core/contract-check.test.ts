/** BACKEND_AUDIT C5: the route-vs-contract diff. */
import { describe, expect, it } from 'vitest';
import { diffContract, toSpecPath } from './contract-check';

/** A documented JSON body, so the C3 response check passes. */
const ok = (code: string) => ({ [code]: { content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'string' } } } } } } });

describe('diffContract', () => {
  const routes = [
    { method: 'GET', path: '/strata/schemes', permission: 'strata.scheme.read', isPublic: false, status: 200, idempotent: false },
    { method: 'GET', path: '/strata/schemes/:id', permission: 'strata.scheme.read', isPublic: false, status: 200, idempotent: false },
    { method: 'POST', path: '/identity/invites/accept', isPublic: true, status: 200, idempotent: false },
  ];

  it('maps Nest params to OpenAPI params', () => {
    expect(toSpecPath('/strata/lots/:id/ownerships/:ownershipId')).toBe('/strata/lots/{id}/ownerships/{ownershipId}');
  });

  it('is clean when every route is documented with its permission and every operation is built', () => {
    const spec = {
      paths: {
        '/strata/schemes': { get: { 'x-permission': 'strata.scheme.read', responses: ok('200') } },
        '/strata/schemes/{id}': { get: { 'x-permission': 'strata.scheme.read', responses: { ...ok('200'), '404': {} } }, parameters: [] },
        '/identity/invites/accept': { post: { 'x-permission': 'public', responses: ok('200') } },
      },
    };
    expect(diffContract(routes, spec)).toEqual({ undocumented: [], unimplemented: [], permissionMismatches: [], shapeMismatches: [] });
  });

  it('reports undocumented routes, unbuilt operations (unless x-planned) and permission drift', () => {
    const spec = {
      paths: {
        '/strata/schemes': { get: { 'x-permission': 'strata.lot.read', responses: ok('200') } },
        '/identity/invites/accept': { post: { responses: ok('200') } },
        '/strata/motions/{id}/votes': { post: { 'x-permission': 'strata.vote.cast' } },
        '/portal/schemes/{id}/summary': { get: { 'x-permission': 'portal', 'x-planned': true } },
      },
    };
    expect(diffContract(routes, spec)).toEqual({
      undocumented: ['GET /strata/schemes/{id}'],
      unimplemented: ['POST /strata/motions/{id}/votes'],
      permissionMismatches: ['GET /strata/schemes  spec=strata.lot.read  code=strata.scheme.read', 'POST /identity/invites/accept  spec=(missing)  code=public'],
      shapeMismatches: [],
    });
  });

  it('reports a missing success status and a missing Idempotency-Key header', () => {
    const post = [
      { method: 'POST', path: '/strata/arrears-cases/:id/hold', permission: 'strata.arrears.manage', isPublic: false, status: 201, idempotent: false },
      { method: 'POST', path: '/strata/journals', permission: 'strata.journal.post', isPublic: false, status: 201, idempotent: true },
      { method: 'POST', path: '/strata/payments', permission: 'strata.receipt.create', isPublic: false, status: 201, idempotent: true },
      { method: 'POST', path: '/strata/payment-batches', permission: 'strata.payment_batch.submit', isPublic: false, status: 201, idempotent: true },
    ];
    const spec = {
      paths: {
        '/strata/arrears-cases/{id}/hold': { post: { 'x-permission': 'strata.arrears.manage', responses: ok('200') } },
        '/strata/journals': { post: { 'x-permission': 'strata.journal.post', responses: ok('201') } },
        // Documented by $ref, inline, or on the path item: all count.
        '/strata/payments': { post: { 'x-permission': 'strata.receipt.create', parameters: [{ name: 'Idempotency-Key', in: 'header' }], responses: ok('201') } },
        '/strata/payment-batches': { parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }], post: { 'x-permission': 'strata.payment_batch.submit', responses: ok('201') } },
      },
    };
    expect(diffContract(post, spec).shapeMismatches).toEqual([
      'POST /strata/arrears-cases/{id}/hold  success status 201 not documented (spec has 200)',
      'POST /strata/journals  @Idempotent but the Idempotency-Key header is not documented',
    ]);
  });

  it('C3: requires every 2xx response but 204 to document its body with a real schema or a non-JSON media type', () => {
    const base = { permission: 'x', isPublic: false, idempotent: false };
    const routes = ['/a', '/b', '/c', '/d', '/e', '/f'].map((path) => ({ ...base, method: 'GET', path, status: 200 }));
    const json = (schema: unknown) => ({ '200': { content: { 'application/json': { schema } } } });
    const spec = {
      paths: {
        '/a': { get: { 'x-permission': 'x', responses: { '200': { description: 'OK' } } } },
        '/b': { get: { 'x-permission': 'x', responses: json({ type: 'object', additionalProperties: true }) } },
        '/c': { get: { 'x-permission': 'x', responses: json({ type: 'array', items: { type: 'string' } }) } },
        '/d': { get: { 'x-permission': 'x', responses: json({ $ref: '#/components/schemas/Scheme' }) } },
        '/e': { get: { 'x-permission': 'x', responses: { '200': { content: { 'text/csv': { schema: { type: 'string' } } } } } } },
        '/f': { get: { 'x-permission': 'x', responses: { ...json({}), '204': { description: 'empty' } } } },
      },
    };
    expect(diffContract(routes, spec).shapeMismatches).toEqual([
      'GET /a  200 response documents no body',
      'GET /b  200 response JSON schema is a generic object',
      'GET /f  200 response JSON schema is a generic object',
    ]);
  });

  it('compares validated body and query fields with the spec ($ref, allOf and parameter refs resolved)', () => {
    const base = { permission: 'x', isPublic: false, status: 201, idempotent: false };
    const routes = [
      { ...base, method: 'POST', path: '/a', body: { properties: ['amount', 'lotId', 'method'], required: ['amount', 'lotId'] } },
      { ...base, method: 'POST', path: '/b', body: { properties: ['name'], required: ['name'] } },
      { ...base, method: 'POST', path: '/c', body: { properties: ['name', 'trust'], required: ['name'] } },
      { ...base, method: 'GET', path: '/d', status: 200, query: { properties: ['cursor', 'q', 'schemeId'], required: ['schemeId'] } },
    ];
    const spec = {
      components: {
        schemas: { Base: { properties: { name: {} }, required: ['name'] }, C: { allOf: [{ $ref: '#/components/schemas/Base' }, { properties: { trust: {} } }] } },
        parameters: { Cursor: { name: 'cursor', in: 'query' } },
      },
      paths: {
        '/a': { post: { 'x-permission': 'x', responses: ok('201'), requestBody: { content: { 'application/json': { schema: { properties: { amount: {}, lotId: {}, reference: {} }, required: ['amount', 'lotId', 'reference'] } } } } } },
        '/b': { post: { 'x-permission': 'x', responses: ok('201') } },
        '/c': { post: { 'x-permission': 'x', responses: ok('201'), requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/C' } } } } } },
        '/d': { get: { 'x-permission': 'x', responses: ok('200'), parameters: [{ $ref: '#/components/parameters/Cursor' }, { name: 'q', in: 'query' }, { name: 'schemeId', in: 'query', required: true }] } },
      },
    };
    expect(diffContract(routes, spec).shapeMismatches).toEqual([
      'POST /a  body fields documented but not accepted: reference',
      'POST /a  body fields not documented: method',
      'POST /a  body required is [amount,lotId], spec says [amount,lotId,reference]',
      'POST /b  request body not documented',
    ]);
  });
});
