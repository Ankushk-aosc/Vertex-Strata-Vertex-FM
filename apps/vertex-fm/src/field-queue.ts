/**
 * The field app's offline queue (BACKEND_AUDIT M10; FR-FM-10, NFR-13). Every action a technician takes becomes an
 * event with its own clientEventId, queued in the device's storage per user, and sent to POST /fm/me/sync. The server
 * applies each event at most once, so sending the queue again after a lost response is safe. An event leaves the queue
 * once the server has an outcome for it (applied, or rejected with a reason the technician is shown); a network
 * failure keeps it queued. The assigned jobs are cached too, so they can be read offline.
 * Storage can be unavailable (private mode, blocked); then nothing is kept between reloads, and the app says so.
 * Signing out removes it all from the device (QA-D19): the queue and the job cache of every user, so a shared or
 * lost device keeps no job, address or note after sign-out. The field screen warns first if changes are unsent.
 */
export type FieldEvent =
  | { clientEventId: string; workOrderId: string; type: 'transition'; to: 'accepted' | 'declined' | 'in_progress' | 'on_hold' | 'completed'; reason?: string; occurredAt: string; geo?: { lat: number; lng: number; accuracyM?: number } }
  | { clientEventId: string; workOrderId: string; type: 'check_in'; occurredAt: string; geo?: { lat: number; lng: number; accuracyM?: number } }
  | { clientEventId: string; workOrderId: string; type: 'checklist'; items: Array<{ id: string; done: boolean }>; occurredAt: string }
  | { clientEventId: string; workOrderId: string; type: 'time_entry'; minutes: number; occurredAt: string };

export interface Queued {
  event: FieldEvent;
  label: string;
}
export interface SyncOutcome {
  clientEventId: string;
  status: 'applied' | 'rejected';
  code: string | null;
  detail: string | null;
}

const queueKey = (userId: string) => `vertex.field.queue.v1.${userId}`;
const jobsKey = (userId: string) => `vertex.field.jobs.v1.${userId}`;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadQueue = (userId: string) => read<Queued[]>(queueKey(userId), []);
export const saveQueue = (userId: string, q: Queued[]) => write(queueKey(userId), q);
export const loadJobs = <T>(userId: string) => read<{ at: string; jobs: T[] } | null>(jobsKey(userId), null);
export const saveJobs = <T>(userId: string, jobs: T[], at: string) => write(jobsKey(userId), { at, jobs });

const FIELD_PREFIX = 'vertex.field.';

/** Removes every field queue and job cache from this device (all users). Called on sign-out (QA-D19). */
export function clearFieldData() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(FIELD_PREFIX)) keys.push(k);
    }
    for (const k of keys) window.localStorage.removeItem(k);
  } catch {
    // Storage unavailable: nothing was kept.
  }
}

/** The queue left after the server's outcomes: every event with an outcome leaves; the rest stay, in order. */
export function settle(queue: Queued[], outcomes: SyncOutcome[]): { remaining: Queued[]; rejected: Array<Queued & { code: string | null; detail: string | null }> } {
  const byId = new Map(outcomes.map((o) => [o.clientEventId, o]));
  const remaining: Queued[] = [];
  const rejected: Array<Queued & { code: string | null; detail: string | null }> = [];
  for (const q of queue) {
    const o = byId.get(q.event.clientEventId);
    if (!o) remaining.push(q);
    else if (o.status === 'rejected') rejected.push({ ...q, code: o.code, detail: o.detail });
  }
  return { remaining, rejected };
}

/** A fetch that never reached the server (offline, DNS, dropped) as opposed to an HTTP error response. */
export const isNetworkError = (e: unknown) => e instanceof TypeError || (e instanceof Error && /network|fetch|load failed/i.test(e.message));
