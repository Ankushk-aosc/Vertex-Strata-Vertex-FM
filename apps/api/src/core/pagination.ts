import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { type SelectQueryBuilder, sql } from 'kysely';
import { Errors } from './errors';
import { type ListQuery, cast } from './list-query';
import type { Tx } from './request-context';

/**
 * Keyset pagination (docs/07-api/PAGINATION.md).
 * Cursor = base64url(JSON {v: sort values of the last row, h: hash of filters+sort}) + "." + HMAC-SHA256.
 * A cursor that was edited, signed with another key, or replayed against different filters/sort
 * is rejected with 400 INVALID_CURSOR.
 */

export interface Page<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
  total?: number | '10000+';
}

interface CursorPayload {
  v: string[];
  h: string;
}

export const TOTAL_CAP = 10_000;
const MAX_CURSOR_LENGTH = 2048;

/** Binds a cursor to one query shape, so it cannot be replayed with other filters or another sort. */
export function queryHash(list: ListQuery): string {
  const shape = { f: list.filters, s: list.sort.map((k) => `${k.dir === 'desc' ? '-' : ''}${k.field}`), q: list.q ?? null };
  return createHash('sha256').update(JSON.stringify(shape)).digest('base64url').slice(0, 22);
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function encodeCursor(payload: CursorPayload, secret: string): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${data}.${sign(data, secret)}`;
}

export function decodeCursor(cursor: string, secret: string, list: ListQuery): string[] {
  if (cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) throw Errors.invalidCursor();
  const [data, mac, extra] = cursor.split('.');
  if (!data || !mac || extra !== undefined) throw Errors.invalidCursor();
  const expected = Buffer.from(sign(data, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw Errors.invalidCursor();

  let payload: CursorPayload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as CursorPayload;
  } catch {
    throw Errors.invalidCursor();
  }
  const valid =
    payload &&
    payload.h === queryHash(list) &&
    Array.isArray(payload.v) &&
    payload.v.length === list.sort.length &&
    payload.v.every((x) => typeof x === 'string');
  if (!valid) throw Errors.invalidCursor();
  return payload.v;
}

/**
 * Runs one page of a filtered, scoped query. The query builder must already contain every
 * tenant/scope/filter condition; this adds the keyset condition, ordering and limit.
 * Sort values are read and compared as text cast back to the column type, so timestamps keep
 * their microseconds and no row is skipped or repeated at a page boundary.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function listPage<T extends Record<string, unknown>>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  qb: SelectQueryBuilder<any, any, any>,
  list: ListQuery,
  options: { secret: string; tx: Tx },
): Promise<Page<T>> {
  const keys = list.sort;
  let query = qb;

  if (list.cursor !== undefined) {
    const values = decodeCursor(list.cursor, options.secret, list);
    query = query.where((eb) =>
      eb.or(
        keys.map((key, i) =>
          eb.and([
            ...keys.slice(0, i).map((prev, j) => eb(sql.ref(prev.column), '=', cast(values[j], prev.type))),
            eb(sql.ref(key.column), key.dir === 'asc' ? '>' : '<', cast(values[i], key.type)),
          ]),
        ),
      ),
    );
  }

  for (const [i, key] of keys.entries()) {
    query = query.select(sql<string>`${sql.ref(key.column)}::text`.as(`__k${i}`)).orderBy(sql.ref(key.column), key.dir);
  }

  const rows = (await query.limit(list.limit + 1).execute()) as Record<string, unknown>[];
  const hasMore = rows.length > list.limit;
  const pageRows = hasMore ? rows.slice(0, list.limit) : rows;
  const last = pageRows.at(-1);
  const nextCursor =
    hasMore && last
      ? encodeCursor({ v: keys.map((_, i) => String(last[`__k${i}`])), h: queryHash(list) }, options.secret)
      : null;

  const data = pageRows.map((row) => {
    const copy = { ...row };
    keys.forEach((_, i) => delete copy[`__k${i}`]);
    return copy as T;
  });

  const page: Page<T> = { data, nextCursor, hasMore };
  if (list.includeTotal) page.total = await cappedCount(qb, options.tx);
  return page;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function cappedCount(qb: SelectQueryBuilder<any, any, any>, tx: Tx): Promise<number | '10000+'> {
  const capped = qb.clearSelect().clearOrderBy().select(sql<number>`1`.as('one')).limit(TOTAL_CAP + 1);
  const row = await tx
    .selectFrom(capped.as('capped'))
    .select(sql<number>`count(*)::int`.as('n'))
    .executeTakeFirstOrThrow();
  return row.n > TOTAL_CAP ? '10000+' : row.n;
}
