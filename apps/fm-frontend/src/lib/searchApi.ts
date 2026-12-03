import { apiGet } from './apiClient';

/**
 * Global search (GET /search; apps/api/src/platform/search). The API returns only entity types the tenant is licensed
 * for and, per type, only the rows the caller's read permission reaches. FM asks for the types it has screens for.
 */

export type SearchEntityType = 'scheme' | 'lot' | 'contact' | 'property' | 'asset' | 'work_order' | 'document';

export interface SearchHit {
  entityType: SearchEntityType;
  entityId: string;
  title: string;
  subtitle: string | null;
  score: number;
}

/** The API rejects queries shorter than 2 characters (after trimming) or longer than 100. */
export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_CHARS = 100;

export const FM_SEARCH_TYPES: SearchEntityType[] = ['work_order', 'asset', 'property', 'contact', 'document'];

export const SEARCH_TYPE_LABEL: Record<SearchEntityType, string> = {
  scheme: 'Schemes',
  lot: 'Lots',
  contact: 'Contacts',
  property: 'Properties',
  asset: 'Assets',
  work_order: 'Work orders',
  document: 'Documents',
};

export async function searchEntities(q: string, opts: { types?: SearchEntityType[]; limit?: number } = {}): Promise<SearchHit[]> {
  const res = await apiGet<{ items?: SearchHit[] }>('/search', {
    q: q.trim().slice(0, SEARCH_MAX_CHARS),
    types: opts.types?.length ? opts.types.join(',') : undefined,
    limit: opts.limit,
  });
  return res.items ?? [];
}

/** The FM screen for a hit, or null when this app has no screen for that type (shown without a link). */
export function fmSearchLink(hit: Pick<SearchHit, 'entityType' | 'entityId'>): string | null {
  const id = encodeURIComponent(hit.entityId);
  switch (hit.entityType) {
    case 'work_order':
      return `/app/fm/work-orders/${id}`;
    case 'asset':
      return `/app/fm/assets/${id}`;
    case 'property':
      return '/app/fm/properties';
    case 'contact':
      return '/app/fm/contacts';
    case 'document':
      return '/app/documents';
    default:
      return null;
  }
}

/** Hits grouped by type, groups in `order`, hits keeping the API's ranking inside each group. */
export function groupSearchHits(hits: SearchHit[], order: SearchEntityType[]): Array<{ type: SearchEntityType; label: string; hits: SearchHit[] }> {
  const byType = new Map<SearchEntityType, SearchHit[]>();
  for (const h of hits) {
    const list = byType.get(h.entityType) ?? [];
    list.push(h);
    byType.set(h.entityType, list);
  }
  const types = [...order.filter((t) => byType.has(t)), ...[...byType.keys()].filter((t) => !order.includes(t))];
  return types.map((type) => ({ type, label: SEARCH_TYPE_LABEL[type] ?? type, hits: byType.get(type)! }));
}
