import { apiGet, apiPost } from './apiClient';
import { type ApiWorkOrder } from './fmApi';
import { type ApiAsset } from './fmRegistersApi';

// ---- Properties, regions, clients, locations (OPENAPI.yaml /fm/properties, /fm/regions, /fm/clients) -----------------

export const PROPERTY_FLAGS = ['child_safe', 'aged_care', 'client_verification'] as const;
export type PropertyFlag = (typeof PROPERTY_FLAGS)[number];

export const FLAG_TEXT: Record<string, string> = {
  child_safe: 'Child safe site',
  aged_care: 'Aged care / health facility',
  client_verification: 'Client verification on completion',
};

export interface ApiProperty {
  id: string;
  name: string;
  code: string | null;
  clientId: string | null;
  regionId: string | null;
  address: Record<string, string> | null;
  flags: string[];
  calendarId: string | null;
  slaPolicyId: string | null;
}

export interface ApiLocation {
  id: string;
  propertyId: string;
  parentId: string | null;
  name: string;
  type: string;
  path: string;
  depth: number;
}

export interface NamedRef {
  id: string;
  name: string;
}

/**
 * Every page of a cursor-paged list, up to `cap` rows. `complete` is false when the cap stopped it, so a count can
 * say "at least".
 */
export async function fetchAllPages<T>(
  page: (cursor: string | undefined) => Promise<{ data: T[]; nextCursor: string | null }>,
  cap = 1000,
): Promise<{ rows: T[]; complete: boolean }> {
  const rows: T[] = [];
  let cursor: string | undefined;
  do {
    const res = await page(cursor);
    rows.push(...res.data);
    cursor = res.nextCursor ?? undefined;
  } while (cursor && rows.length < cap);
  return { rows, complete: !cursor };
}

export async function fetchProperties(cursor?: string): Promise<{ data: ApiProperty[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiProperty[]; nextCursor?: string | null }>('/fm/properties', { limit: 100, cursor });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

export async function fetchRegions(): Promise<NamedRef[]> {
  return (await apiGet<{ data?: NamedRef[] }>('/fm/regions')).data ?? [];
}

export async function fetchClients(): Promise<NamedRef[]> {
  return (await apiGet<{ data?: NamedRef[] }>('/fm/clients')).data ?? [];
}

export function createProperty(body: {
  name: string;
  code?: string;
  regionId?: string;
  clientId?: string;
  address?: Record<string, string>;
  flags?: PropertyFlag[];
}): Promise<ApiProperty> {
  return apiPost<ApiProperty>('/fm/properties', body);
}

export async function fetchLocations(propertyId: string): Promise<ApiLocation[]> {
  return (await apiGet<{ data?: ApiLocation[] }>(`/fm/properties/${propertyId}/locations`)).data ?? [];
}

export function createLocation(propertyId: string, body: { name: string; type: string; parentId?: string }): Promise<ApiLocation> {
  return apiPost<ApiLocation>(`/fm/properties/${propertyId}/locations`, body);
}

/** "1 George St, Sydney, NSW, 2000" from the API's free-form address fields, in a familiar order when present. */
export function addressText(a: Record<string, string> | null): string {
  if (!a) return '';
  const order = ['line1', 'line2', 'suburb', 'city', 'state', 'postcode'];
  const keys = [...order.filter((k) => k in a), ...Object.keys(a).filter((k) => !order.includes(k))];
  return keys
    .map((k) => a[k])
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    .join(', ');
}

const CLOSED = new Set(['completed', 'verified', 'closed', 'cancelled']);

/** Counts per property: assets, and work orders not yet completed/verified/closed/cancelled. */
export function countsByProperty(assets: ApiAsset[], workOrders: ApiWorkOrder[]): Record<string, { assets: number; openWorkOrders: number }> {
  const out: Record<string, { assets: number; openWorkOrders: number }> = {};
  const at = (id: string) => (out[id] ??= { assets: 0, openWorkOrders: 0 });
  for (const a of assets) at(a.propertyId).assets++;
  for (const w of workOrders) if (!CLOSED.has(w.status)) at(w.propertyId).openWorkOrders++;
  return out;
}

export interface LocationTreeNode {
  id: string;
  name: string;
  type: string;
  assetCount: number;
  children: LocationTreeNode[];
}

/** The property's locations as a tree (by parentId), with the number of assets placed at each location. */
export function locationTree(locations: ApiLocation[], assets: ApiAsset[]): LocationTreeNode[] {
  const nodes = new Map<string, LocationTreeNode>();
  for (const l of locations) nodes.set(l.id, { id: l.id, name: l.name, type: l.type, assetCount: 0, children: [] });
  for (const a of assets) if (a.locationId && nodes.has(a.locationId)) nodes.get(a.locationId)!.assetCount++;
  const roots: LocationTreeNode[] = [];
  for (const l of [...locations].sort((x, y) => x.path.localeCompare(y.path))) {
    const node = nodes.get(l.id)!;
    const parent = l.parentId ? nodes.get(l.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}
