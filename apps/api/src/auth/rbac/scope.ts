/**
 * Record-level scope (VX-007; docs/04-shared-platform/RBAC.md "Row filtering for lists uses scope predicates generated
 * by the policy module (scopeFilter(user, 'fm.workorder.read'))"; IMPLEMENTATION_GUIDE.md "RBAC scope predicates").
 *
 * scopeOf(principal, permission) collapses the principal's assignments that grant the permission into what they reach:
 *   - full / read access with tenant scope ⇒ everything in the tenant;
 *   - scheme / lot / region / property / client / supplier scope ⇒ those ids (tenant ⊇ scheme ⊇ lot; region ⊇ property);
 *   - "own" access (e.g. owner on strata.lot.read, strata.ledger.read) ⇒ the lots the user currently owns, resolved in
 *     SQL through their contact record — never from the token;
 *   - R(scheme) grants of portal roles (catalog note "scheme…": owner / occupier / committee_member) on a tenant-wide
 *     assignment ⇒ only the user's own schemes, resolved in SQL (BRD SF-14): an owner's schemes are those of the lots
 *     they currently own, an occupier's those of the lots they currently occupy, a committee member's those where they
 *     hold a current committee membership. A scheme- or lot-scoped assignment keeps its own scope;
 *   - fm_client on a tenant-wide assignment ⇒ nothing (INFERRED, not signed off): RBAC.md gives it R(scope), its own
 *     client or property, and a user belongs to a client only through an assignment scoped to it.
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
  /** R(scheme) for a tenant-wide portal assignment (SF-14): the user's own schemes, by how they belong to them. */
  memberSchemes?: { userId: string; via: MemberVia[] };
}

export type MemberVia = 'owner' | 'occupier' | 'committee';

/** A tenant-wide assignment of this role reaches no record: its scope is the client or property it is scoped to. */
export const TENANT_WIDE_NONE = 'fm_client';

/** Portal roles whose "scheme" reads are limited to the user's own schemes, and how a scheme becomes theirs. */
const MEMBER_VIA: Record<string, MemberVia> = { owner: 'owner', occupier: 'occupier', committee_member: 'committee' };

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
    const g = (GRANTS as Record<string, Partial<Record<string, { access: string; note?: string | null }>>>)[a.role]?.[permission];
    if (!g) continue;
    if (g.access === 'own') {
      if (a.scopeType === 'lot' && a.scopeId) s.lotIds.push(a.scopeId);
      else s.ownLotsOf = principal.actorId;
      continue;
    }
    // full, read and acl: the assignment's scope decides (acl rows are checked by the owning service, e.g. documents).
    switch (a.scopeType) {
      case 'tenant': {
        if (a.role === TENANT_WIDE_NONE) break;
        const via = MEMBER_VIA[a.role];
        if (via && g.note?.startsWith('scheme')) {
          s.memberSchemes ??= { userId: principal.actorId, via: [] };
          if (!s.memberSchemes.via.includes(via)) s.memberSchemes.via.push(via);
        } else s.all = true;
        break;
      }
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

const today = sql`current_date`;
const memberSchemesSql = (m: NonNullable<Scope['memberSchemes']>) => {
  const parts = m.via.map((via) => {
    if (via === 'owner') return sql`SELECT l.scheme_id FROM strata.lots l WHERE l.id IN ${ownLotsSql(m.userId)}`;
    if (via === 'occupier')
      return sql`SELECT l.scheme_id FROM strata.occupancies o JOIN platform.contacts c ON c.id = o.contact_id JOIN strata.lots l ON l.id = o.lot_id
        WHERE c.user_id = ${m.userId} AND c.deleted_at IS NULL AND o.valid_from <= ${today} AND (o.valid_to IS NULL OR o.valid_to >= ${today})`;
    return sql`SELECT cm.scheme_id FROM strata.committee_memberships cm JOIN platform.contacts c ON c.id = cm.contact_id
      WHERE c.user_id = ${m.userId} AND c.deleted_at IS NULL AND cm.valid_from <= ${today} AND (cm.valid_to IS NULL OR cm.valid_to >= ${today})`;
  });
  return sql`(${sql.join(parts, sql` UNION `)})`;
};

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
  if (scope.memberSchemes?.via.length) {
    const schemes = memberSchemesSql(scope.memberSchemes);
    if (cols.scheme) ors.push(sql<SqlBool>`${ref(cols.scheme)} IN ${schemes}`);
    else if (cols.lot) ors.push(sql<SqlBool>`${ref(cols.lot)} IN (SELECT l.id FROM strata.lots l WHERE l.scheme_id IN ${schemes})`);
  }
  if (cols.region && scope.regionIds.length) ors.push(eb(ref(cols.region), 'in', scope.regionIds));
  if (cols.property && scope.propertyIds.length) ors.push(eb(ref(cols.property), 'in', scope.propertyIds));
  if (cols.client && scope.clientIds.length) ors.push(eb(ref(cols.client), 'in', scope.clientIds));
  if (cols.supplier && scope.supplierIds.length) ors.push(eb(ref(cols.supplier), 'in', scope.supplierIds));
  return ors.length ? eb.or(ors) : sql<SqlBool>`false`;
}
