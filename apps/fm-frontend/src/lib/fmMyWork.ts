import { apiGet } from './apiClient';
import type { ApiWorkOrder } from './fmApi';
import type { ApiApproval } from './fmWorkApi';

/**
 * "My Work" for FM. There is no tasks API: the board is built from records the user can act on:
 * - GET /fm/me/work-orders (fm.workorder.read): open work orders in the user's reach; a technician or contractor
 *   sees only their own assignments (BR-FM-11).
 * - GET /approvals?status=pending&mine=true: approvals this user may decide (decided on /app/common/approvals).
 */

export const OPEN_WORK_ORDER_STATUSES = ['new', 'assigned', 'accepted', 'in_progress', 'on_hold', 'awaiting_approval'] as const;

export type WorkLane = 'unassigned' | 'todo' | 'waiting';

export const LANE_TEXT: Record<WorkLane, string> = { unassigned: 'New, not yet assigned', todo: 'To do', waiting: 'On hold or awaiting approval' };

export function laneOf(status: string): WorkLane | null {
  if (status === 'new') return 'unassigned';
  if (status === 'assigned' || status === 'accepted' || status === 'in_progress') return 'todo';
  if (status === 'on_hold' || status === 'awaiting_approval') return 'waiting';
  return null;
}

/** Open work orders, soonest completion due first (no due date last). */
export async function fetchMyOpenWorkOrders(): Promise<ApiWorkOrder[]> {
  const res = await apiGet<{ data?: ApiWorkOrder[] }>('/fm/me/work-orders', { status: OPEN_WORK_ORDER_STATUSES.join(','), limit: 100 });
  return sortByDue(res.data ?? []);
}

export function sortByDue(rows: ApiWorkOrder[]): ApiWorkOrder[] {
  const due = (w: ApiWorkOrder) => (w.completeDueAt ? Date.parse(w.completeDueAt) : Number.POSITIVE_INFINITY);
  return [...rows].sort((a, b) => due(a) - due(b));
}

export async function fetchMyPendingApprovals(): Promise<ApiApproval[]> {
  return (await apiGet<{ data?: ApiApproval[] }>('/approvals', { status: 'pending', mine: 'true' })).data ?? [];
}
