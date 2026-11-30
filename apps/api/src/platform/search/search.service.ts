import { Injectable } from '@nestjs/common';
import { type Expression, type SqlBool, sql } from 'kysely';
import type { PermissionKey } from '../../auth/rbac/catalog.generated';
import { can } from '../../auth/rbac/rbac';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { type Principal, type Tx, currentContext } from '../../core/request-context';
import { WorkOrdersService } from '../../fm/work/work-orders.service';
import { contactReach, contactReachWhere } from '../contacts/contacts.controller';
import { DocumentAccess, type DocRow } from '../documents/document-access';

export const SEARCH_ENTITY_TYPES = ['scheme', 'lot', 'contact', 'property', 'asset', 'work_order', 'document'] as const;
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export interface SearchDocument {
  entityType: SearchEntityType;
  entityId: string;
  title: string;
  subtitle?: string | null;
  body?: string | null;
  scopeKeys: string[];
}

export interface SearchHit {
  entityType: SearchEntityType;
  entityId: string;
  title: string;
  subtitle: string | null;
  score: number;
}

/**
 * The read permission behind each entity type (BRD SF-03): search shows an entity only to a caller who holds it,
 * and only the rows that permission's own routes would return. Index `scope_keys` are written for reference but no
 * longer decide visibility: they ignored the permission and gave any tenant-scoped role (owners, contractors and
 * the invite default) every indexed record of the tenant.
 */
export const SEARCH_PERMISSION: Record<SearchEntityType, PermissionKey> = {
  scheme: 'strata.scheme.read',
  lot: 'strata.lot.read',
  contact: 'strata.contact.manage',
  property: 'fm.property.manage',
  asset: 'fm.asset.read',
  work_order: 'fm.workorder.read',
  document: 'document.read',
};

/** Filters entity types to those the tenant is licensed to access. */
export function licensedEntityTypes(products: readonly string[], requested?: readonly SearchEntityType[]): SearchEntityType[] {
  const hasStrata = products.includes('strata');
  const hasFm = products.includes('fm');
  const allowed = SEARCH_ENTITY_TYPES.filter((t) => {
    if (t === 'scheme' || t === 'lot') return hasStrata;
    if (t === 'property' || t === 'asset' || t === 'work_order') return hasFm;
    return true;
  });
  if (!requested?.length) return allowed;
  const set = new Set(allowed);
  return requested.filter((t) => set.has(t));
}

@Injectable()
export class SearchService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly workOrders: WorkOrdersService,
  ) {}

  /**
   * Predicate over platform.search_index: for each requested type the caller may read, the entity ids its own API
   * returns to them (same scope helpers as those routes). No readable type ⇒ false.
   */
  private reachable(principal: Principal, types: SearchEntityType[]): Expression<SqlBool> {
    const tx = this.tx;
    const ors: Expression<SqlBool>[] = [];
    const allowed = (t: SearchEntityType) => types.includes(t) && can(principal, SEARCH_PERMISSION[t]).allowed;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const add = (t: SearchEntityType, ids: any) => ors.push(sql<SqlBool>`(entity_type = ${t} AND entity_id IN (${ids}))`);
    if (allowed('scheme')) {
      const scope = scopeOf(principal, 'strata.scheme.read');
      add('scheme', tx.selectFrom('strata.schemes as s').select('s.id').where('s.deleted_at', 'is', null).where((eb) => scopeWhere(eb, scope, { scheme: 's.id' })));
    }
    if (allowed('lot')) {
      const scope = scopeOf(principal, 'strata.lot.read');
      add('lot', tx.selectFrom('strata.lots as l').select('l.id').where('l.deleted_at', 'is', null).where((eb) => scopeWhere(eb, scope, { scheme: 'l.scheme_id', lot: 'l.id' })));
    }
    if (allowed('contact')) {
      add('contact', tx.selectFrom('platform.contacts').select('platform.contacts.id').where('platform.contacts.deleted_at', 'is', null).where(contactReachWhere(contactReach(principal))));
    }
    if (allowed('property')) {
      const scope = scopeOf(principal, 'fm.property.manage');
      add('property', tx.selectFrom('fm.properties as p').select('p.id').where('p.deleted_at', 'is', null).where((eb) => scopeWhere(eb, scope, { property: 'p.id', region: 'p.region_id', client: 'p.client_id' })));
    }
    if (allowed('asset')) {
      const scope = scopeOf(principal, 'fm.asset.read');
      add(
        'asset',
        tx
          .selectFrom('fm.assets as a')
          .innerJoin('fm.properties as p', 'p.id', 'a.property_id')
          .select('a.id')
          .where('a.deleted_at', 'is', null)
          .where((eb) => scopeWhere(eb, scope, { property: 'a.property_id', region: 'p.region_id', client: 'p.client_id' })),
      );
    }
    if (allowed('work_order')) add('work_order', this.workOrders.listQuery('fm.workorder.read').clearSelect().select('w.id'));
    // Documents: candidates here; search() then keeps only those DocumentAccess.canRead allows, the same check as
    // GET /documents/{id} and the document lists (BRD SF-04 reach: staff scope, ACL, visibility, own jobs).
    if (allowed('document')) {
      add('document', tx.selectFrom('platform.documents as d').select('d.id').where('d.deleted_at', 'is', null));
    }
    return ors.length ? sql<SqlBool>`(${sql.join(ors, sql` OR `)})` : sql<SqlBool>`false`;
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  async indexEntity(doc: SearchDocument): Promise<void> {
    const tenantId = this.tenantId;
    const text = [doc.title, doc.subtitle ?? '', doc.body ?? ''].join(' ').trim();
    const tsv = sql`to_tsvector('english', ${text}::text)`;
    await this.tx
      .insertInto('platform.search_index')
      .values({
        tenant_id: tenantId,
        entity_type: doc.entityType,
        entity_id: doc.entityId,
        title: doc.title,
        subtitle: doc.subtitle ?? null,
        body: doc.body ?? null,
        scope_keys: doc.scopeKeys,
        tsv,
      })
      .onConflict((oc) =>
        oc.columns(['tenant_id', 'entity_type', 'entity_id']).doUpdateSet({
          title: doc.title,
          subtitle: doc.subtitle ?? null,
          body: doc.body ?? null,
          scope_keys: doc.scopeKeys,
          tsv,
        }),
      )
      .execute();
  }

  async removeEntity(entityType: SearchEntityType, entityId: string): Promise<void> {
    await this.tx
      .deleteFrom('platform.search_index')
      .where('tenant_id', '=', this.tenantId)
      .where('entity_type', '=', entityType)
      .where('entity_id', '=', entityId)
      .execute();
  }

  async search(query: string, opts: { types?: SearchEntityType[]; limit?: number } = {}): Promise<{ items: SearchHit[] }> {
    const principal = currentContext()?.principal;
    if (!principal) throw Errors.unauthenticated();
    const q = query.trim();
    if (!q) return { items: [] };

    const types = licensedEntityTypes(principal.products ?? [], opts.types);
    if (!types.length) return { items: [] };

    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
    // Document hits are checked one by one after the query (canRead), so fetch extra rows to fill the page. A page can
    // still come back short when most matches are documents the caller may not open; it never shows one.
    const checksDocuments = types.includes('document') && can(principal, SEARCH_PERMISSION.document).allowed;
    const fetch = checksDocuments ? Math.min(limit * 4, 200) : limit;
    const likePattern = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    const scopeClause = this.reachable(principal, types);

    const res = await sql<{ entity_type: SearchEntityType; entity_id: string; title: string; subtitle: string | null; score: number }>`
      SELECT
        entity_type,
        entity_id,
        title,
        subtitle,
        GREATEST(
          COALESCE(ts_rank(tsv, websearch_to_tsquery('english', ${q})), 0),
          CASE WHEN title ILIKE ${likePattern} THEN 0.5 ELSE 0.1 END
        )::float8 AS score
      FROM platform.search_index
      WHERE tenant_id = ${this.tenantId}::uuid
        AND entity_type = ANY(${types})
        AND ${scopeClause}
        AND (
          tsv @@ websearch_to_tsquery('english', ${q})
          OR title ILIKE ${likePattern}
          OR COALESCE(subtitle, '') ILIKE ${likePattern}
        )
      ORDER BY score DESC, title ASC
      LIMIT ${fetch}
    `.execute(this.tx);

    const rows = checksDocuments ? await this.readableDocumentsOnly(principal, res.rows) : res.rows;
    return {
      items: rows.slice(0, limit).map((r) => ({
        entityType: r.entity_type,
        entityId: r.entity_id,
        title: r.title,
        subtitle: r.subtitle,
        score: Number(r.score.toFixed(4)),
      })),
    };
  }

  /** Drops document hits the caller may not open (DocumentAccess.canRead, as GET /documents/{id}); keeps the order. */
  private async readableDocumentsOnly<T extends { entity_type: SearchEntityType; entity_id: string }>(principal: Principal, rows: T[]): Promise<T[]> {
    const ids = rows.filter((r) => r.entity_type === 'document').map((r) => r.entity_id);
    if (!ids.length) return rows;
    const docs = await this.tx.selectFrom('platform.documents').select(['id', 'visibility', 'scan_status', 'uploaded_by']).where('id', 'in', ids).where('deleted_at', 'is', null).execute();
    const access = new DocumentAccess(this.tx, principal);
    const readable = new Set<string>();
    for (const d of docs) if (await access.canRead(d as DocRow)) readable.add(d.id as string);
    return rows.filter((r) => r.entity_type !== 'document' || readable.has(r.entity_id));
  }

  /** Rebuilds the search index for all core Strata & FM entities in the current tenant. */
  async reindexTenant(): Promise<{ indexed: number }> {
    let count = 0;
    const schemes = await this.tx.selectFrom('strata.schemes').select(['id', 'name', 'registration_no']).where('deleted_at', 'is', null).execute();
    for (const s of schemes) {
      await this.indexEntity({ entityType: 'scheme', entityId: s.id, title: s.name, subtitle: s.registration_no ?? null, scopeKeys: ['tenant', `scheme:${s.id}`] });
      count++;
    }
    const lots = await this.tx.selectFrom('strata.lots').select(['id', 'scheme_id', 'lot_number', 'unit_label', 'crn']).where('deleted_at', 'is', null).execute();
    for (const l of lots) {
      await this.indexEntity({ entityType: 'lot', entityId: l.id, title: l.unit_label ?? `Lot ${l.lot_number}`, subtitle: l.crn ?? null, scopeKeys: ['tenant', `scheme:${l.scheme_id}`, `lot:${l.id}`] });
      count++;
    }
    const contacts = await this.tx.selectFrom('platform.contacts').select(['id', 'first_name', 'last_name', 'company_name', 'email']).where('deleted_at', 'is', null).execute();
    for (const c of contacts) {
      const title = c.company_name ?? ([c.first_name, c.last_name].filter(Boolean).join(' ') || 'Contact');
      await this.indexEntity({ entityType: 'contact', entityId: c.id, title, subtitle: c.email ?? null, scopeKeys: ['tenant'] });
      count++;
    }
    const properties = await this.tx.selectFrom('fm.properties').select(['id', 'name', 'region_id']).where('deleted_at', 'is', null).execute();
    for (const p of properties) {
      const keys = ['tenant', `property:${p.id}`, ...(p.region_id ? [`region:${p.region_id}`] : [])];
      await this.indexEntity({ entityType: 'property', entityId: p.id, title: p.name, subtitle: null, scopeKeys: keys });
      count++;
    }
    const assets = await this.tx.selectFrom('fm.assets').select(['id', 'property_id', 'name', 'code', 'make']).where('deleted_at', 'is', null).execute();
    for (const a of assets) {
      await this.indexEntity({ entityType: 'asset', entityId: a.id, title: a.name, subtitle: a.code ?? a.make ?? null, scopeKeys: ['tenant', `property:${a.property_id}`] });
      count++;
    }
    const workOrders = await this.tx.selectFrom('fm.work_orders').select(['id', 'property_id', 'number', 'description', 'status']).execute();
    for (const w of workOrders) {
      await this.indexEntity({ entityType: 'work_order', entityId: w.id, title: `${w.number} — ${w.description.slice(0, 80)}`, subtitle: w.status, scopeKeys: ['tenant', `property:${w.property_id}`] });
      count++;
    }
    return { indexed: count };
  }
}
