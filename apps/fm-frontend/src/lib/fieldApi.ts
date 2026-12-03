import { apiGet, apiPost } from './apiClient';
import { type ApiWorkOrder } from './fmApi';
import { type ApiAsset } from './fmRegistersApi';

const newEventId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

// ---- Technician / contractor jobs (apps/api/src/fm/work/work-orders.controller.ts) -------------------------------------

/** A work order as GET /fm/work-orders/{id} returns it, with the assignment detail the list leaves out. */
export interface ApiFieldWorkOrder extends ApiWorkOrder {
  holdReason?: string | null;
  assetId?: string | null;
  assignment?: {
    assigneeType?: string;
    assigneeName?: string | null;
    status?: string;
    technicianId?: string | null;
    supplierId?: string | null;
    supplierName?: string | null;
    scheduledStart?: string | null;
    scheduledEnd?: string | null;
  } | null;
}

/** GET /fm/me/work-orders: the caller's own jobs (technician / contractor reach; staff see their whole scope). */
export async function fetchMyWorkOrders(params?: { status?: string; cursor?: string }): Promise<{ data: ApiFieldWorkOrder[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiFieldWorkOrder[]; nextCursor?: string | null }>('/fm/me/work-orders', { limit: 100, status: params?.status, cursor: params?.cursor });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

export function fetchFieldWorkOrder(id: string): Promise<ApiFieldWorkOrder> {
  return apiGet<ApiFieldWorkOrder>(`/fm/work-orders/${id}`);
}

/** Targets an assignee may move a job to (fm.workorder.execute). */
export type ExecuteTarget = 'accepted' | 'declined' | 'in_progress' | 'on_hold' | 'completed';
export const HOLD_REASONS = [
  ['awaiting_access', 'Awaiting access'],
  ['awaiting_parts', 'Awaiting parts'],
  ['awaiting_approval', 'Awaiting approval'],
] as const;

export function transitionJob(id: string, to: ExecuteTarget, opts?: { reason?: string; note?: string }): Promise<ApiFieldWorkOrder> {
  return apiPost(`/fm/work-orders/${id}/transitions`, { to, clientEventId: newEventId(), ...(opts?.reason ? { reason: opts.reason } : {}), ...(opts?.note ? { note: opts.note } : {}) });
}

export function checkInJob(id: string, geo?: { lat: number; lng: number; accuracyM?: number }): Promise<ApiFieldWorkOrder> {
  return apiPost(`/fm/work-orders/${id}/check-in`, { clientEventId: newEventId(), ...(geo ? { geo } : {}) });
}

export function tickChecklist(id: string, items: Array<{ id: string; done: boolean }>): Promise<ApiFieldWorkOrder> {
  return apiPost(`/fm/work-orders/${id}/checklist`, { items });
}

export function logTime(id: string, minutes: number): Promise<unknown> {
  return apiPost(`/fm/work-orders/${id}/time-entries`, { minutes });
}

/** The next actions the API allows from a status for the assignee (work-order state machine, fm.workorder.execute). */
export function nextActions(status: string): ExecuteTarget[] {
  switch (status) {
    case 'assigned':
      return ['accepted', 'declined'];
    case 'accepted':
      return ['in_progress'];
    case 'in_progress':
      return ['on_hold', 'completed'];
    case 'on_hold':
      return ['in_progress'];
    default:
      return [];
  }
}

export const ACTION_TEXT: Record<ExecuteTarget, string> = {
  accepted: 'Accept job',
  declined: 'Decline',
  in_progress: 'Start work',
  on_hold: 'Put on hold',
  completed: 'Complete job',
};

export const ACTIVE_STATUSES: ReadonlySet<string> = new Set(['accepted', 'in_progress', 'on_hold']);
export const OFFERED_STATUSES: ReadonlySet<string> = new Set(['new', 'assigned']);

/** The current browser position, or undefined when the user refuses or the browser cannot tell within 8 s. */
export function currentPosition(): Promise<{ lat: number; lng: number; accuracyM?: number } | undefined> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
      () => resolve(undefined),
      { timeout: 8000, maximumAge: 60_000 },
    );
  });
}

// ---- Asset register create (apps/api/src/fm/register/fm-register.controller.ts) ---------------------------------------

export interface ApiAssetType {
  id: string;
  name: string;
  category: string;
  defaultUsefulLifeYears?: number;
}

export async function fetchAssetTypes(): Promise<ApiAssetType[]> {
  const res = await apiGet<{ data?: ApiAssetType[] }>('/fm/asset-types');
  return res.data ?? [];
}

export interface AssetCreate {
  propertyId: string;
  assetTypeId: string;
  code: string;
  name: string;
  locationId?: string;
  make?: string;
  model?: string;
  serial?: string;
  installDate?: string;
  warrantyExpiry?: string;
  condition?: number;
  criticality?: number;
  replacementCost?: { amountCents: number; currency: string };
  geo?: { lat: number; lng: number; accuracyM?: number };
}

/** POST /fm/assets; blank optional text fields are left out. */
export function createAsset(input: AssetCreate): Promise<ApiAsset> {
  const body: Record<string, unknown> = { propertyId: input.propertyId, assetTypeId: input.assetTypeId, code: input.code.trim(), name: input.name.trim() };
  for (const k of ['locationId', 'make', 'model', 'serial', 'installDate', 'warrantyExpiry'] as const) {
    const v = input[k]?.trim();
    if (v) body[k] = v;
  }
  if (input.condition) body.condition = input.condition;
  if (input.criticality) body.criticality = input.criticality;
  if (input.replacementCost) body.replacementCost = input.replacementCost;
  if (input.geo) body.geo = input.geo;
  return apiPost<ApiAsset>('/fm/assets', body);
}

// ---- Customer portal (apps/api/src/fm/portal/fm-portal.controller.ts, fm.request.create) -------------------------------

export interface ApiPortalRequest {
  id: string;
  number: string;
  propertyId: string;
  propertyName: string | null;
  category: string;
  description: string;
  status: string;
  createdAt: string | null;
  requestedByMe: boolean;
  workOrder: { id: string; number: string; status: string; scheduledStart: string | null; completedAt: string | null } | null;
  timeline?: Array<{ at: string | null; step: string; detail: string | null }>;
  completion?: { photos: number; minutesOnSite: number } | null;
}

export async function fetchPortalRequests(status?: string): Promise<ApiPortalRequest[]> {
  const res = await apiGet<{ data?: ApiPortalRequest[] }>('/fm/portal/requests', { status });
  return res.data ?? [];
}

export function fetchPortalRequest(id: string): Promise<ApiPortalRequest> {
  return apiGet<ApiPortalRequest>(`/fm/portal/requests/${id}`);
}

export function createPortalRequest(body: { propertyId: string; category: string; description: string; accessConsent?: { granted: boolean; window?: string } }): Promise<ApiPortalRequest> {
  return apiPost<ApiPortalRequest>('/fm/portal/requests', body);
}

// ---- Contractor compliance (GET /suppliers/{id}/compliance-records, supplier.compliance.upload) ------------------------

export interface ApiComplianceRecord {
  id: string;
  supplierId: string;
  typeCode: string;
  number: string | null;
  issuer: string | null;
  coverCents: number | null;
  issueDate: string | null;
  expiryDate: string | null;
  status: string;
  verifiedAt: string | null;
}

export async function fetchComplianceRecords(supplierId: string): Promise<ApiComplianceRecord[]> {
  const res = await apiGet<{ data?: ApiComplianceRecord[] }>(`/suppliers/${supplierId}/compliance-records`);
  return res.data ?? [];
}

/** The supplier ids a contractor acts for: their role assignments scoped to a supplier (GET /me roles). */
export function supplierIdsOf(roles: Array<{ role: string; scopeType?: string; scopeId?: string | null }>): string[] {
  return [...new Set(roles.filter((r) => r.scopeType === 'supplier' && r.scopeId).map((r) => r.scopeId as string))];
}
