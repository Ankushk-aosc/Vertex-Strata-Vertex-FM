import { apiGet, apiPost } from './apiClient';
import { type WOPriority } from '../types/fm';

// ---- Service requests (GET/POST /fm/service-requests, /triage, /reject, /mark-duplicate) -------------------------------

/** submitted -> triaged -> converted (work order created), or rejected / duplicate. */
export type RequestStatus = 'submitted' | 'triaged' | 'converted' | 'rejected' | 'duplicate' | string;

export interface ApiServiceRequest {
  id: string;
  number: string;
  propertyId: string;
  locationId: string | null;
  assetId: string | null;
  source: string;
  requesterContactId: string | null;
  category: string;
  description: string;
  accessConsent: { granted: boolean; granted_at: string } | null;
  status: RequestStatus;
  workOrderId: string | null;
  createdAt: string;
}

export async function fetchServiceRequests(params?: { cursor?: string; status?: string }): Promise<{ data: ApiServiceRequest[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiServiceRequest[]; nextCursor?: string | null }>('/fm/service-requests', {
    limit: 100,
    cursor: params?.cursor,
    status: params?.status,
  });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

export function createServiceRequest(body: {
  propertyId: string;
  category: string;
  description: string;
  source: 'staff' | 'portal' | 'email' | 'api';
  accessConsent?: { granted: boolean };
}): Promise<ApiServiceRequest> {
  return apiPost<ApiServiceRequest>('/fm/service-requests', body);
}

/** Triage and (by default) convert to a work order; returns the work order the API created. */
export function triageRequest(
  id: string,
  body: { priority: WOPriority; category: string; convert?: boolean; nte?: { amountCents: number; currency: string }; trade?: string },
): Promise<{ id: string; number: string; status: string }> {
  return apiPost(`/fm/service-requests/${id}/triage`, body);
}

export function rejectRequest(id: string, reason?: string): Promise<ApiServiceRequest> {
  return apiPost(`/fm/service-requests/${id}/reject`, reason ? { reason } : {});
}

export function markRequestDuplicate(id: string, reason?: string): Promise<ApiServiceRequest> {
  return apiPost(`/fm/service-requests/${id}/mark-duplicate`, reason ? { reason } : {});
}

/** The screen's intake sources for the API's source values. */
export const SOURCE_TEXT: Record<string, string> = { staff: 'Staff / Phone Intake', portal: 'Resident Portal', email: 'Email Intake', api: 'Integration (API)' };

// ---- Technicians and assignment (GET /fm/technicians, POST /fm/work-orders/{id}/assign) --------------------------------

export interface ApiTechnician {
  id: string;
  userId: string;
  name: string;
  email: string | null;
  trades: string[];
  regionName: string | null;
  active: boolean;
  workload: { openAssignments: number; inProgress: number };
  availability: { date: string; workingMinutes: number | null; bookedMinutes: number; available: boolean | null };
}

export async function fetchTechnicians(): Promise<ApiTechnician[]> {
  const res = await apiGet<{ data?: ApiTechnician[] }>('/fm/technicians', { active: 'true' });
  return res.data ?? [];
}

export function assignWorkOrder(id: string, to: { technicianId: string } | { supplierId: string }): Promise<{ id: string; number: string; status: string }> {
  return apiPost(`/fm/work-orders/${id}/assign`, to);
}

/** Busy when the technician has a job in progress or offered/accepted assignments today. */
export function technicianState(t: ApiTechnician): 'busy' | 'available' | 'off' {
  if (t.workload.inProgress > 0) return 'busy';
  if (t.availability.available === false) return 'off';
  return t.workload.openAssignments > 0 ? 'busy' : 'available';
}

// ---- Approvals (GET /approvals, POST /approvals/{id}/decision) --------------------------------------------------------

export interface ApiApproval {
  id: string;
  subjectType: string;
  subjectId: string;
  amount: { amountCents: number; currency: string } | null;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled' | string;
  decidedBy: string | null;
  decidedAt: string | null;
  title: string;
  comment: string | null;
  expiresAt: string;
  createdAt: string;
  context?: {
    reason?: string;
    nteCents?: number;
    workOrderNumber?: string;
    invoiceNo?: string;
    budgetRemaining?: { remainingCents: number } | null;
  };
}

export async function fetchApprovals(status?: string): Promise<ApiApproval[]> {
  const res = await apiGet<{ data?: ApiApproval[] }>('/approvals', { status });
  return res.data ?? [];
}

export function decideApproval(id: string, decision: 'approve' | 'reject', comment?: string): Promise<ApiApproval> {
  return apiPost(`/approvals/${id}/decision`, { decision, ...(comment ? { comment } : {}) });
}

/** The reference shown under an approval: the work order or invoice number when the API gives one. */
export function approvalRef(a: ApiApproval): string {
  return a.context?.workOrderNumber ?? a.context?.invoiceNo ?? a.subjectType.replace(/_/g, ' ');
}

/** The budget figure to show: the NTE on a work-order variation, else the budget remaining on an invoice; null when neither. */
export function approvalBudgetCents(a: ApiApproval): number | null {
  if (typeof a.context?.nteCents === 'number') return a.context.nteCents;
  if (a.context?.budgetRemaining && typeof a.context.budgetRemaining.remainingCents === 'number') return a.context.budgetRemaining.remainingCents;
  return null;
}
