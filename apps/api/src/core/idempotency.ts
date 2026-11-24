import { createHash } from 'node:crypto';
import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  RequestMethod,
  SetMetadata,
} from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { defaultIfEmpty, from, lastValueFrom, type Observable } from 'rxjs';
import { TenantTransaction } from './database';
import { AppError, Errors } from './errors';

/**
 * Idempotency-Key support (docs/07-api/IDEMPOTENCY.md).
 *
 *  - Key scoped by (tenant, actor, key) in platform.idempotency_keys, with a SHA-256 of method + path + canonical body.
 *  - The key row is claimed inside the same tenant transaction as the handler's writes and the response is
 *    stored before commit, so "one write" and "one stored response" are atomic. If the handler fails, the
 *    transaction rolls back, the claim disappears and the client may retry with the same key.
 *  - Replay with the same hash returns the stored status and body with `Idempotent-Replayed: true`.
 *  - Same key, different hash: 409 IDEMPOTENCY_KEY_REUSED.
 *  - A duplicate that arrives while the first is still running waits briefly for the row lock, then gets
 *    409 REQUEST_IN_PROGRESS with Retry-After: 1 (or the replay, if the first finished meanwhile).
 *  - Keys expire after ttlHours (24 h default; 168 h for payments); an expired key is reclaimed.
 */

export const IDEMPOTENT = 'vertex:idempotent';
export const REPLAY_HEADER = 'Idempotent-Replayed';
const IN_PROGRESS_WAIT = '250ms';

export interface IdempotentOptions {
  ttlHours?: number;
}

/** Marks a route as requiring Idempotency-Key (money operations, votes, batch submits, ...). */
export const Idempotent = (options: IdempotentOptions = {}) => SetMetadata(IDEMPOTENT, { ttlHours: 24, ...options });

/** Stable JSON: object keys sorted recursively, so {"a":1,"b":2} and {"b":2,"a":1} hash the same. */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function requestHash(method: string, path: string, body: unknown): string {
  return createHash('sha256').update(`${method.toUpperCase()}\n${path}\n${canonicalJson(body)}`).digest('hex');
}

interface StoredKey {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantTx: TenantTransaction,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const options = this.reflector.get<Required<IdempotentOptions> | undefined>(IDEMPOTENT, context.getHandler());
    if (!options) return next.handle();

    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const reply = context.switchToHttp().getResponse<FastifyReply>();
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || key.length < 8 || key.length > 128) {
      throw Errors.malformed('The Idempotency-Key header is required (8 to 128 characters)', [
        { path: '/headers/idempotency-key', code: 'REQUIRED', message: 'must be 8 to 128 characters' },
      ]);
    }
    const principal = req.principal;
    if (!principal) throw Errors.unauthenticated();

    const path = req.url;
    const hash = requestHash(req.method, path, req.body);
    const status = successStatus(context);

    return from(
      this.tenantTx.run(async (tx) => {
        // Claim the key, or reclaim it if expired. A concurrent in-flight claim holds the row lock,
        // so wait only briefly for it rather than blocking a pool connection.
        await sql`SELECT set_config('lock_timeout', ${IN_PROGRESS_WAIT}, true)`.execute(tx);
        let claimed: boolean;
        try {
          const result = await sql`
            INSERT INTO platform.idempotency_keys (tenant_id, key, actor_id, method, path, request_hash)
            VALUES (${principal.tenantId}, ${key}, ${principal.actorId}, ${req.method}, ${path}, ${hash})
            ON CONFLICT (tenant_id, actor_id, key) DO UPDATE
              SET method = EXCLUDED.method, path = EXCLUDED.path, request_hash = EXCLUDED.request_hash,
                  response_status = NULL, response_body = NULL, created_at = now()
              WHERE platform.idempotency_keys.created_at < now() - make_interval(hours => ${options.ttlHours})
            RETURNING 1`.execute(tx);
          claimed = result.rows.length === 1;
        } catch (err) {
          if ((err as { code?: string }).code === '55P03') throw inProgress();
          throw err;
        }
        await sql`SELECT set_config('lock_timeout', '0', true)`.execute(tx);

        if (!claimed) {
          const existing = await sql<StoredKey>`
            SELECT request_hash, response_status, response_body FROM platform.idempotency_keys
            WHERE tenant_id = ${principal.tenantId} AND actor_id = ${principal.actorId} AND key = ${key}`.execute(tx);
          const row = existing.rows[0];
          if (!row) throw inProgress();
          if (row.request_hash !== hash) {
            throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', {
              detail: 'This Idempotency-Key was already used with a different request',
            });
          }
          if (row.response_status === null) throw inProgress();
          return { replayed: true, status: row.response_status, body: row.response_body };
        }

        const body = await lastValueFrom(next.handle().pipe(defaultIfEmpty(undefined)));
        await sql`
          UPDATE platform.idempotency_keys
          SET response_status = ${status}, response_body = ${JSON.stringify(body ?? null)}::jsonb
          WHERE tenant_id = ${principal.tenantId} AND actor_id = ${principal.actorId} AND key = ${key}`.execute(tx);
        return { replayed: false, status, body };
      }).then((outcome) => {
        if (outcome.replayed) reply.header(REPLAY_HEADER, 'true');
        reply.status(outcome.status);
        return outcome.body;
      }),
    );
  }
}

function inProgress(): AppError {
  return new AppError(409, 'REQUEST_IN_PROGRESS', {
    detail: 'A request with this Idempotency-Key is still being processed',
    retryAfter: 1,
  });
}

/** The status Nest will send for this route: @HttpCode() if set, else 201 for POST and 200 otherwise. */
function successStatus(context: ExecutionContext): number {
  const handler = context.getHandler();
  const explicit = Reflect.getMetadata(HTTP_CODE_METADATA, handler) as number | undefined;
  if (explicit) return explicit;
  const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
  return method === RequestMethod.POST ? HttpStatus.CREATED : HttpStatus.OK;
}
