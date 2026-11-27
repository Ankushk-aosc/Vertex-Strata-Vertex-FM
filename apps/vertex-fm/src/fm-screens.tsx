/**
 * FM staff screens (VX-064) wired to real APIs:
 * Requests/Triage (SCR-209), 52-week Planner (SCR-208), PPM Plans, Assets (SCR-204),
 * Asset Lifecycle Plans (SCR-206) with plan detail, publish and CAPEX export (VX-047), Properties (SCR-202).
 */
import { EmptyState, ErrorState, NotFoundState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { type ReactNode, useState } from 'react';

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

type Priority = 'P1' | 'P2' | 'P3' | 'P4';
interface ServiceRequestItem {
  id: string;
  number: string;
  category: string;
  description: string;
  status: string;
  workOrderId: string | null;
}

function RequestsScreen() {
  const api = useApi();
  const qc = useQueryClient();
  const [priorities, setPriorities] = useState<Record<string, Priority>>({});
  const requests = useQuery({
    queryKey: ['fm', 'service-requests'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/service-requests');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: ServiceRequestItem[] }).data ?? []);
    },
  });

  // Triage keeps the request's own category and converts it into a work order (convert: true).
  const triage = useMutation({
    mutationFn: async (r: ServiceRequestItem) => {
      const { data, error } = await api.POST('/fm/service-requests/{id}/triage', {
        params: { path: { id: r.id } },
        body: { priority: priorities[r.id] ?? 'P3', category: r.category, convert: true },
      });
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
      {triage.isError && <p role="alert" className="text-xs text-rose-700">{problemOf(triage.error).detail ?? 'Triage failed'}</p>}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        {requests.data.length === 0 ? <EmptyState title="No service requests" /> : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Request</th>
                <th className="py-2">Category</th>
                <th className="py-2">Description</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Triage</th>
              </tr>
            </thead>
            <tbody>
              {requests.data.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-2 font-medium">{r.number}</td>
                  <td className="py-2">{r.category}</td>
                  <td className="py-2">{r.description}</td>
                  <td className="py-2">{r.status}</td>
                  <td className="py-2 text-right">
                    {r.status === 'new' ? (
                      <span className="inline-flex items-center gap-2">
                        <select aria-label={`Priority for ${r.number}`} className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs" value={priorities[r.id] ?? 'P3'} onChange={(e) => setPriorities((p) => ({ ...p, [r.id]: e.target.value as Priority }))}>
                          {(['P1', 'P2', 'P3', 'P4'] as const).map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                        <button type="button" className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-50" disabled={triage.isPending} onClick={() => triage.mutate(r)}>
                          Convert to work order
                        </button>
                      </span>
                    ) : r.workOrderId ? 'Work order created' : null}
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

function PlannerScreen() {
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

function MaintenancePlansScreen() {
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

function AssetsScreen() {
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

interface AssetPlanDetail {
  id: string;
  name: string;
  status: string;
  yearlyCapex: Array<{ year: number; totalCents: number }>;
  lines: Array<{ id: string; assetName: string | null; assetCode: string | null; year: number; action: string; costCents: number; priority: number }>;
}

/** Saves text as a file in the browser (the CAPEX export). */
function saveFile(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function AssetPlanDetailPanel({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const plan = useQuery({
    queryKey: ['fm', 'asset-plans', id],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/asset-plans/{id}', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data as unknown as AssetPlanDetail;
    },
  });
  const publish = useMutation({
    mutationFn: async () => {
      const { error } = await api.POST('/fm/asset-plans/{id}/publish', { params: { path: { id } } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['fm', 'asset-plans'] }),
  });
  // CAPEX export (VX-047): the API builds the CSV or JSON; the browser saves it.
  const exportPlan = useMutation({
    mutationFn: async (format: 'csv' | 'json') => {
      const { data, error } = await api.GET('/fm/asset-plans/{id}/export', { params: { path: { id }, query: { format } }, parseAs: 'text' });
      if (error || typeof data !== 'string') throw problemOf(error);
      saveFile(`asset-plan-${id}.${format}`, format === 'csv' ? 'text/csv' : 'application/json', data);
      return format;
    },
  });

  if (plan.isPending) return <Skeleton label="Loading plan" />;
  if (plan.isError) return <ErrorState problem={plan.error as never} onRetry={() => void plan.refetch()} />;
  const p = plan.data;
  return (
    <section aria-labelledby="plan-heading" className="space-y-4 rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="plan-heading" className="text-base font-semibold">
          {p.name} ({p.status})
        </h2>
        <div className="flex gap-2">
          {p.status === 'draft' && (
            <button type="button" className="rounded bg-slate-900 px-3 py-1 text-sm text-white" disabled={publish.isPending} onClick={() => publish.mutate()}>
              Publish
            </button>
          )}
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" disabled={exportPlan.isPending} onClick={() => exportPlan.mutate('csv')}>
            Export CSV
          </button>
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" disabled={exportPlan.isPending} onClick={() => exportPlan.mutate('json')}>
            Export JSON
          </button>
        </div>
      </div>
      {publish.isError && <p role="alert" className="text-xs text-rose-700">{problemOf(publish.error).detail ?? 'Publish failed'}</p>}
      {exportPlan.isError && <p role="alert" className="text-xs text-rose-700">{problemOf(exportPlan.error).detail ?? 'Export failed'}</p>}
      {exportPlan.isSuccess && <p className="text-xs text-emerald-700">Exported {exportPlan.data.toUpperCase()}.</p>}
      <table className="w-full text-left text-sm">
        <caption className="text-left text-sm font-medium text-slate-700">Yearly CAPEX</caption>
        <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Year</th><th className="py-2 text-right">Total</th></tr></thead>
        <tbody>
          {p.yearlyCapex.map((y) => <tr key={y.year} className="border-b border-slate-100"><td className="py-2">{y.year}</td><td className="py-2 text-right">{formatMoney(y.totalCents, 'AUD')}</td></tr>)}
        </tbody>
      </table>
      {p.lines.length === 0 ? <EmptyState title="No plan lines" /> : (
        <table className="w-full text-left text-sm">
          <caption className="text-left text-sm font-medium text-slate-700">Plan lines</caption>
          <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Year</th><th className="py-2">Asset</th><th className="py-2">Action</th><th className="py-2">Priority</th><th className="py-2 text-right">Cost</th></tr></thead>
          <tbody>
            {p.lines.map((l) => <tr key={l.id} className="border-b border-slate-100"><td className="py-2">{l.year}</td><td className="py-2">{l.assetName ?? l.assetCode ?? '—'}</td><td className="py-2">{l.action}</td><td className="py-2">{l.priority}</td><td className="py-2 text-right">{formatMoney(l.costCents, 'AUD')}</td></tr>)}
          </tbody>
        </table>
      )}
    </section>
  );
}

function AssetPlansScreen() {
  const api = useApi();
  const [openId, setOpenId] = useState('');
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
              {plans.data.map((p) => (
                <tr key={p.id} className="border-b border-slate-100">
                  <td className="py-2">
                    <button type="button" className="text-left text-blue-700 underline" onClick={() => setOpenId(p.id)}>{p.name}</button>
                  </td>
                  <td className="py-2">{p.startYear}</td>
                  <td className="py-2">{p.horizonYears} yrs</td>
                  <td className="py-2">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {openId && <AssetPlanDetailPanel key={openId} id={openId} />}
    </div>
  );
}

function PropertiesScreen() {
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

// Each screen is shown only with its menu permission (the API enforces the same permissions server-side).
function Gate({ anyOf, children }: { anyOf: string[]; children: ReactNode }) {
  const perms = new Set(useQueryClient().getQueryData<{ permissions?: string[] }>(['me'])?.permissions ?? []);
  return anyOf.some((p) => perms.has(p)) ? <>{children}</> : <NotFoundState />;
}
export const RequestsPage = () => (
  <Gate anyOf={['fm.request.triage']}>
    <RequestsScreen />
  </Gate>
);
export const PlannerPage = () => (
  <Gate anyOf={['fm.maintenanceplan.manage']}>
    <PlannerScreen />
  </Gate>
);
export const MaintenancePlansPage = () => (
  <Gate anyOf={['fm.maintenanceplan.manage']}>
    <MaintenancePlansScreen />
  </Gate>
);
export const AssetsPage = () => (
  <Gate anyOf={['fm.asset.read']}>
    <AssetsScreen />
  </Gate>
);
export const AssetPlansPage = () => (
  <Gate anyOf={['fm.assetplan.manage']}>
    <AssetPlansScreen />
  </Gate>
);
export const PropertiesPage = () => (
  <Gate anyOf={['fm.property.manage']}>
    <PropertiesScreen />
  </Gate>
);
