/**
 * FM dispatch (VX-064, SCR-20x): unassigned work orders (status "new") and assignment to a contractor with an
 * optional schedule, on the real API (POST /fm/work-orders/{id}/assign; BR-FM-07 compliance is checked there).
 * The contractor list is GET /suppliers, which needs supplier.manage. In-house technicians come from GET /fm/technicians
 * (BACKEND_AUDIT M9), with trades and availability on the job's start date; trade matches are listed first.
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

interface TechnicianItem {
  id: string;
  name: string;
  trades: string[];
  availability: { date: string; workingMinutes: number | null; bookedMinutes: number; available: boolean | null };
}

/** "5 h free on 2026-12-01", "fully booked on …", or "no calendar" (availability unknown). */
export const availabilityText = (t: TechnicianItem) => {
  const a = t.availability;
  if (a.workingMinutes === null) return 'no calendar';
  if (!a.available) return a.workingMinutes === 0 ? `not working on ${a.date}` : `fully booked on ${a.date}`;
  const free = (a.workingMinutes - a.bookedMinutes) / 60;
  return `${Number.isInteger(free) ? free : free.toFixed(1)} h free on ${a.date}`;
};

/** Active technicians with their availability on a local date (BACKEND_AUDIT M9, GET /fm/technicians). */
function useTechnicians(date: string | undefined, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: ['fm', 'dispatch', 'technicians', date ?? 'today'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/technicians', { params: { query: { active: 'true', ...(date ? { date } : {}) } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies TechnicianItem[];
    },
  });
}

function AssignRow({ wo, suppliers, canListContractors, todays }: { wo: WorkOrderItem; suppliers: SupplierItem[]; canListContractors: boolean; todays: ReturnType<typeof useTechnicians> }) {
  const api = useApi();
  const qc = useQueryClient();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  // Availability is for the job's start date (local), or today's list (the page's) until a start is chosen. A row only
  // asks for its own list once it has a date, so a failed list is not refetched by every row (which looped).
  const day = start ? start.slice(0, 10) : undefined;
  const dated = useTechnicians(day, Boolean(day));
  const technicians = day ? dated : todays;
  const techs = [...(technicians.data ?? [])].sort((a, b) => Number(b.trades.includes(wo.category ?? '')) - Number(a.trades.includes(wo.category ?? '')) || a.name.localeCompare(b.name));
  const [mode, setMode] = useState<'technician' | 'contractor' | null>(null);
  const activeMode = mode ?? (techs.length ? 'technician' : 'contractor');
  const [technicianId, setTechnicianId] = useState('');
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const techId = technicianId || techs[0]?.id || '';
  const assign = useMutation({
    mutationFn: async () => {
      const scheduledStart = toIso(start);
      const scheduledEnd = toIso(end);
      const who = activeMode === 'technician' ? { technicianId: techId } : { supplierId };
      const { error } = await api.POST('/fm/work-orders/{id}/assign', {
        params: { path: { id: wo.id } },
        body: { ...who, ...(scheduledStart ? { scheduledStart } : {}), ...(scheduledEnd ? { scheduledEnd } : {}) },
      });
      if (error) throw problemOf(error);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['fm', 'dispatch'] }),
  });
  const ready = activeMode === 'technician' ? Boolean(techId) : Boolean(supplierId) && canListContractors;
  return (
    <li className="space-y-2 rounded border border-slate-200 p-3">
      <p className="text-sm">
        <span className="font-medium">{wo.number}</span> · {wo.priority}
        {wo.category ? ` · ${wo.category}` : ''} · {wo.description}
      </p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col">
          Assign to
          <select className="vx-input py-1.5" value={activeMode} onChange={(e) => setMode(e.target.value as 'technician' | 'contractor')}>
            <option value="technician" disabled={!techs.length}>
              In-house technician
            </option>
            <option value="contractor" disabled={!canListContractors || !suppliers.length}>
              Contractor
            </option>
          </select>
        </label>
        {activeMode === 'technician' ? (
          <label className="flex flex-col">
            Technician
            <select className="vx-input py-1.5" value={techId} onChange={(e) => setTechnicianId(e.target.value)}>
              {techs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.trades.join(', ')}
                  {wo.category && t.trades.includes(wo.category) ? ' (trade match)' : ''} · {availabilityText(t)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="flex flex-col">
            Contractor
            <select className="vx-input py-1.5" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.complianceStatus ? ` (${s.complianceStatus})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col">
          Start
          <input type="datetime-local" className="vx-input py-1.5" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="flex flex-col">
          End
          <input type="datetime-local" className="vx-input py-1.5" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <button type="button" className="vx-btn vx-btn-primary" disabled={!ready || assign.isPending} onClick={() => assign.mutate()}>
          {assign.isPending ? 'Assigning...' : `Assign ${wo.number}`}
        </button>
      </div>
      {technicians.isError ? (
        <p role="alert" className="text-xs text-rose-700">
          Technicians could not be loaded: {problemOf(technicians.error).detail ?? problemOf(technicians.error).title ?? 'error'}
        </p>
      ) : null}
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
  const technicians = useTechnicians(undefined);

  if (queue.isPending) return <Skeleton label="Loading unassigned work orders" />;
  if (queue.isError) return <ErrorState problem={queue.error as never} onRetry={() => void queue.refetch()} />;
  const noTechnicians = technicians.isSuccess && technicians.data.length === 0;

  return (
    <div className="space-y-6">
      <PageTitle>Dispatch</PageTitle>
      <p className="text-sm text-slate-600">Unassigned work orders. Assign an in-house technician (availability from their calendar) or a compliant contractor.</p>
      {queue.data.length === 0 ? (
        <EmptyState title="No unassigned work orders" />
      ) : technicians.isPending || (canListContractors && suppliers.isPending) ? (
        <Skeleton label="Loading technicians and contractors" />
      ) : canListContractors && suppliers.isError ? (
        <ErrorState problem={suppliers.error as never} onRetry={() => void suppliers.refetch()} />
      ) : noTechnicians && !canListContractors ? (
        <p role="status" className="text-sm">
          There are no active technicians, and assigning a contractor needs the supplier list, which needs the supplier.manage permission.
        </p>
      ) : noTechnicians && (suppliers.data ?? []).length === 0 ? (
        <EmptyState title="No active technicians or contractors" />
      ) : (
        <>
          {!canListContractors ? <p className="text-xs text-slate-600">Contractors are not listed: that needs the supplier.manage permission.</p> : null}
          <ul className="space-y-3">
            {queue.data.map((wo) => (
              <AssignRow key={wo.id} wo={wo} suppliers={suppliers.data ?? []} canListContractors={canListContractors} todays={technicians} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// Shown only with the menu permission (the API enforces fm.workorder.assign server-side).
export const DispatchPage = () => {
  const perms = permsOf(useQueryClient().getQueryData<{ permissions?: string[] }>(['me'])?.permissions);
  return perms.has('fm.workorder.assign') ? <DispatchScreen /> : <NotFoundState />;
};
