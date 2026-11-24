import { type SelectQueryBuilder, sql } from 'kysely';
import { Errors, type FieldError } from './errors';

/**
 * List query parsing (docs/07-api/FILTERING.md, PAGINATION.md).
 * Every list endpoint declares a ListSpec; anything not declared is rejected, so a typo can never
 * silently widen or change a query. Filters only ever add AND conditions to the caller's scoped query.
 */

/** Postgres types allowed in casts. Only these strings are ever interpolated into SQL (via sql.raw). */
export type FieldType = 'text' | 'uuid' | 'int' | 'bigint' | 'numeric' | 'date' | 'timestamptz' | 'bool';
export type FilterOp = 'eq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte';

export interface FieldSpec {
  /** SQL column reference, e.g. "created_at" or "s.created_at". Server-defined, never from the client. */
  column: string;
  type: FieldType;
}

export interface FilterSpec extends FieldSpec {
  ops?: readonly FilterOp[];
}

export interface ListSpec {
  filters: Record<string, FilterSpec>;
  /** Sortable fields must be NOT NULL columns (keyset pagination cannot order NULLs stably). */
  sortable: Record<string, FieldSpec>;
  /** e.g. "-createdAt"; the id tie-breaker is always appended. */
  defaultSort: string;
  /** Tie-breaker column; defaults to "id" (uuid). */
  id?: FieldSpec;
  /** Enables ?q= when set. */
  search?: boolean;
}

export interface ParsedFilter {
  field: string;
  op: FilterOp;
  value: unknown;
}

export interface SortKey {
  field: string;
  dir: 'asc' | 'desc';
  column: string;
  type: FieldType;
}

export interface ListQuery {
  filters: ParsedFilter[];
  sort: SortKey[];
  limit: number;
  cursor?: string;
  includeTotal: boolean;
  q?: string;
}

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

const RESERVED = new Set(['limit', 'cursor', 'sort', 'include']);
const KEY = /^([A-Za-z][A-Za-z0-9]*)(?:\[(eq|in|gt|gte|lt|lte)\])?$/;
const RANGE_TYPES: ReadonlySet<FieldType> = new Set(['int', 'bigint', 'numeric', 'date', 'timestamptz']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function defaultOps(type: FieldType): readonly FilterOp[] {
  if (type === 'bool') return ['eq'];
  return RANGE_TYPES.has(type) ? ['eq', 'in', 'gt', 'gte', 'lt', 'lte'] : ['eq', 'in'];
}

/** Own-property lookup, so "constructor" or "__proto__" can never resolve to a spec entry. */
function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function one(raw: unknown): string {
  return Array.isArray(raw) ? raw.map(String).join(',') : String(raw ?? '');
}

/** Converts one query value to the field's type, or returns an error message. */
function convert(type: FieldType, raw: string): { value: unknown } | { error: string } {
  switch (type) {
    case 'text':
      return raw.length <= 200 ? { value: raw } : { error: 'is too long' };
    case 'uuid':
      return UUID.test(raw) ? { value: raw.toLowerCase() } : { error: 'must be a UUID' };
    case 'int':
    case 'bigint':
      return /^-?\d{1,18}$/.test(raw) ? { value: raw } : { error: 'must be an integer' };
    case 'numeric':
      return /^-?\d{1,18}(\.\d{1,6})?$/.test(raw) ? { value: raw } : { error: 'must be a number' };
    case 'date':
      return DATE.test(raw) && !Number.isNaN(Date.parse(raw)) ? { value: raw } : { error: 'must be a date (YYYY-MM-DD)' };
    case 'timestamptz':
      return (DATE.test(raw) || /^\d{4}-\d{2}-\d{2}T/.test(raw)) && !Number.isNaN(Date.parse(raw))
        ? { value: raw }
        : { error: 'must be an ISO 8601 date or timestamp' };
    case 'bool':
      return raw === 'true' || raw === 'false' ? { value: raw === 'true' } : { error: 'must be true or false' };
  }
}

export function parseListQuery(query: Record<string, unknown> | undefined, spec: ListSpec): ListQuery {
  const input = query ?? {};
  const unknown: FieldError[] = [];
  const invalid: FieldError[] = [];
  const filters: ParsedFilter[] = [];

  for (const [key, raw] of Object.entries(input)) {
    if (RESERVED.has(key) || (key === 'q' && spec.search)) continue;
    const match = KEY.exec(key);
    const name = match?.[1] ?? '';
    const filter = own(spec.filters, name);
    const requestedOp = match?.[2] as FilterOp | undefined;
    const ops = filter?.ops ?? (filter ? defaultOps(filter.type) : []);
    if (!match || !filter || (requestedOp && !ops.includes(requestedOp))) {
      unknown.push({ path: `/query/${key}`, code: 'UNKNOWN_FILTER', message: 'is not a supported filter' });
      continue;
    }
    const text = one(raw);
    const op: FilterOp = requestedOp ?? (text.includes(',') && ops.includes('in') ? 'in' : 'eq');
    const parts = op === 'in' ? text.split(',').map((s) => s.trim()).filter(Boolean) : [text];
    if (parts.length === 0 || parts.length > 50) {
      invalid.push({ path: `/query/${key}`, code: 'INVALID_VALUE', message: 'must have 1 to 50 values' });
      continue;
    }
    const values: unknown[] = [];
    for (const part of parts) {
      const converted = convert(filter.type, part);
      if ('error' in converted) invalid.push({ path: `/query/${key}`, code: 'INVALID_VALUE', message: converted.error });
      else values.push(converted.value);
    }
    filters.push({ field: name, op, value: op === 'in' ? values : values[0] });
  }

  if (unknown.length > 0) throw Errors.unknownFilter(unknown);

  const limit = parseLimit(input.limit, invalid);
  const sort = parseSort(input.sort === undefined ? spec.defaultSort : one(input.sort), spec, invalid);
  const include = input.include === undefined ? [] : one(input.include).split(',').filter(Boolean);
  for (const item of include) {
    if (item !== 'total') invalid.push({ path: '/query/include', code: 'INVALID_VALUE', message: `unsupported include "${item}"` });
  }
  const q = spec.search && input.q !== undefined ? one(input.q).trim() : undefined;
  if (q !== undefined && q.length > 200) invalid.push({ path: '/query/q', code: 'INVALID_VALUE', message: 'is too long' });

  if (invalid.length > 0) throw Errors.validation(invalid);

  return {
    filters,
    sort,
    limit,
    cursor: input.cursor === undefined ? undefined : one(input.cursor),
    includeTotal: include.includes('total'),
    q: q || undefined,
  };
}

function parseLimit(raw: unknown, invalid: FieldError[]): number {
  if (raw === undefined) return DEFAULT_LIMIT;
  const text = one(raw);
  const n = Number(text);
  if (!/^\d+$/.test(text) || n < 1 || n > MAX_LIMIT) {
    invalid.push({ path: '/query/limit', code: 'INVALID_VALUE', message: `must be an integer from 1 to ${MAX_LIMIT}` });
    return DEFAULT_LIMIT;
  }
  return n;
}

function parseSort(raw: string, spec: ListSpec, invalid: FieldError[]): SortKey[] {
  const id: FieldSpec = spec.id ?? { column: 'id', type: 'uuid' };
  const keys: SortKey[] = [];
  const seen = new Set<string>();
  for (const token of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const dir = token.startsWith('-') ? 'desc' : 'asc';
    const field = token.replace(/^[-+]/, '');
    const def = field === 'id' ? id : own(spec.sortable, field);
    if (!def) {
      invalid.push({ path: '/query/sort', code: 'INVALID_VALUE', message: `"${field}" is not sortable` });
      continue;
    }
    if (seen.has(field)) continue;
    seen.add(field);
    keys.push({ field, dir, column: def.column, type: def.type });
  }
  if (!seen.has('id')) keys.push({ field: 'id', dir: 'asc', column: id.column, type: id.type });
  return keys;
}

const SQL_OPS: Record<Exclude<FilterOp, 'in'>, '=' | '>' | '>=' | '<' | '<='> = {
  eq: '=',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
};

/** Adds the parsed filters as AND conditions. Values are always bound parameters. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyFilters<QB extends SelectQueryBuilder<any, any, any>>(qb: QB, list: ListQuery, spec: ListSpec): QB {
  let out = qb;
  for (const f of list.filters) {
    const def = own(spec.filters, f.field);
    if (!def) throw new Error(`applyFilters: filter "${f.field}" is not in the spec`);
    const ref = sql.ref(def.column);
    out =
      f.op === 'in'
        ? (out.where(ref, 'in', (f.value as unknown[]).map((v) => cast(v, def.type))) as QB)
        : (out.where(ref, SQL_OPS[f.op], cast(f.value, def.type)) as QB);
  }
  return out;
}

export function cast(value: unknown, type: FieldType) {
  return sql`${value}::${sql.raw(type)}`;
}
