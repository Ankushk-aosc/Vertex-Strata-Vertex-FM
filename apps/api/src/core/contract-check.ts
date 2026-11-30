/**
 * Route-vs-contract check (BACKEND_AUDIT C1, C2, C4, C5; plan step S12). Compares the routes the API actually registers
 * with docs/07-api/OPENAPI.yaml, so the contract (and the typed client generated from it) cannot drift again:
 *  - every registered route has an operation in the spec (same path and method);
 *  - every spec operation has a route, unless it is marked `x-planned: true` (designed, not built yet);
 *  - the spec's `x-permission` matches the route's @Permission (`public` for @Public routes; a route without
 *    @Permission or @Public is already a failure of API-PERM-01);
 *  - the operation documents the route's default success status (@HttpCode, else 201 for POST, 200 otherwise), and
 *    an @Idempotent route documents the Idempotency-Key header;
 *  - a body or query validated by a whole-object ZodPipe has the same top-level fields, and the same required set,
 *    as the documented request body / query parameters (C4: the shapes the screens are typed from);
 *  - every 2xx response except 204 documents its body: a real JSON schema (not a generic object) or a non-JSON
 *    media type (C3). The DB suite then validates every real JSON response against that schema
 *    (test/support/response-contract.ts).
 * Pure: the DB-suite test feeds it the live routes (listRoutes) and the parsed spec.
 */

export interface RouteLike {
  method: string;
  /** Nest path relative to the global /api/v1 prefix, e.g. /strata/schemes/:id. */
  path: string;
  permission?: string;
  isPublic: boolean;
  /** Default success status; unchecked when absent. */
  status?: number;
  /** @Idempotent route; unchecked when absent. */
  idempotent?: boolean;
  /** Top-level fields the route validates in its body / query (ZodPipe); unchecked when absent. */
  body?: { properties: string[]; required: string[] };
  query?: { properties: string[]; required: string[] };
}

interface SpecParameter {
  $ref?: string;
  name?: string;
  in?: string;
  required?: boolean;
}

interface SpecSchema {
  $ref?: string;
  allOf?: SpecSchema[];
  properties?: Record<string, unknown>;
  required?: string[];
}

export interface SpecOperation {
  'x-permission'?: string;
  'x-planned'?: boolean;
  security?: unknown[];
  parameters?: SpecParameter[];
  requestBody?: { content?: Record<string, { schema?: SpecSchema }> };
  responses?: Record<string, unknown>;
}

export interface Spec {
  paths?: Record<string, Record<string, SpecOperation | unknown>>;
  components?: { schemas?: Record<string, SpecSchema>; parameters?: Record<string, SpecParameter> };
}

export interface ContractDiff {
  /** Registered routes with no spec operation: `GET /x/{id}`. */
  undocumented: string[];
  /** Spec operations with no route and not marked x-planned. */
  unimplemented: string[];
  /** Operations whose x-permission is missing or differs: `GET /x  spec=a  code=b`. */
  permissionMismatches: string[];
  /** Operations missing the route's success status or its Idempotency-Key header. */
  shapeMismatches: string[];
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);
const IDEMPOTENCY_REF = '#/components/parameters/IdempotencyKey';

/** Nest `:param` segments to OpenAPI `{param}`. */
export const toSpecPath = (nestPath: string) => nestPath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

/** The permission the spec should state for a route: its @Permission, or `public`. */
export const expectedPermission = (r: RouteLike) => (r.isPublic ? 'public' : (r.permission ?? '(none)'));

const documentsIdempotencyKey = (params: SpecParameter[]) =>
  params.some((p) => p.$ref === IDEMPOTENCY_REF || (p.in === 'header' && p.name?.toLowerCase() === 'idempotency-key'));

const refName = (ref: string) => ref.split('/').pop() ?? ref;

/** Top-level properties and required fields of a spec schema ($ref and allOf resolved). */
function schemaFields(spec: Spec, schema: SpecSchema | undefined, depth = 0): { properties: Set<string>; required: Set<string> } {
  const out = { properties: new Set<string>(), required: new Set<string>() };
  if (!schema || depth > 10) return out;
  const parts = schema.$ref ? [spec.components?.schemas?.[refName(schema.$ref)]] : [schema, ...(schema.allOf ?? [])];
  for (const part of parts) {
    if (!part) continue;
    if (part !== schema) {
      const inner = schemaFields(spec, part, depth + 1);
      inner.properties.forEach((p) => out.properties.add(p));
      inner.required.forEach((p) => out.required.add(p));
      continue;
    }
    Object.keys(part.properties ?? {}).forEach((p) => out.properties.add(p));
    (part.required ?? []).forEach((p) => out.required.add(p));
  }
  return out;
}

const list = (s: Iterable<string>) => [...s].sort().join(',');

/** A schema that says nothing about the body: absent, `{}`, or an object with no properties and open extras. */
const isGeneric = (s: (SpecSchema & { type?: unknown; additionalProperties?: unknown; items?: unknown; oneOf?: unknown }) | undefined) =>
  !s || (!s.$ref && !s.allOf && !s.oneOf && !s.items && !s.properties && (s.type === undefined || s.type === 'object') && (s.additionalProperties === undefined || s.additionalProperties === true));

/** C3: each 2xx response other than 204 documents its body (a real JSON schema, or a non-JSON media type). */
function responseGaps(op: SpecOperation): string[] {
  const out: string[] = [];
  for (const [code, res] of Object.entries(op.responses ?? {})) {
    if (!/^2\d\d$/.test(code) || code === '204') continue;
    const content = (res as { content?: Record<string, { schema?: SpecSchema }> } | undefined)?.content;
    if (!content || !Object.keys(content).length) {
      out.push(`${code} response documents no body`);
      continue;
    }
    if ('application/json' in content && isGeneric(content['application/json']?.schema)) out.push(`${code} response JSON schema is a generic object`);
  }
  return out;
}

/** Compares code fields with spec fields: same names, same required set. */
function fieldDrift(where: string, code: { properties: string[]; required: string[] }, spec: { properties: Set<string>; required: Set<string> }): string[] {
  const out: string[] = [];
  const codeOnly = code.properties.filter((p) => !spec.properties.has(p));
  const specOnly = [...spec.properties].filter((p) => !code.properties.includes(p));
  if (codeOnly.length) out.push(`${where} fields not documented: ${list(codeOnly)}`);
  if (specOnly.length) out.push(`${where} fields documented but not accepted: ${list(specOnly)}`);
  if (list(code.required) !== list(spec.required)) out.push(`${where} required is [${list(code.required)}], spec says [${list(spec.required)}]`);
  return out;
}

export function diffContract(routes: RouteLike[], spec: Spec): ContractDiff {
  const ops = new Map<string, { op: SpecOperation; shared: SpecParameter[] }>();
  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    const shared = (((item ?? {}) as { parameters?: SpecParameter[] }).parameters ?? []) as SpecParameter[];
    for (const [method, op] of Object.entries(item ?? {})) {
      if (HTTP_METHODS.has(method)) ops.set(`${method.toUpperCase()} ${path}`, { op: (op ?? {}) as SpecOperation, shared });
    }
  }
  const seen = new Set<string>();
  const undocumented: string[] = [];
  const permissionMismatches: string[] = [];
  const shapeMismatches: string[] = [];
  for (const r of routes) {
    const key = `${r.method.toUpperCase()} ${toSpecPath(r.path)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = ops.get(key);
    if (!entry) {
      undocumented.push(key);
      continue;
    }
    const { op, shared } = entry;
    const want = expectedPermission(r);
    if (op['x-permission'] !== want) permissionMismatches.push(`${key}  spec=${op['x-permission'] ?? '(missing)'}  code=${want}`);
    const codes = Object.keys(op.responses ?? {});
    if (r.status !== undefined && !codes.includes(String(r.status))) shapeMismatches.push(`${key}  success status ${r.status} not documented (spec has ${codes.join(', ') || 'none'})`);
    if (r.idempotent && !documentsIdempotencyKey([...(op.parameters ?? []), ...shared])) shapeMismatches.push(`${key}  @Idempotent but the Idempotency-Key header is not documented`);
    for (const problem of responseGaps(op)) shapeMismatches.push(`${key}  ${problem}`);
    if (r.body) {
      const schema = op.requestBody?.content?.['application/json']?.schema;
      if (!schema) shapeMismatches.push(`${key}  request body not documented`);
      else for (const d of fieldDrift('body', r.body, schemaFields(spec, schema))) shapeMismatches.push(`${key}  ${d}`);
    }
    if (r.query) {
      const params = [...(op.parameters ?? []), ...shared]
        .map((p) => (p.$ref ? spec.components?.parameters?.[refName(p.$ref)] : p))
        .filter((p): p is SpecParameter => p?.in === 'query' && Boolean(p.name));
      const fields = { properties: new Set(params.map((p) => p.name!)), required: new Set(params.filter((p) => p.required).map((p) => p.name!)) };
      for (const d of fieldDrift('query', r.query, fields)) shapeMismatches.push(`${key}  ${d}`);
    }
  }
  const unimplemented = [...ops.entries()].filter(([key, { op }]) => !seen.has(key) && op['x-planned'] !== true).map(([key]) => key);
  return {
    undocumented: undocumented.sort(),
    unimplemented: unimplemented.sort(),
    permissionMismatches: permissionMismatches.sort(),
    shapeMismatches: shapeMismatches.sort(),
  };
}
