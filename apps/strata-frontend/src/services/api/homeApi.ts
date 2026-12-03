import { apiGet } from './vertexApi';

/** What the home page shows: who is signed in (GET /me), their open tasks and their latest notifications. */

export interface MeSummary {
  user?: { id?: string; name?: string; email?: string };
  tenant?: { id?: string; name?: string };
  tenants?: Array<{ id: string; name: string }>;
  roles?: Array<{ role?: string; scopeType?: string }>;
}

export interface HomeTask {
  id: string;
  title: string;
  dueAt: string | null;
  /** low | normal | high | urgent */
  priority: string;
  status: string;
}

export interface HomeNotification {
  id: string;
  title: string | null;
  body: string | null;
  createdAt: string;
  read: boolean;
}

export function fetchMeSummary(): Promise<MeSummary> {
  return apiGet<MeSummary>('/me');
}

/** GET /tasks?status=open&mine=true (task.manage): the signed-in user's open tasks, soonest due first. */
export async function fetchMyOpenTasks(): Promise<HomeTask[]> {
  return (await apiGet<{ data?: HomeTask[] }>('/tasks', { status: 'open', mine: 'true' })).data ?? [];
}

/** GET /notifications (any signed-in user): the latest few, with the unread count. */
export async function fetchRecentNotifications(limit = 5): Promise<{ data: HomeNotification[]; unread: number }> {
  const r = await apiGet<{ data?: HomeNotification[]; unread?: number }>('/notifications', { limit: String(limit) });
  return { data: r.data ?? [], unread: r.unread ?? 0 };
}

/** "Strata manager" from "strata_manager"; the distinct tenant-wide and scoped role names, in order. */
export function roleNames(roles: MeSummary['roles']): string[] {
  const out: string[] = [];
  for (const r of roles ?? []) {
    if (!r.role) continue;
    const name = r.role.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    if (!out.includes(name)) out.push(name);
  }
  return out;
}
