import { apiGet, apiPost } from './apiClient';

/** GET /notifications item (apps/api/src/platform/notifications/notifications.service.ts notificationDto). */
export interface ApiNotification {
  id: string;
  channel: string;
  templateKey: string;
  title: string | null;
  body: string | null;
  data: Record<string, unknown>;
  status: string;
  createdAt: string;
  read: boolean;
}

export async function fetchNotifications(params?: { unreadOnly?: boolean; limit?: number }): Promise<{ data: ApiNotification[]; unread: number }> {
  const res = await apiGet<{ data?: ApiNotification[]; unread?: number }>('/notifications', {
    unread: params?.unreadOnly ? 'true' : undefined,
    limit: params?.limit ?? 100,
  });
  return { data: res.data ?? [], unread: res.unread ?? 0 };
}

export function markNotificationRead(id: string): Promise<ApiNotification> {
  return apiPost(`/notifications/${id}/read`, {});
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return apiPost('/notifications/read-all', {});
}

export type NotificationKind = 'sla' | 'approval' | 'assignment' | 'compliance' | 'other';

export function notificationKind(templateKey: string): NotificationKind {
  if (templateKey.startsWith('fm.workorder.sla')) return 'sla';
  if (templateKey.startsWith('approval.')) return 'approval';
  if (templateKey.startsWith('fm.workorder.')) return 'assignment';
  if (templateKey.startsWith('supplier.')) return 'compliance';
  return 'other';
}

/** Where "View record" goes: the work order when the payload names one, the approvals queue for approvals. */
export function notificationLink(n: Pick<ApiNotification, 'templateKey' | 'data'>): string | null {
  const woId = n.data?.workOrderId;
  if (typeof woId === 'string' && woId) return `/app/fm/work-orders/${woId}`;
  if (n.templateKey.startsWith('approval.')) return '/app/common/approvals';
  if (n.templateKey.startsWith('supplier.')) return '/app/common/suppliers';
  return null;
}

/** The heading to show: the rendered subject, else the event name made readable. */
export function notificationTitle(n: Pick<ApiNotification, 'title' | 'templateKey'>): string {
  if (n.title) return n.title;
  return n.templateKey.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/** "5 mins ago", "3 hours ago", "Yesterday", else a date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((now - t) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  if (hours < 48) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
}
