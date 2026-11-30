/**
 * Document authorization (BR-SH-03; COMMON_SERVICES.md "Download: API authorizes (BR-SH-03)"; DOC-01..04; BRD SF-04).
 *
 * Every link of a document is resolved to the scheme / lot / property (with its region and client) it belongs to:
 * scheme and lot directly, property directly, asset and work order through their property.
 *
 * Read (canRead):
 * - The uploader always reads their own document.
 * - Staff roles (document.read ✔ in RBAC.md, and the auditor) read within their assignment scope: tenant scope reads
 *   everything; scheme / lot scope reads documents linked to a scheme or lot in reach; property / region / client scope
 *   reads documents linked to a property in reach or to an asset or work order on one. Supplier documents are part of
 *   the tenant-wide supplier register; contact documents follow the contact reach of BRD SF-01. An unlinked document
 *   is read only by tenant-scoped staff (fails closed).
 * - "ACL" roles (committee_member, owner, occupier, fm_client): explicit document_acl rows win when present;
 *   otherwise the document's visibility applies against what it is linked to:
 *     owners → owners and committee members of the linked scheme; committee → committee members of it;
 *     lot_owner → current owners of the linked lot; client → an fm_client whose client / property scope reaches the
 *     linked property; staff → nobody.
 * - technician / contractor ("O(job)"): "contractor" documents linked to a work order assigned to them (the
 *   technician's own assignment, or one to the supplier their contractor role is scoped to), or an explicit ACL.
 *
 * Write (assertCanWrite, on upload): staff may link only to records in their reach; "own" writers (technician,
 * contractor: O(job); fm_client: O(request)) must link the document to a work order assigned to them, or for an
 * fm_client to a property / asset / work order in its reach, and may only choose visibility contractor / client or
 * staff. Out of scope ⇒ 404 on read and 422 NOT_FOUND on links, never 403 (no enumeration).
 */
import { type RawBuilder, sql } from 'kysely';
import { scopeOf, type Scope } from '../../auth/rbac/scope';
import { Errors } from '../../core/errors';
import type { Principal, Tx } from '../../core/request-context';
import { contactReach, contactReachWhere } from '../contacts/contacts.controller';

export const FULL_READ_ROLES = new Set(['platform_admin', 'tenant_admin', 'strata_manager', 'strata_accountant', 'fm_manager', 'fm_coordinator', 'auditor']);
export const WRITE_ROLES = new Set(['tenant_admin', 'strata_manager', 'strata_accountant', 'fm_manager', 'fm_coordinator']);
const JOB_ROLES = new Set(['technician', 'contractor']);

export const DEFAULT_VISIBILITY: Record<string, string> = {
  // docs/09-ai/DOCUMENT_RAG.md "Default visibility"
  by_law: 'owners',
  agenda: 'owners',
  minutes: 'owners', // AGM/EGM minutes; committee minutes must be uploaded with visibility "committee"
  insurance: 'owners',
  report: 'committee',
  plan: 'staff',
  certificate: 'staff',
  invoice: 'staff',
  photo: 'staff',
  notice: 'staff',
  other: 'staff',
};

export interface DocRow {
  id: string;
  visibility: string;
  scan_status: string;
  uploaded_by?: string | null;
}

/** One link resolved to the scheme / lot / property it belongs to. */
interface Link {
  entity_type: string;
  entity_id: string;
  scheme_id: string | null;
  lot_id: string | null;
  property_id: string | null;
  region_id: string | null;
  client_id: string | null;
}

interface Reach {
  schemesAsOwner: Set<string> | 'all';
  schemesAsCommittee: Set<string> | 'all';
  lotsOwned: Set<string>;
  contactIds: string[];
}

const resolveSql = (source: RawBuilder<unknown>) => sql<Link>`
  SELECT x.entity_type, x.entity_id,
    CASE x.entity_type WHEN 'scheme' THEN x.entity_id WHEN 'lot' THEN l.scheme_id END AS scheme_id,
    CASE x.entity_type WHEN 'lot' THEN x.entity_id END AS lot_id,
    p.id AS property_id, p.region_id, p.client_id
  FROM ${source} x
  LEFT JOIN strata.lots l ON x.entity_type = 'lot' AND l.id = x.entity_id
  LEFT JOIN fm.assets a ON x.entity_type = 'asset' AND a.id = x.entity_id
  LEFT JOIN fm.work_orders w ON x.entity_type = 'work_order' AND w.id = x.entity_id
  LEFT JOIN fm.properties p ON p.id = CASE x.entity_type WHEN 'property' THEN x.entity_id WHEN 'asset' THEN a.property_id WHEN 'work_order' THEN w.property_id END`;

/** The property-side part of a scope (property / region / client ids, or the whole tenant). */
function reachesProperty(scope: Scope, l: Link) {
  if (!l.property_id) return false;
  return scope.all || scope.propertyIds.includes(l.property_id) || (!!l.region_id && scope.regionIds.includes(l.region_id)) || (!!l.client_id && scope.clientIds.includes(l.client_id));
}

export class DocumentAccess {
  private reach?: Promise<Reach>;
  private staff?: Scope;
  private client?: Scope;

  constructor(
    private readonly tx: Tx,
    private readonly principal: Principal,
  ) {}

  get roles(): string[] {
    return (this.principal.roles ?? []).map((r) => r.role);
  }

  /** The caller holds a staff document role (their reach still depends on its scope). */
  get isStaff() {
    return this.roles.some((r) => FULL_READ_ROLES.has(r));
  }

  /** document.read scope of the caller's roles in `roles` only (so an owner grant never widens a staff scope). */
  private scopeFor(roles: Set<string>): Scope {
    return scopeOf({ ...this.principal, roles: (this.principal.roles ?? []).filter((a) => roles.has(a.role)) }, 'document.read');
  }

  private get staffScope() {
    this.staff ??= this.scopeFor(FULL_READ_ROLES);
    return this.staff;
  }

  private get clientScope() {
    this.client ??= this.scopeFor(new Set(['fm_client']));
    return this.client;
  }

  private async resolveDocument(id: string): Promise<Link[]> {
    return (await resolveSql(sql`(SELECT entity_type, entity_id FROM platform.document_links WHERE document_id = ${id})`).execute(this.tx)).rows;
  }

  private async resolveInput(links: Array<{ entityType: string; entityId: string }>): Promise<Link[]> {
    if (!links.length) return [];
    const types = links.map((l) => l.entityType);
    const ids = links.map((l) => l.entityId);
    const rows = (await resolveSql(sql`(SELECT * FROM unnest(${types}::text[], ${ids}::uuid[]) AS t(entity_type, entity_id))`).execute(this.tx)).rows;
    // Map back to the input order so an error names the right link (Postgres returns uuids in lower case).
    return links.map((l) => rows.find((r) => r.entity_type === l.entityType && r.entity_id === l.entityId.toLowerCase())!);
  }

  /** Is this one link inside the caller's staff reach? */
  private async staffReaches(l: Link): Promise<boolean> {
    const s = this.staffScope;
    if (s.all) return true;
    if (l.scheme_id && s.schemeIds.includes(l.scheme_id)) return true;
    if (l.lot_id && s.lotIds.includes(l.lot_id)) return true;
    if (reachesProperty(s, l)) return true;
    if (l.entity_type === 'supplier') return true; // the supplier register is tenant-wide
    if (l.entity_type === 'contact') {
      const r = await this.tx.selectFrom('platform.contacts').select('id').where('id', '=', l.entity_id).where(contactReachWhere(contactReach(this.principal))).executeTakeFirst();
      return !!r;
    }
    return false;
  }

  /** Work orders among `ids` assigned to the caller (technician's own, or their contractor company's). */
  private async assignedWorkOrders(ids: string[]): Promise<Set<string>> {
    if (!ids.length || !this.roles.some((r) => JOB_ROLES.has(r))) return new Set();
    const supplierIds = (this.principal.roles ?? []).filter((a) => a.role === 'contractor' && a.scopeType === 'supplier' && a.scopeId).map((a) => a.scopeId!);
    const rows = await sql<{ work_order_id: string }>`
      SELECT a.work_order_id FROM fm.assignments a LEFT JOIN fm.technicians t ON t.id = a.technician_id
      WHERE a.work_order_id = ANY(${ids}::uuid[]) AND a.status IN ('offered','accepted','done')
        AND (t.user_id = ${this.principal.actorId}::uuid ${supplierIds.length ? sql`OR a.supplier_id = ANY(${supplierIds}::uuid[])` : sql``})`.execute(this.tx);
    return new Set(rows.rows.map((r) => r.work_order_id));
  }

  private loadReach(): Promise<Reach> {
    this.reach ??= (async () => {
      const grants = this.principal.roles ?? [];
      const contacts = await this.tx.selectFrom('platform.contacts').select('id').where('user_id', '=', this.principal.actorId).where('deleted_at', 'is', null).execute();
      const contactIds = contacts.map((c) => c.id as string);
      const today = new Date().toISOString().slice(0, 10);
      const owned = contactIds.length
        ? await this.tx
            .selectFrom('strata.ownerships as o')
            .innerJoin('strata.lots as l', 'l.id', 'o.lot_id')
            .select(['o.lot_id', 'l.scheme_id'])
            .where('o.contact_id', 'in', contactIds)
            .where('o.valid_from', '<=', today)
            .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', today)]))
            .execute()
        : [];
      const committee = contactIds.length
        ? await this.tx.selectFrom('strata.committee_memberships').select('scheme_id').where('contact_id', 'in', contactIds).where('valid_from', '<=', today).where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today)])).execute()
        : [];

      // An owner reads the schemes of the lots it currently owns, a committee member the schemes it sits on the committee
      // of, plus any scheme its assignment is scoped to. A tenant-wide assignment (the default for portal users) adds
      // nothing: it is not "every scheme" (RBAC.md R(scheme); BRD SF-14, same rule as scopeOf).
      const scoped = (role: string, from: Array<{ scheme_id: unknown }>): Set<string> | 'all' => {
        const gs = grants.filter((g) => g.role === role);
        const set = new Set(from.map((r) => r.scheme_id as string));
        for (const g of gs) if (g.scopeType === 'scheme' && g.scopeId) set.add(g.scopeId);
        return set;
      };
      const asCommittee = this.roles.includes('committee_member') ? scoped('committee_member', committee) : new Set<string>();
      const ownerSchemes = this.roles.includes('owner') ? scoped('owner', owned) : new Set<string>();
      const schemesAsOwner = ownerSchemes === 'all' || asCommittee === 'all' ? 'all' : new Set([...ownerSchemes, ...asCommittee]);
      const lotsOwned = new Set(owned.map((o) => o.lot_id as string));
      for (const g of grants) if (g.role === 'owner' && g.scopeType === 'lot' && g.scopeId) lotsOwned.add(g.scopeId);
      return { schemesAsOwner, schemesAsCommittee: asCommittee, lotsOwned, contactIds };
    })();
    return this.reach;
  }

  /** True when the caller may read this document. */
  async canRead(doc: DocRow): Promise<boolean> {
    if (doc.uploaded_by && doc.uploaded_by === this.principal.actorId) return true;
    const links = await this.resolveDocument(doc.id);
    if (this.isStaff) {
      if (this.staffScope.all) return true;
      for (const l of links) if (await this.staffReaches(l)) return true;
    }
    const acl = await this.tx.selectFrom('platform.document_acl').select(['principal_type', 'principal_id']).where('document_id', '=', doc.id).where('perm', '=', 'read').execute();
    const reach = await this.loadReach();
    if (acl.length > 0) {
      return acl.some(
        (a) => (a.principal_type === 'role' && this.roles.includes(a.principal_id)) || (a.principal_type === 'user' && a.principal_id === this.principal.actorId) || (a.principal_type === 'contact' && reach.contactIds.includes(a.principal_id)),
      );
    }
    const schemes = links.map((l) => l.scheme_id).filter((s): s is string => !!s);
    const inSet = (set: Set<string> | 'all') => schemes.some((s) => set === 'all' || set.has(s));
    switch (doc.visibility) {
      case 'owners':
        return (this.roles.includes('owner') || this.roles.includes('committee_member')) && inSet(reach.schemesAsOwner);
      case 'committee':
        return this.roles.includes('committee_member') && inSet(reach.schemesAsCommittee);
      case 'lot_owner':
        return this.roles.includes('owner') && links.some((l) => l.entity_type === 'lot' && reach.lotsOwned.has(l.entity_id));
      case 'client':
        return this.roles.includes('fm_client') && links.some((l) => reachesProperty(this.clientScope, l));
      case 'contractor':
        return (await this.assignedWorkOrders(links.filter((l) => l.entity_type === 'work_order').map((l) => l.entity_id))).size > 0;
      default:
        return false; // staff, public_link
    }
  }

  /** Upload rules (BRD SF-04): links within reach; "own" writers limited to their jobs / requests and visibilities. */
  async assertCanWrite(input: Array<{ entityType: string; entityId: string }>, visibility: string): Promise<void> {
    const links = await this.resolveInput(input);
    const notFound = (i: number) => Errors.validation([{ path: `/links/${i}/entityId`, code: 'NOT_FOUND', message: 'linked record not found' }]);
    if (this.isStaff) {
      for (const [i, l] of links.entries()) if (!(await this.staffReaches(l))) throw notFound(i);
      return;
    }
    const job = this.roles.some((r) => JOB_ROLES.has(r));
    const client = this.roles.includes('fm_client');
    const allowed = new Set(['staff', ...(job ? ['contractor'] : []), ...(client ? ['client'] : [])]);
    if (!allowed.has(visibility)) {
      throw Errors.validation([{ path: '/visibility', code: 'NOT_ALLOWED', message: `visibility must be one of ${[...allowed].join(', ')}` }]);
    }
    if (!links.length) throw Errors.validation([{ path: '/links', code: 'REQUIRED', message: job ? 'link the document to your work order' : 'link the document to your property or work order' }]);
    const mine = await this.assignedWorkOrders(links.filter((l) => l.entity_type === 'work_order').map((l) => l.entity_id));
    for (const [i, l] of links.entries()) {
      const ok = (job && l.entity_type === 'work_order' && mine.has(l.entity_id)) || (client && ['property', 'asset', 'work_order'].includes(l.entity_type) && reachesProperty(this.clientScope, l));
      if (!ok) throw notFound(i);
    }
  }
}
