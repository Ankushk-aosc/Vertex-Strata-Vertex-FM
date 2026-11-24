/**
 * Document authorization (BR-SH-03; COMMON_SERVICES.md "Download: API authorizes (BR-SH-03)"; DOC-01..04).
 *
 * - Roles with document.read ✔ in RBAC.md (staff and the auditor) read every document of the tenant.
 * - "ACL" roles (committee_member, owner, occupier, fm_client): explicit document_acl rows win when present;
 *   otherwise the document's visibility applies against the scheme/lot/property it is linked to:
 *     owners → owners and committee members of the linked scheme; committee → committee members of it;
 *     lot_owner → current owners of the linked lot; client → fm_client of the linked property; staff → nobody.
 *   An unlinked document is visible to staff only (fails closed).
 * - technician / contractor ("O(job)"): only documents linked to their work orders. Work orders arrive in VX-043, so
 *   until then they see only documents with an explicit ACL for them (DOC-04 is not covered on Day 2 — flagged).
 * Out of scope ⇒ 404, never 403 (no enumeration).
 */
import { sql } from 'kysely';
import type { Principal } from '../../core/request-context';
import type { Tx } from '../../core/request-context';

export const FULL_READ_ROLES = new Set(['platform_admin', 'tenant_admin', 'strata_manager', 'strata_accountant', 'fm_manager', 'fm_coordinator', 'auditor']);
export const WRITE_ROLES = new Set(['tenant_admin', 'strata_manager', 'strata_accountant', 'fm_manager', 'fm_coordinator']);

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
}

interface Reach {
  schemesAsOwner: Set<string> | 'all';
  schemesAsCommittee: Set<string> | 'all';
  lotsOwned: Set<string>;
  clientAccess: boolean;
  contactIds: string[];
}

export class DocumentAccess {
  private reach?: Promise<Reach>;

  constructor(
    private readonly tx: Tx,
    private readonly principal: Principal,
  ) {}

  get roles(): string[] {
    return (this.principal.roles ?? []).map((r) => r.role);
  }

  get readsEverything() {
    return this.roles.some((r) => FULL_READ_ROLES.has(r));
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

      const scoped = (role: string, from: Array<{ scheme_id: unknown }>): Set<string> | 'all' => {
        const gs = grants.filter((g) => g.role === role);
        if (gs.some((g) => g.scopeType === 'tenant')) return 'all';
        const set = new Set(from.map((r) => r.scheme_id as string));
        for (const g of gs) if (g.scopeType === 'scheme' && g.scopeId) set.add(g.scopeId);
        return set;
      };
      const asCommittee = this.roles.includes('committee_member') ? scoped('committee_member', committee) : new Set<string>();
      const ownerSchemes = this.roles.includes('owner') ? scoped('owner', owned) : new Set<string>();
      const schemesAsOwner = ownerSchemes === 'all' || asCommittee === 'all' ? 'all' : new Set([...ownerSchemes, ...asCommittee]);
      const lotsOwned = new Set(owned.map((o) => o.lot_id as string));
      for (const g of grants) if (g.role === 'owner' && g.scopeType === 'lot' && g.scopeId) lotsOwned.add(g.scopeId);
      return { schemesAsOwner, schemesAsCommittee: asCommittee, lotsOwned, clientAccess: this.roles.includes('fm_client'), contactIds };
    })();
    return this.reach;
  }

  /** True when the caller may read this document. */
  async canRead(doc: DocRow): Promise<boolean> {
    if (this.readsEverything) return true;
    const acl = await this.tx.selectFrom('platform.document_acl').select(['principal_type', 'principal_id']).where('document_id', '=', doc.id).where('perm', '=', 'read').execute();
    const reach = await this.loadReach();
    if (acl.length > 0) {
      return acl.some(
        (a) => (a.principal_type === 'role' && this.roles.includes(a.principal_id)) || (a.principal_type === 'user' && a.principal_id === this.principal.actorId) || (a.principal_type === 'contact' && reach.contactIds.includes(a.principal_id)),
      );
    }
    const links = await this.tx
      .selectFrom('platform.document_links as d')
      .leftJoin('strata.lots as l', (j) => j.onRef('l.id', '=', 'd.entity_id').on('d.entity_type', '=', 'lot'))
      .select(['d.entity_type', 'd.entity_id', sql<string | null>`CASE WHEN d.entity_type = 'scheme' THEN d.entity_id WHEN d.entity_type = 'lot' THEN l.scheme_id END`.as('scheme_id')])
      .where('d.document_id', '=', doc.id)
      .execute();
    const schemes = links.map((l) => l.scheme_id).filter((s): s is string => !!s);
    const inSet = (set: Set<string> | 'all') => schemes.some((s) => set === 'all' || set.has(s));
    switch (doc.visibility) {
      case 'owners':
        return (this.roles.includes('owner') || this.roles.includes('committee_member')) && inSet(reach.schemesAsOwner);
      case 'committee':
        return this.roles.includes('committee_member') && inSet(reach.schemesAsCommittee);
      case 'lot_owner':
        return this.roles.includes('owner') && links.some((l) => l.entity_type === 'lot' && reach.lotsOwned.has(l.entity_id as string));
      case 'client':
        return reach.clientAccess && links.some((l) => l.entity_type === 'property');
      default:
        return false; // staff, contractor (until work orders exist), public_link
    }
  }
}
