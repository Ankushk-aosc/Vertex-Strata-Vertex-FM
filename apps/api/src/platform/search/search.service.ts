import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { type Principal, type Tx, currentContext } from '../../core/request-context';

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
 * Derives the caller's allowed search scope keys from their active role grants.
 * A tenant-scoped role sees `'tenant'` and all entity scopes; scoped roles only see their assigned scopes.
 */
export function allowedScopeKeys(principal: Principal | undefined): { isTenantWide: boolean; keys: string[] } {
  if (!principal) return { isTenantWide: false, keys: [] };
  const keys = new Set<string>();
  let isTenantWide = false;
  for (const r of principal.roles ?? []) {
    if (r.scopeType === 'tenant') {
      isTenantWide = true;
      keys.add('tenant');
    } else if (r.scopeId) {
      keys.add(`${r.scopeType}:${r.scopeId}`);
    }
  }
  return { isTenantWide, keys: [...keys] };
}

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
  constructor(private readonly tenantTx: TenantTransaction) {}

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

    const scope = allowedScopeKeys(principal);
    if (!scope.isTenantWide && !scope.keys.length) return { items: [] };

    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
    const likePattern = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    const scopeClause = scope.isTenantWide ? sql`true` : sql`scope_keys && ${scope.keys}`;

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
      LIMIT ${limit}
    `.execute(this.tx);

    return {
      items: res.rows.map((r) => ({
        entityType: r.entity_type,
        entityId: r.entity_id,
        title: r.title,
        subtitle: r.subtitle,
        score: Number(r.score.toFixed(4)),
      })),
    };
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
