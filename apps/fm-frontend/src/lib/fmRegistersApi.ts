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
    trades: s.trades ?? [],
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
