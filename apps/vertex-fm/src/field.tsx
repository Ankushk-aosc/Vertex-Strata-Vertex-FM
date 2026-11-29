/**
 * Vertex Field app /field (BACKEND_AUDIT M10; FR-FM-10, SCR-251/252, NFR-13, US-33) for technicians and contractors,
 * outside the staff shell, on the real API. My jobs (GET /fm/me/work-orders, cached for offline reading); per job the
 * next steps for its status: accept or decline, check in (with location when the device gives it), start, tick the
 * checklist, log time, put on hold, resume, complete. Every step goes through the offline queue (field-queue.ts) to
 * POST /fm/me/sync: sent at once when online, kept and sent later when not, applied by the server at most once. A step
 * the server refuses is shown with its reason. Photos need a connection and the documents upload, which is not built
 * here; jobs whose category needs a photo (e.g. plumbing, electrical) cannot be completed from the field app yet.
 */
import { EmptyState, ErrorState, Skeleton } from '@vertex/shared-ui';
import { useApi, useQuery, useQueryClient, useRouter } from '@vertex/web-platform';
import { useCallback, useEffect, useState } from 'react';
import { type FieldEvent, type Queued, isNetworkError, loadJobs, loadQueue, saveJobs, saveQueue, settle } from './field-queue';

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string; status?: number }) : { detail: String(e) });

export interface Job {
  id: string;
  number: string;
  status: string;
  priority: string;
  category: string;
  description: string;
  holdReason?: string | null;
  completeDueAt?: string | null;
  checklist: Array<{ id: string; label: string; required?: boolean; done?: boolean }>;
  assignment: { scheduledStart?: string | null } | null;
}

const STATUS_LABEL: Record<string, string> = { assigned: 'Offered to you', accepted: 'Accepted', in_progress: 'In progress', on_hold: 'On hold', completed: 'Completed', declined: 'Declined' };

/** The device's position for a check-in, when it gives one quickly; never blocks the check-in. */
function position(): Promise<{ lat: number; lng: number; accuracyM?: number } | undefined> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
      () => resolve(undefined),
      { timeout: 5_000, maximumAge: 60_000 },
    );
  });
}

function JobCard({ job, pending, onQueue }: { job: Job; pending: number; onQueue: (label: string, make: (base: { clientEventId: string; workOrderId: string; occurredAt: string }) => FieldEvent | Promise<FieldEvent>) => void }) {
  const [minutes, setMinutes] = useState('');
  const [holdReason, setHoldReason] = useState('');
  const step = (label: string, to: 'accepted' | 'declined' | 'in_progress' | 'on_hold' | 'completed', extra: { reason?: string } = {}) => onQueue(label, (b) => ({ ...b, type: 'transition', to, ...extra }));
  const btn = 'vx-btn vx-btn-secondary';
  return (
    <li className="vx-card space-y-3 p-4" aria-label={`Job ${job.number}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-heading">
            {job.number} · {job.priority} · {job.category}
          </p>
          <p className="text-sm">{job.description}</p>
          {job.assignment?.scheduledStart ? <p className="text-xs text-muted">Scheduled {new Date(job.assignment.scheduledStart).toLocaleString()}</p> : null}
        </div>
        <span className="rounded bg-surface px-2 py-0.5 text-xs font-medium">{STATUS_LABEL[job.status] ?? job.status}</span>
      </div>
      {pending ? <p className="text-xs text-amber-800">{pending} change{pending === 1 ? '' : 's'} on this job waiting to sync</p> : null}
      {job.holdReason && job.status === 'on_hold' ? <p className="text-xs">On hold: {job.holdReason}</p> : null}
      <div className="flex flex-wrap gap-2">
        {job.status === 'assigned' ? (
          <>
            <button type="button" className="vx-btn vx-btn-primary" onClick={() => step('Accept', 'accepted')}>
              Accept
            </button>
            <button type="button" className={btn} onClick={() => step('Decline', 'declined')}>
              Decline
            </button>
          </>
        ) : null}
        {job.status === 'accepted' ? (
          <>
            <button type="button" className={btn} onClick={() => onQueue('Check in', async (b) => ({ ...b, type: 'check_in', geo: await position() }))}>
              Check in
            </button>
            <button type="button" className="vx-btn vx-btn-primary" onClick={() => step('Start work', 'in_progress')}>
              Start work
            </button>
          </>
        ) : null}
        {job.status === 'on_hold' ? (
          <button type="button" className="vx-btn vx-btn-primary" onClick={() => step('Resume', 'in_progress')}>
            Resume
          </button>
        ) : null}
      </div>
      {job.status === 'in_progress' ? (
        <div className="space-y-3">
          {job.checklist.length ? (
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">Checklist</legend>
              {job.checklist.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={Boolean(c.done)} onChange={(e) => onQueue(`${e.target.checked ? 'Tick' : 'Untick'} "${c.label}"`, (b) => ({ ...b, type: 'checklist', items: [{ id: c.id, done: e.target.checked }] }))} />
                  {c.label}
                  {c.required ? <span className="text-xs text-muted">(required)</span> : null}
                </label>
              ))}
            </fieldset>
          ) : null}
          <form
            aria-label={`Log time on ${job.number}`}
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const m = Number(minutes);
              if (!Number.isInteger(m) || m < 1) return;
              onQueue(`Log ${m} min`, (b) => ({ ...b, type: 'time_entry', minutes: m }));
              setMinutes('');
            }}
          >
            <label className="flex flex-col text-sm">
              Minutes worked
              <input type="number" min={1} max={1440} className="vx-input w-28" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </label>
            <button type="submit" className={btn}>
              Log time
            </button>
          </form>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col text-sm">
              Hold reason
              <input className="vx-input" maxLength={200} value={holdReason} onChange={(e) => setHoldReason(e.target.value)} placeholder="e.g. waiting for parts" />
            </label>
            <button type="button" className={btn} disabled={!holdReason.trim()} onClick={() => step('Put on hold', 'on_hold', { reason: holdReason.trim() })}>
              Put on hold
            </button>
            <button type="button" className="vx-btn vx-btn-primary" onClick={() => step('Complete', 'completed')}>
              Complete
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function FieldScreen({ userId }: { userId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [queue, setQueue] = useState<Queued[]>(() => loadQueue(userId));
  const [refused, setRefused] = useState<Array<{ label: string; detail: string | null }>>([]);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [cached] = useState(() => loadJobs<Job>(userId));

  const jobs = useQuery({
    queryKey: ['field', 'jobs'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/me/work-orders', { params: { query: { limit: 100 } as never } });
      if (error || !data) throw problemOf(error);
      const list = ((data as { data?: Job[] }).data ?? []) as Job[];
      saveJobs(userId, list, new Date().toISOString());
      return list;
    },
  });

  const store = useCallback(
    (q: Queued[]) => {
      setQueue(q);
      if (!saveQueue(userId, q)) setNotice('This device is not keeping changes between reloads (storage is unavailable).');
    },
    [userId],
  );

  /** Send the queue; keep it on a network failure; drop events with an outcome; show refusals. */
  const flush = useCallback(
    async (q: Queued[]) => {
      if (!q.length) return;
      setSyncing(true);
      try {
        const { data, error } = await api.POST('/fm/me/sync', { body: { events: q.map((x) => x.event) } });
        if (error || !data) {
          setNotice(problemOf(error).detail ?? problemOf(error).title ?? 'The changes could not be sent');
          return;
        }
        const { remaining, rejected } = settle(q, data.results);
        store(remaining);
        if (rejected.length) setRefused((r) => [...rejected.map((x) => ({ label: x.label, detail: x.detail })), ...r]);
        setNotice(undefined);
        void qc.invalidateQueries({ queryKey: ['field', 'jobs'] });
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        setNotice('Offline: your changes are saved on this device and will be sent when you are back online.');
      } finally {
        setSyncing(false);
      }
    },
    [api, qc, store],
  );

  useEffect(() => {
    const on = () => {
      setOnline(true);
      void flush(loadQueue(userId));
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [flush, userId]);

  const onQueue = useCallback(
    async (label: string, make: (base: { clientEventId: string; workOrderId: string; occurredAt: string }) => FieldEvent | Promise<FieldEvent>, workOrderId: string) => {
      const event = await make({ clientEventId: crypto.randomUUID(), workOrderId, occurredAt: new Date().toISOString() });
      const next = [...loadQueue(userId), { event, label: `${label}` }];
      store(next);
      if (online) await flush(next);
      else setNotice('Offline: your changes are saved on this device and will be sent when you are back online.');
    },
    [flush, online, store, userId],
  );

  const router = useRouter();
  // Signing out removes this device's queue and job cache (fmProduct.onSignOut, QA-D19). Unsent changes would be
  // lost, so the technician is asked first.
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const signOut = () => void (router.options.context as { auth: { logout(): Promise<void> } }).auth.logout();
  const logout = () => (queue.length ? setConfirmSignOut(true) : signOut());
  const list = jobs.data ?? (jobs.isError ? (cached?.jobs ?? null) : null);
  const pendingFor = (id: string) => queue.filter((q) => q.event.workOrderId === id).length;

  return (
    <div className="min-h-screen bg-surface">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white p-4">
        <p className="text-lg font-semibold text-heading">Vertex Field</p>
        <div className="flex items-center gap-3 text-sm">
          <span role="status" className={online ? 'text-emerald-700' : 'text-amber-800'}>
            {online ? 'Online' : 'Offline'}
          </span>
          <button type="button" className="rounded border border-slate-300 px-3 py-1" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        {confirmSignOut ? (
          <div role="alertdialog" aria-labelledby="signout-title" aria-describedby="signout-detail" className="space-y-3 rounded border border-red-200 bg-red-50 p-4 text-sm">
            <p id="signout-title" className="font-semibold text-red-900">
              {queue.length} change{queue.length === 1 ? ' has' : 's have'} not been sent
            </p>
            <p id="signout-detail" className="text-red-900">
              Signing out deletes {queue.length === 1 ? 'it' : 'them'} from this device. Go back online and sync first to keep {queue.length === 1 ? 'it' : 'them'}.
            </p>
            <div className="flex gap-2">
              <button type="button" className="rounded border border-slate-300 bg-white px-3 py-1" onClick={() => setConfirmSignOut(false)}>
                Stay signed in
              </button>
              <button type="button" className="rounded bg-red-700 px-3 py-1 text-white" onClick={signOut}>
                Sign out and delete
              </button>
            </div>
          </div>
        ) : null}
        <h1 className="text-2xl font-semibold text-heading">My jobs</h1>
        {queue.length ? (
          <div className="flex items-center justify-between rounded border border-amber-200 bg-amber-50 p-3 text-sm">
            <span>
              {queue.length} change{queue.length === 1 ? '' : 's'} waiting to sync
            </span>
            <button type="button" className="vx-btn vx-btn-secondary" disabled={syncing} onClick={() => void flush(queue)}>
              {syncing ? 'Syncing...' : 'Sync now'}
            </button>
          </div>
        ) : null}
        {notice ? <p className="text-sm text-slate-700">{notice}</p> : null}
        {refused.length ? (
          <div role="alert" className="vx-alert-error space-y-1">
            <p className="font-medium">Not accepted by the server:</p>
            <ul className="list-disc pl-5">
              {refused.map((r, i) => (
                <li key={i}>
                  {r.label}: {r.detail ?? 'refused'}
                </li>
              ))}
            </ul>
            <button type="button" className="text-xs underline" onClick={() => setRefused([])}>
              Dismiss
            </button>
          </div>
        ) : null}
        {jobs.isPending ? <Skeleton label="Loading your jobs" /> : null}
        {jobs.isError && !cached ? <ErrorState problem={problemOf(jobs.error) as never} onRetry={() => void jobs.refetch()} /> : null}
        {jobs.isError && cached ? <p className="text-sm text-amber-800">Showing your jobs as of {new Date(cached.at).toLocaleString()} (could not refresh).</p> : null}
        {list && list.length === 0 ? <EmptyState title="No jobs assigned to you" /> : null}
        {list && list.length ? (
          <ul className="space-y-3">
            {list.map((j) => (
              <JobCard key={j.id} job={j} pending={pendingFor(j.id)} onQueue={(label, make) => void onQueue(label, make, j.id)} />
            ))}
          </ul>
        ) : null}
      </main>
    </div>
  );
}

export function FieldPage() {
  const api = useApi();
  // No staff shell here: load GET /me under the shell's cache key.
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data, error } = await api.GET('/me');
      if (error || !data) throw problemOf(error);
      return data;
    },
  });
  if (me.isPending) return <Skeleton label="Loading" />;
  if (me.isError) return <ErrorState problem={problemOf(me.error) as never} onRetry={() => void me.refetch()} />;
  const perms = new Set<string>(me.data.permissions ?? []);
  if (!perms.has('fm.workorder.execute')) return <EmptyState title="The field app is for technicians and contractors" help="Your account has no jobs to carry out." />;
  return <FieldScreen userId={(me.data as { user?: { id?: string } }).user?.id ?? 'me'} />;
}
