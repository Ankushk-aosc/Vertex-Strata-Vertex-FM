/**
 * Response contract (BACKEND_AUDIT C3, C4 responses; plan step S12). Every 2xx JSON response the API sends during the
 * DB suite is validated against the response schema docs/07-api/OPENAPI.yaml documents for that operation and status.
 * A mismatch is collected and fails the test file at close (`assertResponseContract`), naming the operation, the
 * JSON path and what was wrong; fix the spec (then regenerate the client) or the code, never the check.
 *
 * CONTRACT_RECORD=<dir>: also append every 2xx JSON response to <dir>/<pid>.ndjson (used to draft schemas).
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

interface SpecOp {
  responses?: Record<string, { content?: Record<string, { schema?: unknown }> }>;
}
interface Spec {
  paths: Record<string, Record<string, SpecOp>>;
  components?: Record<string, unknown>;
}

let shared: { spec: Spec; ajv: Ajv2020; cache: Map<string, ValidateFunction | null> } | undefined;

function load() {
  if (shared) return shared;
  const spec = parse(readFileSync(resolve(__dirname, '../../../../docs/07-api/OPENAPI.yaml'), 'utf8')) as Spec;
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  // Refs in operations point at '#/components/...'; register the components under one id and rewrite the refs.
  ajv.addSchema({ $id: 'openapi', components: spec.components ?? {} });
  shared = { spec, ajv, cache: new Map() };
  return shared;
}

const rewriteRefs = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(rewriteRefs)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === '$ref' && typeof x === 'string' && x.startsWith('#/') ? `openapi${x}` : rewriteRefs(x)]))
      : v;

/** The validator for an operation's JSON response at `status`, or null when the spec documents no JSON schema. */
function validatorFor(method: string, specPath: string, status: number): ValidateFunction | null {
  const { spec, ajv, cache } = load();
  const key = `${method} ${specPath} ${status}`;
  if (cache.has(key)) return cache.get(key)!;
  const schema = spec.paths[specPath]?.[method.toLowerCase()]?.responses?.[String(status)]?.content?.['application/json']?.schema;
  const fn = schema ? ajv.compile(rewriteRefs(schema) as object) : null;
  cache.set(key, fn);
  return fn;
}

export interface ContractViolation {
  operation: string;
  status: number;
  problems: string[];
}

const violations: ContractViolation[] = [];

/** Adds the validating (and, with CONTRACT_RECORD, recording) hook to a test app. Call before app.init(). */
export function attachResponseContract(app: NestFastifyApplication) {
  const fastify = app.getHttpAdapter().getInstance();
  const recordDir = process.env.CONTRACT_RECORD;
  if (recordDir) mkdirSync(recordDir, { recursive: true });
  fastify.addHook('onSend', async (request, reply, payload) => {
    const status = reply.statusCode;
    const type = String(reply.getHeader('content-type') ?? '');
    const route = request.routeOptions?.url;
    if (status < 200 || status >= 300 || !type.includes('application/json') || typeof payload !== 'string' || !route?.startsWith('/api/v1/')) return payload;
    const specPath = route.slice('/api/v1'.length).replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    let body: unknown;
    try {
      body = JSON.parse(payload);
    } catch {
      violations.push({ operation: `${request.method} ${specPath}`, status, problems: ['response is not valid JSON'] });
      return payload;
    }
    if (recordDir) appendFileSync(join(recordDir, `${process.pid}.ndjson`), `${JSON.stringify({ method: request.method, path: specPath, status, body })}\n`);
    let validate: ValidateFunction | null;
    try {
      validate = validatorFor(request.method, specPath, status);
    } catch (e) {
      // A schema Ajv cannot compile is a spec defect: report it, never break the response under test.
      violations.push({ operation: `${request.method} ${specPath}`, status, problems: [`schema does not compile: ${(e as Error).message}`] });
      return payload;
    }
    if (!validate) {
      violations.push({ operation: `${request.method} ${specPath}`, status, problems: [`no application/json schema documented for ${status}`] });
    } else if (!validate(body)) {
      violations.push({
        operation: `${request.method} ${specPath}`,
        status,
        problems: (validate.errors ?? []).slice(0, 8).map((e) => `${e.instancePath || '/'} ${e.message}${e.params && 'additionalProperty' in e.params ? ` (${String(e.params.additionalProperty)})` : ''}`),
      });
    }
    return payload;
  });
}

/** Throws (failing the file) if any response broke the documented contract; each operation is reported once. */
export function assertResponseContract() {
  if (!violations.length) return;
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const v of violations.splice(0)) {
    const key = `${v.operation} ${v.status} ${v.problems.join('|')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`${v.operation} ${v.status}: ${v.problems.join('; ')}`);
  }
  throw new Error(`Responses do not match docs/07-api/OPENAPI.yaml (BACKEND_AUDIT C3):\n${lines.join('\n')}`);
}
