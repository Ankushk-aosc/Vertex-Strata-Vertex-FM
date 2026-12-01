import { apiGet, apiPost } from './apiClient';
import { type WorkOrder, type WOPriority, type WOStatus } from '../types/fm';

export interface PropertyOption {
  id: string;
  name: string;
  code?: string | null;
}

/** GET /fm/work-orders item (docs/07-api/OPENAPI.yaml WorkOrder). */
export interface ApiWorkOrder {
  id: string;
  number: string;
  status: string;
  priority: string;
  category?: string;
  description: string;
  propertyId: string;
  slaState?: 'ok' | 'at_risk' | 'breached' | 'met';
  responseDueAt?: string | null;
  completeDueAt?: string | null;
  underWarranty?: boolean;
  nte?: { amountCents: number; currency: string } | null;
  createdAt?: string;
  assignment?: { assigneeType?: string; assigneeName?: string | null; status?: string; technicianId?: string | null; supplierId?: string | null } | null;
  checklist?: Array<{ id: string; label: string; required?: boolean; done?: boolean }>;
}

export interface ApiWorkOrderEvent {
  type: string;
  to?: string;
  occurredAt: string;
}

export interface OpsCentreData {
  asAt: string;
  openTotal: number;
  openByStatus: Record<string, number>;
  unassignedCount: number;
  awaitingApprovalCount: number;
  sla: {
    atRiskCount: number;
    breachedCount: number;
    alerts: Array<{
      id: string;
      number: string;
      priority: string;
      status: string;
      slaState: string;
      description: string;
    }>;
  };
  todayPlanned: { total: number; done: number };
  complianceAlerts: {
    activeSuppliers: number;
    nonCompliantCount: number;
    suppliers: Array<{ id: string; name: string; status: string }>;
    /** null for callers who neither manage nor verify suppliers (the API withholds it). */
  } | null;
}

export interface FmAnalyticsData {
  currency: string;
  kpis: {
    totalWorkOrders: number;
    completedCount: number;
    slaCompletionPct: number;
    responseSlaPct: number;
    ppmCompliancePct: number;
    meanTimeToCompleteHours: number;
    totalCostCents: number;
    assetFailuresCount: number;
  };
  costByProperty: Array<{
    propertyId: string;
    propertyName: string;
    costCents: number;
    woCount: number;
  }>;
}

const VALID_PRIORITIES = new Set(['P1', 'P2', 'P3', 'P4']);
const API_STATUSES = new Set<WOStatus>([
  'new',
  'assigned',
  'accepted',
  'declined',
  'awaiting_approval',
  'in_progress',
  'on_hold',
  'completed',
  'verified',
  'closed',
  'cancelled',
]);

/**
 * Share of the completion SLA window used so far (createdAt -> completeDueAt), from the work order's own dates.
 * 0 when the API gives no due date; 100 once breached.
 */
export function slaPercentUsed(createdAt: string | undefined, dueAt: string | null | undefined, breached: boolean, now = Date.now()): number {
  if (breached) return 100;
  if (!createdAt || !dueAt) return 0;
  const start = Date.parse(createdAt);
  const end = Date.parse(dueAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round(Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)));
}

export function mapApiWorkOrderToUI(apiWo: ApiWorkOrder, propertyNameMap?: Record<string, string>): WorkOrder {
  const slaState = apiWo.slaState === 'breached' ? 'breached' : apiWo.slaState === 'at_risk' ? 'at_risk' : 'normal';
  const status = apiWo.status as WOStatus;
  const assigneeName = apiWo.assignment?.assigneeName || null;

  return {
    id: apiWo.id,
    number: apiWo.number,
    propertyId: apiWo.propertyId,
    propertyName: propertyNameMap?.[apiWo.propertyId] || 'Property not in your list',
    priority: (VALID_PRIORITIES.has(apiWo.priority) ? apiWo.priority : 'P3') as WOPriority,
    category: apiWo.category || 'Uncategorised',
    status: API_STATUSES.has(status) ? status : 'new',
    assigneeId: '',
    assigneeName: assigneeName || 'Unassigned',
    assigneeType: apiWo.assignment?.assigneeType === 'supplier' ? 'contractor' : 'technician',
    // No due date from the API: empty string, shown as "No SLA due date" by the screens.
    slaDue: apiWo.completeDueAt ?? '',
    slaPercentUsed: slaPercentUsed(apiWo.createdAt, apiWo.completeDueAt, slaState === 'breached'),
    slaState,
    description: apiWo.description,
    // null = no not-to-exceed limit set on this work order.
    nteAmountCents: apiWo.nte?.amountCents ?? null,
    createdDate: apiWo.createdAt ?? '',
    checklist: (apiWo.checklist ?? []).map((c) => ({ id: c.id, label: c.label, checked: !!c.done })),
  };
}

export async function fetchPropertyOptions(): Promise<PropertyOption[]> {
  const res = await apiGet<{ data?: PropertyOption[] }>('/fm/work-orders/property-options');
  return res.data ?? [];
}

export async function fetchWorkOrders(params?: {
  limit?: number;
  cursor?: string;
  status?: string;
}): Promise<{ data: ApiWorkOrder[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiWorkOrder[]; nextCursor?: string | null }>('/fm/work-orders', {
    limit: params?.limit ?? 50,
    cursor: params?.cursor,
    status: params?.status,
  });
  return {
    data: res.data ?? [],
    nextCursor: res.nextCursor ?? null,
  };
}

export async function fetchWorkOrderById(id: string): Promise<ApiWorkOrder> {
  return apiGet<ApiWorkOrder>(`/fm/work-orders/${id}`);
}

export async function fetchWorkOrderEvents(id: string): Promise<ApiWorkOrderEvent[]> {
  const res = await apiGet<{ data?: ApiWorkOrderEvent[] }>(`/fm/work-orders/${id}/events`);
  return res.data ?? [];
}

export async function createWorkOrderApi(body: {
  propertyId: string;
  priority: 'P1' | 'P2' | 'P3' | 'P4';
  category: string;
  description: string;
  nte?: { amountCents: number; currency: string };
  checklist?: Array<{ label: string; required?: boolean }>;
}): Promise<ApiWorkOrder> {
  return apiPost<ApiWorkOrder>('/fm/work-orders', body);
}

export async function transitionWorkOrderApi(id: string, to: string, reason?: string): Promise<ApiWorkOrder> {
  return apiPost<ApiWorkOrder>(`/fm/work-orders/${id}/transitions`, {
    to,
    ...(reason ? { reason } : {}),
    clientEventId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
  });
}

export async function fetchOpsCentre(params?: {
  propertyId?: string;
  priority?: string;
}): Promise<OpsCentreData> {
  return apiGet<OpsCentreData>('/fm/ops-centre', {
    propertyId: params?.propertyId,
    priority: params?.priority,
  });
}

export async function fetchFmAnalytics(params?: { propertyId?: string; from?: string; to?: string }): Promise<FmAnalyticsData> {
  return apiGet<FmAnalyticsData>('/fm/analytics', {
    propertyId: params?.propertyId,
    from: params?.from,
    to: params?.to,
  });
}
