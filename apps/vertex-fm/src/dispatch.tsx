/**
 * FM dispatch (VX-064, SCR-20x): unassigned work orders (status "new") and assignment to a contractor with an
 * optional schedule, on the real API (POST /fm/work-orders/{id}/assign; BR-FM-07 compliance is checked there).
 * The contractor list is GET /suppliers, which needs supplier.manage. Assigning to an in-house technician is not
 * built: the API has no endpoint that lists technicians.
 */
import { EmptyState, ErrorState, NotFoundState, PageTitle, Skeleton } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { useState } from 'react';

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

interface WorkOrderItem {
  id: string;
  number: string;
  priority: string;
  category?: string;
  description: string;
}
interface SupplierItem {
  id: string;
  name: string;
  complianceStatus?: string;
}

const permsOf = (perms?: string[]) => new Set(perms ?? []);
/** A datetime-local value ("2026-12-01T09:00") as an ISO timestamp with offset, or undefined when empty. */
const toIso = (v: string) => (v ? new Date(v).toISOString() : undefined);

function AssignRow({ wo, suppliers }: { wo: WorkOrderItem; suppliers: SupplierItem[] }) {
  const api = useApi();
  const qc = useQueryClient();
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const assign = useMutation({
    mutationFn: async () => {
      const scheduledStart = toIso(start);
      const scheduledEnd = toIso(end);
      const { error } = await api.POST('/fm/work-orders/{id}/assign', {
        params: { path: { id: wo.id } },
        body: { supplierId, ...(scheduledStart ? { scheduledStart } : {}), ...(scheduledEnd ? { scheduledEnd } : {}) },
      });
      if (error) throw problemOf(error);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['fm', 'dispatch'] }),
  });
  return (
    <li className="space-y-2 rounded border border-slate-200 p-3">
      <p className="text-sm">
        <span className="font-medium">{wo.number}</span> · {wo.priority}
        {wo.category ? ` · ${wo.category}` : ''} · {wo.description}
      </p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col">
          Contractor
          <select className="rounded border border-slate-300 bg-white px-2 py-1" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.complianceStatus ? ` (${s.complianceStatus})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          Start
          <input type="datetime-local" className="rounded border border-slate-300 px-2 py-1" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="flex flex-col">
          End
          <input type="datetime-local" className="rounded border border-slate-300 px-2 py-1" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <button type="button" className="rounded bg-slate-900 px-3 py-1.5 text-white" disabled={!supplierId || assign.isPending} onClick={() => assign.mutate()}>
          {assign.isPending ? 'Assigning...' : `Assign ${wo.number}`}
        </button>
      </div>
      {assign.isError && (
        <p role="alert" className="text-xs text-rose-700">
          {problemOf(assign.error).detail ?? problemOf(assign.error).title ?? 'Assignment failed'}
        </p>
      )}
    </li>
  );
}

function DispatchScreen() {
  const api = useApi();
  const perms = permsOf(useQueryClient().getQueryData<{ permissions?: string[] }>(['me'])?.permissions);
  const canListContractors = perms.has('supplier.manage');
  const queue = useQuery({
    queryKey: ['fm', 'dispatch', 'queue'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/work-orders', { params: { query: { status: 'new', limit: 50 } } });
      if (error || !data) throw problemOf(error);
      return (data.data ?? []) as WorkOrderItem[];
    },
  });
  const suppliers = useQuery({
    queryKey: ['fm', 'dispatch', 'suppliers'],
    enabled: canListContractors,
    queryFn: async () => {
      const { data, error } = await api.GET('/suppliers', { params: { query: { status: 'active', limit: 100 } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: SupplierItem[] }).data ?? []) as SupplierItem[];
    },
  });

  if (queue.isPending) return <Skeleton label="Loading unassigned work orders" />;
  if (queue.isError) return <ErrorState problem={queue.error as never} onRetry={() => void queue.refetch()} />;

  return (
    <div className="space-y-6">
      <PageTitle>Dispatch</PageTitle>
      <p className="text-sm text-slate-600">Unassigned work orders. Assigning to an in-house technician isn’t available yet.</p>
      {queue.data.length === 0 ? (
        <EmptyState title="No unassigned work orders" />
      ) : !canListContractors ? (
        <p role="status" className="text-sm">Assigning a contractor needs the supplier list, which needs the supplier.manage permission.</p>
      ) : suppliers.isPending ? (
        <Skeleton label="Loading contractors" />
      ) : suppliers.isError ? (
        <ErrorState problem={suppliers.error as never} onRetry={() => void suppliers.refetch()} />
      ) : suppliers.data.length === 0 ? (
        <EmptyState title="No active contractors" />
      ) : (
        <ul className="space-y-3">
          {queue.data.map((wo) => (
            <AssignRow key={wo.id} wo={wo} suppliers={suppliers.data} />
          ))}
        </ul>
      )}
    </div>
  );
}

// Shown only with the menu permission (the API enforces fm.workorder.assign server-side).
export const DispatchPage = () => {
  const perms = permsOf(useQueryClient().getQueryData<{ permissions?: string[] }>(['me'])?.permissions);
  return perms.has('fm.workorder.assign') ? <DispatchScreen /> : <NotFoundState />;
};
