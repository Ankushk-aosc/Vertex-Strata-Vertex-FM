/**
 * Vertex FM customer portal /fm-portal (BACKEND_AUDIT M10; OPS_CENTRE_AND_PORTAL.md "Customer portal", SCR-261,
 * EV-084) for fm_client users, outside the staff shell, on the real API:
 * - My requests (GET /fm/portal/requests) and a request's status timeline (GET /fm/portal/requests/{id}): what happened
 *   and when, never who or where.
 * - Raise a request (POST /fm/portal/requests) on one of the caller's properties (GET /fm/work-orders/property-options).
 * - Approvals: the shared Approvals screen (the client approves within its limit).
 * Not built: client self-serve reports, comments on a request, photos on a new request, per-client branding.
 */
import { EmptyState, ErrorState, Skeleton } from '@vertex/shared-ui';
import { ApprovalsPage, useApi, useMutation, useQuery, useQueryClient, useRouter } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; errors?: Array<{ message: string }> }) : { detail: String(e) });
const errorText = (e: unknown, fallback: string) => {
  const p = problemOf(e);
  return p.errors?.map((x) => x.message).join('; ') || p.detail || fallback;
};

// Screen types; API results are checked against them with `satisfies`, so they cannot drift from OPENAPI.yaml.
interface PortalRequest {
  id: string;
  number: string;
  propertyName: string;
  category: string;
  description: string;
  status: 'submitted' | 'triaged' | 'converted' | 'rejected' | 'duplicate' | 'closed';
  createdAt: string;
  requestedByMe: boolean;
  workOrder: { id: string; number: string; status: string; scheduledStart: string | null; completedAt: string | null } | null;
}
interface PortalRequestDetail extends PortalRequest {
  timeline: Array<{ at: string | null; step: string; detail: string | null }>;
  completion: { photos: number; minutesOnSite: number } | null;
}
type Tab = 'requests' | 'raise' | 'approvals';

/** The status a client reads: the work order's when there is one, otherwise the request's. */
const shownStatus = (r: PortalRequest) => {
  if (r.workOrder) return { completed: 'Completed', verified: 'Completed', closed: 'Closed', cancelled: 'Cancelled', in_progress: 'In progress', on_hold: 'On hold' }[r.workOrder.status] ?? 'Scheduled';
  return { submitted: 'Submitted', triaged: 'Being reviewed', converted: 'Scheduled', rejected: 'Not accepted', duplicate: 'Duplicate', closed: 'Closed' }[r.status];
};
const when = (s: string | null) => (s ? new Date(s).toLocaleString() : '');

function RequestDetail({ id }: { id: string }) {
  const api = useApi();
  const d = useQuery({
    queryKey: ['fm-portal', 'request', id],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/portal/requests/{id}', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data satisfies PortalRequestDetail;
    },
  });
  if (d.isPending) return <Skeleton label="Loading the request" />;
  if (d.isError) return <ErrorState problem={problemOf(d.error) as never} onRetry={() => void d.refetch()} />;
  const r = d.data;
  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      <ol className="space-y-1 text-sm" aria-label={`Timeline of ${r.number}`}>
        {r.timeline.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="w-44 shrink-0 text-xs text-muted">{when(s.at)}</span>
            <span>
              {s.step}
              {s.detail ? <span className="text-muted"> · {s.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      {r.completion && (r.workOrder?.status === 'completed' || r.workOrder?.status === 'verified' || r.workOrder?.status === 'closed') ? (
        <p className="text-xs text-muted">
          {r.completion.minutesOnSite} minutes on site · {r.completion.photos} photo{r.completion.photos === 1 ? '' : 's'}
        </p>
      ) : null}
    </div>
  );
}

function RequestsTab() {
  const api = useApi();
  const [open, setOpen] = useState<string>();
  const list = useQuery({
    queryKey: ['fm-portal', 'requests'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/portal/requests');
      if (error || !data) throw problemOf(error);
      return data.data satisfies PortalRequest[];
    },
  });
  if (list.isPending) return <Skeleton label="Loading your requests" />;
  if (list.isError) return <ErrorState problem={problemOf(list.error) as never} onRetry={() => void list.refetch()} />;
  if (!list.data.length) return <EmptyState title="No requests yet" help="Raise a request and follow it here." />;
  return (
    <ul className="space-y-3" aria-label="My requests">
      {list.data.map((r) => (
        <li key={r.id} className="vx-card space-y-2 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-medium text-heading">
                {r.number} · {r.propertyName} · {r.category}
              </p>
              <p className="text-sm">{r.description}</p>
              <p className="text-xs text-muted">
                Raised {when(r.createdAt)}
                {r.requestedByMe ? ' by you' : ''}
                {r.workOrder?.scheduledStart ? ` · scheduled ${when(r.workOrder.scheduledStart)}` : ''}
              </p>
            </div>
            <span className="rounded bg-surface px-2 py-0.5 text-xs font-medium">{shownStatus(r)}</span>
          </div>
          <button type="button" className="text-sm underline" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? undefined : r.id)}>
            {open === r.id ? 'Hide progress' : 'Show progress'}
          </button>
          {open === r.id ? <RequestDetail id={r.id} /> : null}
        </li>
      ))}
    </ul>
  );
}

function RaiseTab({ onRaised }: { onRaised: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const [err, setErr] = useState<string>();
  const properties = useQuery({
    queryKey: ['fm-portal', 'properties'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/work-orders/property-options');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; name: string }> }).data ?? []) as Array<{ id: string; name: string }>;
    },
  });
  const raise = useMutation({
    mutationFn: async (body: { propertyId: string; category: string; description: string; accessConsent?: { granted: boolean; window?: string } }) => {
      const { data, error } = await api.POST('/fm/portal/requests', { body });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: () => {
      setErr(undefined);
      void qc.invalidateQueries({ queryKey: ['fm-portal', 'requests'] });
      onRaised();
    },
    onError: (e) => setErr(errorText(e, 'The request could not be raised')),
  });
  if (properties.isPending) return <Skeleton label="Loading your properties" />;
  if (properties.isError) return <ErrorState problem={problemOf(properties.error) as never} onRetry={() => void properties.refetch()} />;
  if (!properties.data.length) return <EmptyState title="No properties to raise requests for" help="Ask your facilities manager to give your account access to your properties." />;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const consent = f.get('consent') === 'on';
    const window = String(f.get('window') ?? '').trim();
    raise.mutate({ propertyId: String(f.get('propertyId')), category: String(f.get('category')), description: String(f.get('description')).trim(), ...(consent ? { accessConsent: { granted: true, ...(window ? { window } : {}) } } : {}) });
  };
  return (
    <form onSubmit={submit} aria-label="Raise a request" className="vx-card space-y-3 p-5">
      <label className="block text-sm">
        Property
        <select name="propertyId" className="vx-input mt-1 w-full">
          {properties.data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        What kind of problem
        <select name="category" className="vx-input mt-1 w-full">
          {['cleaning', 'plumbing', 'electrical', 'hvac', 'security', 'grounds', 'general'].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Describe it
        <textarea name="description" required maxLength={4000} rows={4} className="vx-input mt-1 w-full" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="consent" /> Staff may enter to fix it
      </label>
      <label className="block text-sm">
        Access window (optional)
        <input name="window" maxLength={200} className="vx-input mt-1 w-full" placeholder="e.g. weekdays after 9am" />
      </label>
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
      <button type="submit" className="vx-btn vx-btn-primary" disabled={raise.isPending}>
        Raise request
      </button>
    </form>
  );
}

export function FmPortalPage() {
  const api = useApi();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('requests');
  // No staff shell here: load GET /me under the shell's cache key (the shared Approvals screen reads it).
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data, error } = await api.GET('/me');
      if (error || !data) throw problemOf(error);
      return data;
    },
  });
  const logout = () => void (router.options.context as { auth: { logout(): Promise<void> } }).auth.logout();
  if (me.isPending) return <Skeleton label="Loading" />;
  if (me.isError) return <ErrorState problem={problemOf(me.error) as never} onRetry={() => void me.refetch()} />;
  const perms = new Set<string>(me.data.permissions ?? []);
  const tabs: Array<[Tab, string]> = [
    ['requests', 'My requests'],
    ...(perms.has('fm.request.create') ? ([['raise', 'Raise a request']] as Array<[Tab, string]>) : []),
    ...(perms.has('fm.approval.decide') ? ([['approvals', 'Approvals']] as Array<[Tab, string]>) : []),
  ];
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between p-4">
          <p className="text-lg font-semibold text-heading">Vertex FM customer portal</p>
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" onClick={logout}>
            Sign out
          </button>
        </div>
        <nav aria-label="Portal" className="mx-auto flex max-w-4xl gap-1 px-4">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} className={`border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-teal-dark font-semibold text-heading' : 'border-transparent text-slate-600'}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {!perms.has('fm.request.create') ? (
          <EmptyState title="The customer portal is for FM clients" help="Your account cannot raise or follow requests here." />
        ) : tab === 'requests' ? (
          <>
            <h1 className="text-2xl font-semibold text-heading">My requests</h1>
            <RequestsTab />
          </>
        ) : tab === 'raise' ? (
          <>
            <h1 className="text-2xl font-semibold text-heading">Raise a request</h1>
            <RaiseTab onRaised={() => setTab('requests')} />
          </>
        ) : (
          <ApprovalsPage />
        )}
      </main>
    </div>
  );
}
