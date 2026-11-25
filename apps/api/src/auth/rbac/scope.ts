/**
 * Record-level scope (VX-007; docs/04-shared-platform/RBAC.md "Row filtering for lists uses scope predicates generated
 * by the policy module (scopeFilter(user, 'fm.workorder.read'))"; IMPLEMENTATION_GUIDE.md "RBAC scope predicates").
 *
 * scopeOf(principal, permission) collapses the principal's assignments that grant the permission into what they reach:
 *   - full / read access with tenant scope ⇒ everything in the tenant;
 *   - scheme / lot / region / property / client / supplier scope ⇒ those ids (tenant ⊇ scheme ⊇ lot; region ⊇ property);
 *   - "own" access (e.g. owner on strata.lot.read, strata.ledger.read) ⇒ the lots the user currently owns, resolved in
 *     SQL through their contact record — never from the token.
 * scopeWhere() turns that into a predicate over the caller's query columns. Out of scope rows are simply absent, so
 * by-id loads return 404 (no enumeration). Calls without a principal (worker, internal services) are not filtered.
 */
import { type Expression, type ExpressionBuilder, type SqlBool, sql } from 'kysely';
import type { Principal } from '../../core/request-context';
import { GRANTS, type PermissionKey } from './catalog.generated';
import { clientGrants } from './rbac';

export interface Scope {
  all: boolean;
  schemeIds: string[];
  lotIds: string[];
  regionIds: string[];
  propertyIds: string[];
  clientIds: string[];
  supplierIds: string[];
  /** The caller's own lots (current ownership through a contact linked to the user). */
  ownLotsOf?: string;
}

const NONE: Scope = { all: false, schemeIds: [], lotIds: [], regionIds: [], propertyIds: [], clientIds: [], supplierIds: [] };

export function scopeOf(principal: Principal | undefined, permission: PermissionKey): Scope {
  if (!principal) return { ...NONE, all: true };
  const s: Scope = { ...NONE, schemeIds: [], lotIds: [], regionIds: [], propertyIds: [], clientIds: [], supplierIds: [] };
  if (principal.actorType === 'service') {
    // API clients: their client scopes decide, limited to their property list when they have one (RBAC.md, ADR-016).
    if (!clientGrants(principal, permission)) return s;
    if (!principal.clientPropertyIds) return { ...s, all: true };
    return { ...s, propertyIds: [...principal.clientPropertyIds] };
  }
  for (const a of principal.roles ?? []) {
    const g = (GRANTS as Record<string, Partial<Record<string, { access: string }>>>)[a.role]?.[permission];
    if (!g) continue;
    if (g.access === 'own') {
      if (a.scopeType === 'lot' && a.scopeId) s.lotIds.push(a.scopeId);
      else s.ownLotsOf = principal.actorId;
      continue;
    }
    // full, read and acl: the assignment's scope decides (acl rows are checked by the owning service, e.g. documents).
    switch (a.scopeType) {
      case 'tenant':
        s.all = true;
        break;
      case 'scheme':
        if (a.scopeId) s.schemeIds.push(a.scopeId);
        break;
      case 'lot':
        if (a.scopeId) s.lotIds.push(a.scopeId);
        break;
      case 'region':
        if (a.scopeId) s.regionIds.push(a.scopeId);
        break;
      case 'property':
        if (a.scopeId) s.propertyIds.push(a.scopeId);
        break;
      case 'client':
        if (a.scopeId) s.clientIds.push(a.scopeId);
        break;
      case 'supplier':
        if (a.scopeId) s.supplierIds.push(a.scopeId);
        break;
    }
  }
  return s;
}

/** Column references of the row being filtered; give whichever the resource has. */
export interface ScopeColumns {
  /** The scheme the row belongs to (a scheme's own id, or lots.scheme_id). */
  scheme?: string;
  /** The lot the row belongs to. */
  lot?: string;
  region?: string;
  property?: string;
  client?: string;
  supplier?: string;
}

const ownLotsSql = (userId: string) => sql`(
  SELECT o.lot_id FROM strata.ownerships o JOIN platform.contacts c ON c.id = o.contact_id
  WHERE c.user_id = ${userId} AND c.deleted_at IS NULL AND o.valid_from <= current_date AND (o.valid_to IS NULL OR o.valid_to >= current_date))`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function scopeWhere(eb: ExpressionBuilder<any, any>, scope: Scope, cols: ScopeColumns): Expression<SqlBool> {
  if (scope.all) return sql<SqlBool>`true`;
  const ors: Expression<SqlBool>[] = [];
  const ref = (c: string) => sql.ref(c);
  if (cols.scheme && scope.schemeIds.length) ors.push(eb(ref(cols.scheme), 'in', scope.schemeIds));
  if (cols.lot && scope.lotIds.length) ors.push(eb(ref(cols.lot), 'in', scope.lotIds));
  if (cols.lot && scope.ownLotsOf) ors.push(sql<SqlBool>`${ref(cols.lot)} IN ${ownLotsSql(scope.ownLotsOf)}`);
  // A scheme row is reachable through any lot of it the caller reaches (owner R(scheme)).
  if (cols.scheme && !cols.lot && (scope.lotIds.length || scope.ownLotsOf)) {
    const lotFilter = scope.ownLotsOf
      ? sql`(l.id IN ${ownLotsSql(scope.ownLotsOf)}${scope.lotIds.length ? sql` OR l.id = ANY(${scope.lotIds}::uuid[])` : sql``})`
      : sql`l.id = ANY(${scope.lotIds}::uuid[])`;
    ors.push(sql<SqlBool>`EXISTS (SELECT 1 FROM strata.lots l WHERE l.scheme_id = ${ref(cols.scheme)} AND ${lotFilter})`);
  }
  if (cols.region && scope.regionIds.length) ors.push(eb(ref(cols.region), 'in', scope.regionIds));
  if (cols.property && scope.propertyIds.length) ors.push(eb(ref(cols.property), 'in', scope.propertyIds));
  if (cols.client && scope.clientIds.length) ors.push(eb(ref(cols.client), 'in', scope.clientIds));
  if (cols.supplier && scope.supplierIds.length) ors.push(eb(ref(cols.supplier), 'in', scope.supplierIds));
  return ors.length ? eb.or(ors) : sql<SqlBool>`false`;
}
