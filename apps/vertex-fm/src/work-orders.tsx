/**
 * Work orders (SCR-210/211, VX-064 staff slice) on the real API (VX-043): list with status filter and cursor paging,
 * create, and a detail panel with the SLA, assignment, timeline and the coordinator's actions (verify, close, cancel).
 * Layout is PROPOSED (Urbanise's staff UI is UNKNOWN). Not in this slice: assignment dialog, triage queue, planner,
 * and the technician PWA (/field).
 */
import { DataTable, EmptyState, ErrorState, PageTitle, Skeleton, type Column, type PageResult } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';

interface WorkOrder {
  id: string;
  number: string;
  status: string;
  priority: string;
  category?: string;
  description: string;
  propertyId: string;
  slaState?: string;
  completeDueAt?: string;
  underWarranty?: boolean;
  assignment?: { assigneeName?: string | null; status?: string } | null;
}

const STATUSES = ['new', 'assigned', 'accepted', 'in_progress', 'on_hold', 'awaiting_approval', 'completed', 'verified', 'closed', 'cancelled'];
const NEXT_ACTIONS: Record<string, Array<{ to: string; label: string }>> = {
  completed: [{ to: 'verified', label: 'Verify' }],
  verified: [{ to: 'closed', label: 'Close' }],
};
const CANCELLABLE = new Set(['new', 'assigned', 'accepted', 'declined', 'in_progress', 'on_hold', 'awaiting_approval']);
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
/** The signed-in user's permissions in the active tenant (the shell loaded /me). The API enforces them anyway. */
function usePermissions() {
  const me = useQueryClient().getQueryData<{ permissions?: string[] }>(['me']);
  return new Set(me?.permissions ?? []);
}
const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

function NewWorkOrder({ onCreated }: { onCreated: (wo: WorkOrder) => void }) {
  const api = useApi();
  const properties = useQuery({
    queryKey: ['fm', 'property-options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/work-orders/property-options');
      if (error || !data) throw problemOf(error);
      return data.data ?? [];
    },
  });
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { propertyId: String(f.get('propertyId')), priority: String(f.get('priority')) as 'P1' | 'P2' | 'P3' | 'P4', category: String(f.get('category')), description: String(f.get('description')) };
    const { data, error: err } = await api.POST('/fm/work-orders', { body });
    if (err || !data) return setError(problemOf(err).detail ?? 'Could not create the work order');
    onCreated(data as WorkOrder);
  };
  const list = properties.data ?? [];
  if (properties.isPending) return <Skeleton label="Loading properties" />;
  if (properties.isError) return <ErrorState problem={properties.error as never} onRetry={() => void properties.refetch()} />;
  if (!list.length) return <EmptyState title="No properties you can raise work orders on" />;
  return (
    <form onSubmit={submit} aria-label="New work order" className="mb-4 grid max-w-xl gap-2 rounded border border-slate-200 bg-white p-4">
      <label className="text-sm">
        Property
        <select name="propertyId" required className="mt-1 block w-full rounded border px-2 py-1">
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Priority
        <select name="priority" defaultValue="P3" className="mt-1 block w-full rounded border px-2 py-1">
          {['P1', 'P2', 'P3', 'P4'].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Category
        <input name="category" required className="mt-1 block w-full rounded border px-2 py-1" />
      </label>
      <label className="text-sm">
        Description
        <textarea name="description" required className="mt-1 block w-full rounded border px-2 py-1" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="submit" className="justify-self-start rounded bg-blue-700 px-3 py-1 text-white">
        Create work order
      </button>
    </form>
  );
}

function Detail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const wo = useQuery({ queryKey: ['fm', 'wo', id], queryFn: async () => {
    const { data, error } = await api.GET('/fm/work-orders/{id}', { params: { path: { id } } });
    if (error || !data) throw problemOf(error);
    return data as WorkOrder & Record<string, unknown>;
  } });
  const events = useQuery({ queryKey: ['fm', 'wo', id, 'events'], queryFn: async () => (await api.GET('/fm/work-orders/{id}/events', { params: { path: { id } } })).data?.data ?? [] });
  const perms = usePermissions();
  const act = useMutation({
    mutationFn: async (to: string) => {
      const { data, error } = await api.POST('/fm/work-orders/{id}/transitions', { params: { path: { id } }, body: { to: to as 'verified', clientEventId: crypto.randomUUID() } });
      if (error) throw problemOf(error);
      return data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['fm', 'wo', id] });
      onChanged();
    },
  });
  if (wo.isPending) return <Skeleton label="Loading work order" />;
  if (wo.isError) return <ErrorState problem={wo.error as never} />;
  const w = wo.data;
  const actions = [
    ...(perms.has('fm.workorder.verify') ? (NEXT_ACTIONS[w.status] ?? []) : []),
    ...(CANCELLABLE.has(w.status) && perms.has('fm.workorder.manage') ? [{ to: 'cancelled', label: 'Cancel' }] : []),
  ];
  return (
    <section aria-label={`Work order ${w.number}`} className="rounded border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold">
        {w.number} · {w.status}
      </h2>
      <p className="mt-1 text-sm">{w.description}</p>
      <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
        <dt>Priority</dt>
        <dd>{w.priority}</dd>
        <dt>SLA</dt>
        <dd data-testid="sla">
          {w.slaState} · due {fmt(w.completeDueAt)}
        </dd>
        <dt>Assigned to</dt>
        <dd>{w.assignment?.assigneeName ?? 'Unassigned'}</dd>
        <dt>Warranty</dt>
        <dd>{w.underWarranty ? 'Under warranty' : 'No'}</dd>
      </dl>
      <div className="mt-3 flex gap-2">
        {actions.map((a) => (
          <button key={a.to} type="button" className="rounded border px-2 py-1 text-sm" disabled={act.isPending} onClick={() => act.mutate(a.to)}>
            {a.label}
          </button>
        ))}
      </div>
      {act.isError && <p role="alert" className="mt-2 text-sm text-red-700">{problemOf(act.error).detail}</p>}
      <h3 className="mt-4 text-sm font-semibold">Timeline</h3>
      <ol className="text-sm">
        {(events.data ?? []).map((e, i) => (
          <li key={i}>
            {fmt(e.occurredAt)} — {e.type}
            {e.to ? ` → ${e.to}` : ''}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function WorkOrdersPage() {
  const api = useApi();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [version, setVersion] = useState(0);
  const canCreate = usePermissions().has('fm.workorder.manage');
  const columns: Column<WorkOrder>[] = [
    { key: 'number', header: 'Number', cell: (w) => w.number },
    { key: 'priority', header: 'Priority', cell: (w) => w.priority },
    { key: 'status', header: 'Status', cell: (w) => w.status },
    { key: 'sla', header: 'SLA', cell: (w) => w.slaState ?? '—' },
    { key: 'description', header: 'Description', cell: (w) => w.description },
    { key: 'assignee', header: 'Assigned to', cell: (w) => w.assignment?.assigneeName ?? '—' },
  ] as Column<WorkOrder>[];
  const fetchPage = async (req: { cursor?: string; limit: number }): Promise<PageResult<WorkOrder>> => {
    const { data, error } = await api.GET('/fm/work-orders', { params: { query: { limit: req.limit, cursor: req.cursor, ...(status ? { status } : {}) } } });
    if (error || !data) throw problemOf(error);
    return { data: (data.data ?? []) as WorkOrder[], nextCursor: data.nextCursor ?? null };
  };
  return (
    <div>
      <div className="flex items-center gap-3">
        <PageTitle>Work orders</PageTitle>
        {canCreate && (
          <button type="button" className="rounded bg-blue-700 px-3 py-1 text-sm text-white" onClick={() => setCreating((c) => !c)}>
            {creating ? 'Close' : 'New work order'}
          </button>
        )}
        <label className="text-sm">
          Status{' '}
          <select aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border px-2 py-1">
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      {creating && (
        <NewWorkOrder
          onCreated={(wo) => {
            setCreating(false);
            setSelected(wo.id);
            setVersion((v) => v + 1);
          }}
        />
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <DataTable<WorkOrder>
          key={`${status}:${version}`}
          caption="Work orders"
          columns={columns}
          fetchPage={fetchPage}
          rowKey={(w) => w.id}
          onRowClick={(w) => setSelected(w.id)}
          empty={<EmptyState title="No work orders" />}
        />
        {selected && <Detail id={selected} onChanged={() => setVersion((v) => v + 1)} />}
      </div>
    </div>
  );
}
