import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes, randomUUID } from 'node:crypto';
import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Kysely, Transaction } from 'kysely';
import { Observable } from 'rxjs';

/**
 * Who is calling, resolved server-side. The AuthGuard (VX-004) sets request.principal from the verified JWT
 * (`tid` claim -> tenantId, `sub` -> actorId). Nothing in VX-003 trusts a client-supplied tenant.
 */
export interface Principal {
  tenantId: string;
  actorId: string;
  actorType: 'user' | 'portal_user' | 'service';
  /** Identity-provider subject (Keycloak user id) the principal was resolved from. */
  subject?: string;
  /** Set for users: the active membership in tenantId. */
  membershipId?: string;
  /** Role assignments loaded server-side for this tenant (never trusted from the token, ADR-016). */
  roles?: RoleGrant[];
  /** Products the tenant licenses (platform.tenants.products), loaded server-side with the membership. */
  products?: string[];
  /** Service principals (API clients): OAuth scopes granted in platform.api_clients.scopes (never from the token). */
  clientScopes?: string[];
  /** Service principals: the properties the client is limited to (platform.api_clients.scope_property_ids); null = all. */
  clientPropertyIds?: string[] | null;
  /** True when the current token carries MFA evidence of any age (amr/acr): the staff baseline (P0-05). */
  mfa?: boolean;
  /**
   * True when the current token satisfies step-up: MFA evidence with auth_time within 15 minutes, or for an SSO token
   * a sign-in at the identity provider within 15 minutes (P0-05, INFERRED for SSO).
   */
  mfaVerified?: boolean;
  /** True when the current token came from a federated SSO identity provider. */
  isSso?: boolean;
}

export interface RoleGrant {
  role: string;
  scopeType: string;
  scopeId: string | null;
  approvalLimitCents: number | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    traceId: string;
    principal?: Principal;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = Kysely<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Tx = Transaction<any>;

export interface RequestContext {
  requestId?: string;
  traceId?: string;
  principal?: Principal;
  /** The open tenant transaction, if any (set by TenantTransaction.run). */
  tx?: Tx;
  txTenantId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext | undefined {
  return requestContext.getStore();
}

/**
 * Makes the request's ids and principal available to services through AsyncLocalStorage.
 * Runs after guards, so the principal set by the AuthGuard is already on the request.
 */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const store: RequestContext = { requestId: req.id, traceId: req.traceId, principal: req.principal };
    return new Observable((subscriber) => requestContext.run(store, () => next.handle().subscribe(subscriber)));
  }
}

const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const TRACEPARENT = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/;

/** X-Request-Id is accepted when well-formed (correlation only, never trusted for anything else), else generated. */
export function resolveRequestId(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  return value && REQUEST_ID.test(value) ? value : randomUUID();
}

/** W3C traceparent trace-id when present and valid, else a fresh 32-hex trace id. */
export function resolveTraceId(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  const match = value ? TRACEPARENT.exec(value.trim().toLowerCase()) : null;
  const traceId = match?.[1];
  if (traceId && traceId !== '0'.repeat(32)) return traceId;
  return randomBytes(16).toString('hex');
}
