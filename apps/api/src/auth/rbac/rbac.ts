import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { Errors } from '../../core/errors';
import type { Principal, RoleGrant } from '../../core/request-context';
import { IS_PUBLIC } from '../public.decorator';
import { type Access, GRANTS, PERMISSIONS, type PermissionKey, type Role } from './catalog.generated';

/**
 * RBAC (docs/04-shared-platform/RBAC.md, docs/07-api/AUTHORIZATION.md):
 *  1. Route level — @Permission('module.resource.action') on every route; PermissionGuard checks the caller holds a
 *     role granting it anywhere in the tenant. Failures are 403 FORBIDDEN.
 *  2. Resource level — services call can(principal, permission, resource) with the resource's scope keys; out-of-scope
 *     resources are reported as 404 by the service (no enumeration).
 * Grants marked "R" (read only) in the matrix, and every grant of the read-only auditor role, never satisfy an unsafe
 * HTTP method (RBAC-N09).
 */

export const PERMISSION = 'vertex:permission';
/** Any signed-in user (API catalogue permission "authenticated", e.g. GET /me). */
export const AUTHENTICATED = 'authenticated' as const;
export type RoutePermission = PermissionKey | typeof AUTHENTICATED;

export const Permission = (permission: RoutePermission) => SetMetadata(PERMISSION, permission);
const PERMISSION_READ_GATE = 'vertex:permission-read-gate';
/**
 * The route only needs `permission` at any access level, even on POST: the handler checks the write permission that
 * the request actually needs (e.g. a work-order transition: execute, verify or manage per target state). Without this,
 * the guard treats every POST as a write and refuses a role whose route-level grant is read-only (fm_client holds
 * fm.workorder.read at "read" but fm.workorder.verify at "full").
 */
export const PermissionCheckedInHandler = (permission: PermissionKey) => (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
  SetMetadata(PERMISSION, permission)(target, key as string, descriptor as PropertyDescriptor);
  SetMetadata(PERMISSION_READ_GATE, true)(target, key as string, descriptor as PropertyDescriptor);
};

const READ_ONLY_ROLES: ReadonlySet<string> = new Set(['auditor']); // docs/01-product/PERSONAS.md: "auditor (read-only)"
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface ResourceScope {
  schemeId?: string;
  lotId?: string;
  regionId?: string;
  propertyId?: string;
  supplierId?: string;
  clientId?: string;
}

export interface Decision {
  allowed: boolean;
  /** The broadest access that matched (services enforce "own" and "acl" against the record). */
  access?: Access;
  note?: string | null;
}

function grantFor(role: string, permission: PermissionKey) {
  return (GRANTS as Record<string, Partial<Record<PermissionKey, { access: Access; note: string | null }>>>)[role]?.[permission];
}

/** Does a role assignment's scope contain the resource? tenant ⊇ everything; scheme ⊇ its lots; region ⊇ its properties. */
export function scopeContains(assignment: RoleGrant, resource: ResourceScope = {}): boolean {
  switch (assignment.scopeType) {
    case 'tenant':
      return true;
    case 'scheme':
      return resource.schemeId !== undefined && resource.schemeId === assignment.scopeId;
    case 'lot':
      return resource.lotId !== undefined && resource.lotId === assignment.scopeId;
    case 'region':
      return resource.regionId !== undefined && resource.regionId === assignment.scopeId;
    case 'property':
      return resource.propertyId !== undefined && resource.propertyId === assignment.scopeId;
    case 'supplier':
      return resource.supplierId !== undefined && resource.supplierId === assignment.scopeId;
    case 'client':
      return resource.clientId !== undefined && resource.clientId === assignment.scopeId;
    default:
      return false;
  }
}

const RANK: Record<Access, number> = { full: 3, acl: 2, own: 1, read: 0 };

/**
 * API clients (service principals) hold OAuth scopes, not roles (docs/07-api/OPENAPI.yaml `clientCredentials`).
 * This is the closed list of what each scope allows; a scope not listed here grants nothing. Only scopes with a
 * built endpoint are listed (strata.read and strata.voting:write have none yet).
 */
export const CLIENT_SCOPE_PERMISSIONS: Readonly<Record<string, readonly PermissionKey[]>> = {
  'fm.requests:write': ['fm.request.create'],
};

/** Does a service principal's granted scope set include `permission`? */
export function clientGrants(principal: Principal, permission: PermissionKey): boolean {
  return (principal.clientScopes ?? []).some((s) => CLIENT_SCOPE_PERMISSIONS[s]?.includes(permission) ?? false);
}

/**
 * can(principal, permission, resource?, write?): is there a role assignment that grants `permission`
 * and whose scope contains `resource`? Without a resource, any assignment in the tenant counts (route-level check).
 * A service principal is allowed only by its client scopes, limited to its properties when it has a property list.
 */
export function can(principal: Principal | undefined, permission: PermissionKey, resource?: ResourceScope, write = false): Decision {
  if (principal?.actorType === 'service') {
    if (!clientGrants(principal, permission)) return { allowed: false };
    const props = principal.clientPropertyIds;
    if (resource && props && !(resource.propertyId !== undefined && props.includes(resource.propertyId))) return { allowed: false };
    return { allowed: true, access: 'full', note: null };
  }
  let best: Decision = { allowed: false };
  for (const a of principal?.roles ?? []) {
    const g = grantFor(a.role, permission);
    if (!g) continue;
    if (write && (g.access === 'read' || READ_ONLY_ROLES.has(a.role))) continue;
    if (resource && !scopeContains(a, resource)) continue;
    if (!best.allowed || RANK[g.access] > RANK[best.access ?? 'read']) best = { allowed: true, access: g.access, note: g.note };
  }
  return best;
}

/** Roles that act above a single tenant. Never granted through a tenant's own invite or role flows. */
export const PLATFORM_ROLES: ReadonlySet<string> = new Set(['platform_admin']);

/**
 * canGrant(principal, role): may this user give someone `role` in the current tenant (invites, role changes)?
 * Tenant user administration is the tenant admin's job (docs/04-shared-platform/RBAC.md), so a user holding
 * platform.user.manage at tenant scope may grant any tenant role. Platform roles act across tenants and are never
 * grantable from inside one (docs/14-traceability/BACKEND_AUDIT.md S1); unknown roles are refused.
 */
export function canGrant(principal: Principal | undefined, role: string): boolean {
  if (!principal || principal.actorType !== 'user' || PLATFORM_ROLES.has(role) || !isKnownRole(role)) return false;
  return (principal.roles ?? []).some((a) => a.scopeType === 'tenant' && !READ_ONLY_ROLES.has(a.role) && grantFor(a.role, 'platform.user.manage')?.access === 'full');
}

/** Every permission the principal holds somewhere in the tenant (for GET /me and role-aware menus). */
export function permissionsOf(roles: RoleGrant[]): PermissionKey[] {
  const out = new Set<PermissionKey>();
  for (const r of roles) for (const p of PERMISSIONS) if (grantFor(r.role, p)) out.add(p);
  return PERMISSIONS.filter((p) => out.has(p));
}

export const isKnownRole = (r: string): r is Role => Object.hasOwn(GRANTS, r);

/** Global guard after AuthGuard. Fails closed: a non-public route without @Permission is refused (and caught in CI). */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const permission = this.reflector.getAllAndOverride<RoutePermission | undefined>(PERMISSION, targets);
    if (!permission) throw Errors.forbidden('This route has no permission declared');
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    if (!req.principal) throw Errors.unauthenticated();
    if (permission === AUTHENTICATED) return true;
    const readGate = this.reflector.getAllAndOverride<boolean>(PERMISSION_READ_GATE, targets) === true;
    const write = !readGate && !SAFE_METHODS.has(req.method.toUpperCase());
    if (!can(req.principal, permission, undefined, write).allowed) throw Errors.forbidden();
    return true;
  }
}
