/**
 * FM staff screens (VX-064) wired to real APIs:
 * Requests/Triage (SCR-209), 52-week Planner (SCR-208), PPM Plans, Assets (SCR-204),
 * Asset Lifecycle Plans (SCR-206), Properties (SCR-202).
 */
import { EmptyState, ErrorState, PageTitle, Skeleton } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { useState } from 'react';

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

export function RequestsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const requests = useQuery({
    queryKey: ['fm', 'service-requests'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/service-requests');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; title: string; category?: string; status: string; priority?: string }> }).data ?? []);
    },
  });

  const triage = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await api.POST('/fm/service-requests/{id}/triage', { params: { path: { id } }, body: { priority: 'P3', category: 'general' } });
      if (error) throw problemOf(error);
      return data;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['fm', 'service-requests'] }),
  });

  if (requests.isPending) return <Skeleton label="Loading service requests" />;
  if (requests.isError) return <ErrorState problem={requests.error as never} onRetry={() => void requests.refetch()} />;

  return (
    <div className="space-y-6">
      <PageTitle>Service requests</PageTitle>
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {requests.data.length === 0 ? <EmptyState title="No service requests" /> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Title</th><th className="py-2">Status</th><th className="py-2 text-right">Action</th></tr></thead>
            <tbody>
              {requests.data.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-2 font-medium">{r.title}</td>
                  <td className="py-2">{r.status}</td>
                  <td className="py-2 text-right">
                    {r.status === 'new' && (
                      <button type="button" className="rounded bg-slate-900 px-2 py-1 text-xs text-white" onClick={() => triage.mutate(r.id)}>Convert to WO</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function PlannerPage() {
  const api = useApi();
  const [propertyId, setPropertyId] = useState('');
  const planner = useQuery({
    queryKey: ['fm', 'planner-52', propertyId],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/planner/52-week', { params: { query: propertyId ? { propertyId } : {} } });
      if (error || !data) throw problemOf(error);
      return ((data as { items?: Array<{ scheduleId: string; planName: string; dueDate: string; status: string; priority: string }> }).items ?? []);
    },
  });

  if (planner.isPending) return <Skeleton label="Loading 52-week planner" />;
  if (planner.isError) return <ErrorState problem={planner.error as never} onRetry={() => void planner.refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>52-week planner</PageTitle>
        <input aria-label="Filter by property ID" className="rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Property UUID (optional)" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} />
      </div>
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {planner.data.length === 0 ? <EmptyState title="No scheduled PPM occurrences" /> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Plan</th><th className="py-2">Due date</th><th className="py-2">Priority</th><th className="py-2">Status</th></tr></thead>
            <tbody>
              {planner.data.map((i) => <tr key={i.scheduleId} className="border-b border-slate-100"><td className="py-2">{i.planName}</td><td className="py-2">{i.dueDate}</td><td className="py-2">{i.priority}</td><td className="py-2">{i.status}</td></tr>)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function MaintenancePlansPage() {
  const api = useApi();
  const plans = useQuery({
    queryKey: ['fm', 'maintenance-plans'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/maintenance-plans');
      if (error || !data) throw problemOf(error);
      return ((data as { items?: Array<{ id: string; name: string; rrule: string; priority: string; active: boolean }> }).items ?? []);
    },
  });

  if (plans.isPending) return <Skeleton label="Loading PPM plans" />;
  if (plans.isError) return <ErrorState problem={plans.error as never} onRetry={() => void plans.refetch()} />;

  return (
    <div className="space-y-6">
      <PageTitle>PPM plans</PageTitle>
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {plans.data.length === 0 ? <EmptyState title="No maintenance plans" /> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Name</th><th className="py-2">RRULE</th><th className="py-2">Priority</th></tr></thead>
            <tbody>
              {plans.data.map((p) => <tr key={p.id} className="border-b border-slate-100"><td className="py-2">{p.name}</td><td className="py-2 font-mono text-xs">{p.rrule}</td><td className="py-2">{p.priority}</td></tr>)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function AssetsPage() {
  const api = useApi();
  const assets = useQuery({
    queryKey: ['fm', 'assets'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/assets');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; code: string; name: string; condition?: number; status: string }> }).data ?? []);
    },
  });

  if (assets.isPending) return <Skeleton label="Loading assets" />;
  if (assets.isError) return <ErrorState problem={assets.error as never} onRetry={() => void assets.refetch()} />;

  return (
    <div className="space-y-6">
      <PageTitle>Assets</PageTitle>
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {assets.data.length === 0 ? <EmptyState title="No assets" /> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Code</th><th className="py-2">Name</th><th className="py-2">Condition</th><th className="py-2">Status</th></tr></thead>
            <tbody>
              {assets.data.map((a) => <tr key={a.id} className="border-b border-slate-100"><td className="py-2 font-mono text-xs">{a.code}</td><td className="py-2">{a.name}</td><td className="py-2">{a.condition ?? '—'}</td><td className="py-2">{a.status}</td></tr>)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function AssetPlansPage() {
  const api = useApi();
  const plans = useQuery({
    queryKey: ['fm', 'asset-plans'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/asset-plans');
      if (error || !data) throw problemOf(error);
      return ((data as { items?: Array<{ id: string; name: string; startYear: number; horizonYears: number; status: string }> }).items ?? []);
    },
  });

  if (plans.isPending) return <Skeleton label="Loading lifecycle plans" />;
  if (plans.isError) return <ErrorState problem={plans.error as never} onRetry={() => void plans.refetch()} />;

  return (
    <div className="space-y-6">
      <PageTitle>Lifecycle planning</PageTitle>
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {plans.data.length === 0 ? <EmptyState title="No lifecycle plans" /> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Name</th><th className="py-2">Start year</th><th className="py-2">Horizon</th><th className="py-2">Status</th></tr></thead>
            <tbody>
              {plans.data.map((p) => <tr key={p.id} className="border-b border-slate-100"><td className="py-2">{p.name}</td><td className="py-2">{p.startYear}</td><td className="py-2">{p.horizonYears} yrs</td><td className="py-2">{p.status}</td></tr>)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function PropertiesPage() {
  const api = useApi();
  const props = useQuery({
    queryKey: ['fm', 'properties'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/properties');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; name: string; code?: string | null }> }).data ?? []);
    },
  });

  if (props.isPending) return <Skeleton label="Loading properties" />;
  if (props.isError) return <ErrorState problem={props.error as never} onRetry={() => void props.refetch()} />;

  return (
    <div className="space-y-6">
      <PageTitle>Properties & locations</PageTitle>
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {props.data.length === 0 ? <EmptyState title="No properties" /> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Name</th><th className="py-2">Code</th></tr></thead>
            <tbody>
              {props.data.map((p) => <tr key={p.id} className="border-b border-slate-100"><td className="py-2">{p.name}</td><td className="py-2">{p.code ?? '—'}</td></tr>)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
