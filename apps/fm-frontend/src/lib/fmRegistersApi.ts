import { apiGet, apiPatch, apiPost } from './apiClient';
import { type SLAPolicy, type WOPriority } from '../types/fm';
import { type Supplier } from '../types/common';

// ---- SLA policies (GET /fm/sla-policies, PATCH /fm/sla-policies/{id}; docs/07-api/OPENAPI.yaml SlaPolicy) ----------

export type SlaClock = 'business' | '24x7';

export interface ApiSlaTarget {
  priority: WOPriority;
  responseMinutes: number;
  completionMinutes: number;
  clock: SlaClock;
}

export interface ApiSlaPolicy {
  id: string;
  name: string;
  calendar: { id: string; name: string } | null;
  targets: ApiSlaTarget[];
  isDefault: boolean;
  propertyCount: number;
}

const PRIORITIES: WOPriority[] = ['P1', 'P2', 'P3', 'P4'];

export async function fetchSlaPolicies(): Promise<ApiSlaPolicy[]> {
  const res = await apiGet<{ data?: ApiSlaPolicy[] }>('/fm/sla-policies');
  return res.data ?? [];
}

export function updateSlaPolicyTargets(id: string, targets: ApiSlaTarget[]): Promise<ApiSlaPolicy> {
  return apiPatch<ApiSlaPolicy>(`/fm/sla-policies/${id}`, { targets });
}

/** The screen's matrix rows: one per priority of one policy, in P1..P4 order. */
export function slaRowsOf(policy: ApiSlaPolicy): SLAPolicy[] {
  return PRIORITIES.flatMap((priority) => {
    const t = policy.targets.find((x) => x.priority === priority);
    if (!t) return [];
    return [
      {
        id: `${policy.id}:${priority}`,
        name: `${policy.name} · ${priority}`,
        priority,
        responseMinutes: t.responseMinutes,
        resolutionMinutes: t.completionMinutes,
        businessHoursOnly: t.clock === 'business',
      },
    ];
  });
}

/** The PATCH body's targets from the edited rows. */
export function targetsOf(rows: SLAPolicy[]): ApiSlaTarget[] {
  return rows.map((r) => ({
    priority: r.priority,
    responseMinutes: r.responseMinutes,
    completionMinutes: r.resolutionMinutes,
    clock: r.businessHoursOnly ? 'business' : '24x7',
  }));
}

/** The API's own rules (whole minutes, 1..527040, completion not before response), checked before saving. */
export function slaRowProblems(rows: SLAPolicy[]): string[] {
  const problems: string[] = [];
  for (const r of rows) {
    for (const [label, v] of [
      ['response', r.responseMinutes],
      ['resolution', r.resolutionMinutes],
    ] as const) {
      if (!Number.isInteger(v) || v < 1 || v > 527040) problems.push(`${r.priority} ${label} target must be a whole number of minutes from 1 to 527040.`);
    }
    if (r.resolutionMinutes < r.responseMinutes) problems.push(`${r.priority} resolution target cannot be shorter than its response target.`);
  }
  return problems;
}

// ---- Suppliers (GET/POST /suppliers; OPENAPI.yaml Supplier) ----------------------------------------------------------

export interface ApiSupplier {
  id: string;
  name: string;
  taxId: string | null;
  trades: string[];
  email: string | null;
  phone: string | null;
  address: Record<string, unknown> | null;
  status: string;
  complianceStatus: 'compliant' | 'expiring' | 'non_compliant';
}

export async function fetchSuppliers(params?: { limit?: number; cursor?: string; q?: string }): Promise<{ data: ApiSupplier[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiSupplier[]; nextCursor?: string | null }>('/suppliers', {
    limit: params?.limit ?? 100,
    cursor: params?.cursor,
    q: params?.q,
    sort: 'name',
  });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

/**
 * The trade codes the API stores (lowercase, ^[a-z_]{2,30}$) and this screen's labels for them. electrical, plumbing,
 * gas and hvac are the codes the compliance rules use; the others are this screen's codes (default used, not signed off).
 */
export const TRADE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'hvac', label: 'HVAC & Mechanical' },
  { code: 'fire_safety', label: 'Fire Safety' },
  { code: 'plumbing', label: 'Hydraulics & Plumbing' },
  { code: 'gas', label: 'Gas Fitting' },
  { code: 'electrical', label: 'Electrical & Automation' },
  { code: 'lifts', label: 'Vertical Transport' },
  { code: 'security', label: 'Access Control & Security' },
];

export function tradeLabel(code: string): string {
  return TRADE_OPTIONS.find((t) => t.code === code)?.label ?? code;
}

export function createSupplier(body: { name: string; taxId?: string; trades?: string[]; email?: string; phone?: string }): Promise<ApiSupplier> {
  return apiPost<ApiSupplier>('/suppliers', body);
}

function addressText(a: Record<string, unknown> | null): string {
  if (!a) return '';
  // The API stores the address as free-form string fields; show them in the order given.
  return Object.values(a)
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    .join(', ');
}

/** Values the API does not give stay empty (no invented expiry dates or work-order counts). */
export function mapApiSupplierToUI(s: ApiSupplier): Supplier {
  return {
    id: s.id,
    name: s.name,
    taxId: s.taxId ?? '',
    trades: (s.trades ?? []).map(tradeLabel),
    email: s.email ?? '',
    phone: s.phone ?? '',
    address: addressText(s.address),
    complianceStatus: s.complianceStatus === 'expiring' ? 'warning' : s.complianceStatus,
    expiringNext: undefined,
    openWOsCount: null,
  };
}

/** An ABN as the API takes it (11 digits), or null when the text is not one. Spaces are allowed when typing. */
export function abnDigits(text: string): string | null {
  const d = text.replace(/\s+/g, '');
  return /^\d{11}$/.test(d) ? d : null;
}

// ---- Assets (GET /fm/assets, /fm/assets/{id}, /fm/assets/{id}/history; OPENAPI.yaml Asset) ---------------------------

export interface ApiAsset {
  id: string;
  propertyId: string;
  locationId: string | null;
  assetTypeId: string;
  assetTypeName?: string;
  code: string;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  installDate: string | null;
  warrantyExpiry: string | null;
  condition: number | null;
  criticality: number | null;
  replacementCost: { amountCents: number; currency: string } | null;
  status: string;
  underWarranty?: boolean;
  remainingLifeYears?: number | null;
}

export interface ApiAssetHistory {
  assetId: string;
  events: Array<{ id: string; occurredAt: string; actorType: string; actorId: string; action: string }>;
  workOrders: Array<{ id: string; number: string; status: string; priority: string; category: string; costCents: number; createdAt: string; completedAt: string | null }>;
}

export async function fetchAssets(params?: { limit?: number; cursor?: string; propertyId?: string }): Promise<{ data: ApiAsset[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiAsset[]; nextCursor?: string | null }>('/fm/assets', {
    limit: params?.limit ?? 100,
    cursor: params?.cursor,
    propertyId: params?.propertyId,
  });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

export function fetchAsset(id: string): Promise<ApiAsset> {
  return apiGet<ApiAsset>(`/fm/assets/${id}`);
}

export function fetchAssetHistory(id: string): Promise<ApiAssetHistory> {
  return apiGet<ApiAssetHistory>(`/fm/assets/${id}/history`);
}

export async function fetchPropertyLocations(propertyId: string): Promise<Array<{ id: string; name: string }>> {
  const res = await apiGet<{ data?: Array<{ id: string; name: string }> }>(`/fm/properties/${propertyId}/locations`);
  return res.data ?? [];
}

export interface ApiMaintenancePlan {
  id: string;
  name: string;
  targetType: string;
  targetId: string;
  propertyId: string;
  rrule: string;
  isStatutory?: boolean;
  trade?: string | null;
  active?: boolean;
}

export async function fetchMaintenancePlans(propertyId: string): Promise<ApiMaintenancePlan[]> {
  const res = await apiGet<{ items?: ApiMaintenancePlan[] }>('/fm/maintenance-plans', { propertyId });
  return res.items ?? [];
}

export interface ApiDocument {
  id: string;
  title: string;
  kind: string;
  mime: string;
  sizeBytes: number;
  scanStatus: string;
  createdAt: string;
}

export async function fetchEntityDocuments(entityType: string, entityId: string): Promise<ApiDocument[]> {
  const res = await apiGet<{ data?: ApiDocument[] }>('/documents', { entityType, entityId });
  return res.data ?? [];
}

/**
 * Condition 1..5 as the API defines it (docs/03-fm/ASSET_LIFECYCLE.md: 1 = best, adds life; 5 = worst).
 * The words are this screen's labels for those numbers.
 */
export const CONDITION_LABEL: Record<number, string> = { 1: 'Excellent', 2: 'Good', 3: 'Fair', 4: 'Poor', 5: 'Very poor' };

export function conditionText(c: number | null): string {
  return c == null ? 'Not rated' : `${c} · ${CONDITION_LABEL[c] ?? ''}`.trim();
}

export function criticalityText(c: number | null): string {
  return c == null ? 'Not rated' : `${c} of 5`;
}

/** Days from today to a YYYY-MM-DD date (negative once past), or null without a date. */
export function daysUntil(date: string | null, now = new Date()): number | null {
  if (!date) return null;
  const t = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((t - today) / 86_400_000);
}
