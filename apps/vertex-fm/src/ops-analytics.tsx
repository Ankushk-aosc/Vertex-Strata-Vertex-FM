/**
 * FM Ops Centre (DB-FM-01) & FM Analytics (DB-FM-02) wired to VX-046 APIs.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useQuery } from '@vertex/web-platform';
import { useState } from 'react';

interface PropertyOption {
  id: string;
  name: string;
}

interface OpsCentreData {
  asAt: string;
  openTotal: number;
  openByStatus: Record<string, number>;
  unassignedCount: number;
  awaitingApprovalCount: number;
  sla: {
    atRiskCount: number;
    breachedCount: number;
    alerts: Array<{ id: string; number: string; priority: string; status: string; slaState: string; description: string }>;
  };
  todayPlanned: { total: number; done: number };
  complianceAlerts: {
    activeSuppliers: number;
    nonCompliantCount: number;
    suppliers: Array<{ id: string; name: string; status: string }>;
  };
}

interface FmAnalyticsData {
  currency: string;
  kpis: {
    totalWorkOrders: number;
    completedCount: number;
    slaCompletionPct: number;
    responseSlaPct: number;
    ppmCompliancePct: number;
    meanTimeToCompleteHours: number;
    totalCostCents: number;
    assetFailuresCount: number;
  };
  costByProperty: Array<{ propertyId: string; propertyName: string; costCents: number; woCount: number }>;
}

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-2 text-2xl font-semibold text-slate-900">{value}</div>
    </div>
  );
}

export function OpsCentrePage() {
  const api = useApi();
  const [propertyId, setPropertyId] = useState('');
  const [priority, setPriority] = useState<'' | 'P1' | 'P2' | 'P3' | 'P4'>('');

  const properties = useQuery({
    queryKey: ['fm', 'property-options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/work-orders/property-options');
      if (error || !data) throw problemOf(error);
      return (data.data ?? []) as PropertyOption[];
    },
  });

  const ops = useQuery({
    queryKey: ['fm', 'ops-centre', propertyId, priority],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/ops-centre', {
        params: { query: { ...(propertyId ? { propertyId } : {}), ...(priority ? { priority } : {}) } },
      });
      if (error || !data) throw problemOf(error);
      return data as unknown as OpsCentreData;
    },
  });

  if (ops.isPending) return <Skeleton label="Loading Ops Centre" />;
  if (ops.isError) return <ErrorState problem={ops.error as never} onRetry={() => void ops.refetch()} />;

  const d = ops.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <PageTitle>Ops centre</PageTitle>
          <p className="text-xs text-slate-500">Live operations as at {d.asAt}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filter by property" className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
            <option value="">All properties</option>
            {(properties.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select aria-label="Filter by priority" className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={priority} onChange={(e) => setPriority(e.target.value as '' | 'P1' | 'P2' | 'P3' | 'P4')}>
            <option value="">All priorities</option>
            <option value="P1">P1</option>
            <option value="P2">P2</option>
            <option value="P3">P3</option>
            <option value="P4">P4</option>
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile label="Open work orders" value={d.openTotal} />
        <Tile label="Unassigned queue" value={d.unassignedCount} />
        <Tile label="Awaiting approval" value={d.awaitingApprovalCount} />
        <Tile label="SLA at-risk / breached" value={`${d.sla.atRiskCount} / ${d.sla.breachedCount}`} />
        <Tile label="Today PPM done" value={`${d.todayPlanned.done} / ${d.todayPlanned.total}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">SLA alerts</h2>
          {d.sla.alerts.length === 0 ? (
            <EmptyState title="No SLA alerts" help="No open work orders are currently at risk or breached." />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.sla.alerts.map((a) => (
                <li key={a.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span><strong>{a.number}</strong> ({a.priority}) — {a.description}</span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{a.slaState}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Supplier compliance alerts ({d.complianceAlerts.nonCompliantCount})</h2>
          {d.complianceAlerts.suppliers.length === 0 ? (
            <EmptyState title="All active suppliers compliant" help="No compliance gaps detected." />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.complianceAlerts.suppliers.map((s) => (
                <li key={s.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span>{s.name}</span>
                  <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">{s.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function FmAnalyticsPage() {
  const api = useApi();
  const [propertyId, setPropertyId] = useState('');

  const properties = useQuery({
    queryKey: ['fm', 'property-options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/work-orders/property-options');
      if (error || !data) throw problemOf(error);
      return (data.data ?? []) as PropertyOption[];
    },
  });

  const analytics = useQuery({
    queryKey: ['fm', 'analytics', propertyId],
    queryFn: async () => {
      const { data, error } = await api.GET('/fm/analytics', { params: { query: propertyId ? { propertyId } : {} } });
      if (error || !data) throw problemOf(error);
      return data as unknown as FmAnalyticsData;
    },
  });

  if (analytics.isPending) return <Skeleton label="Loading FM analytics" />;
  if (analytics.isError) return <ErrorState problem={analytics.error as never} onRetry={() => void analytics.refetch()} />;

  const d = analytics.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <PageTitle>FM analytics</PageTitle>
          <p className="text-xs text-slate-500">{d.kpis.totalWorkOrders} work orders analysed</p>
        </div>
        <select aria-label="Filter by property" className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
          <option value="">All properties</option>
          {(properties.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile label="Completion SLA" value={`${d.kpis.slaCompletionPct}%`} />
        <Tile label="Response SLA" value={`${d.kpis.responseSlaPct}%`} />
        <Tile label="PPM compliance" value={`${d.kpis.ppmCompliancePct}%`} />
        <Tile label="Mean time to complete" value={`${d.kpis.meanTimeToCompleteHours} h`} />
        <Tile label="Total maintenance cost" value={formatMoney(d.kpis.totalCostCents, d.currency)} />
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Cost by property</h2>
        {d.costByProperty.length === 0 ? (
          <EmptyState title="No work order cost data" help="Completed work orders will appear here." />
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Property</th>
                <th className="py-2 text-right">Work orders</th>
                <th className="py-2 text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {d.costByProperty.map((row) => (
                <tr key={row.propertyId} className="border-b border-slate-100">
                  <td className="py-2 font-medium text-slate-900">{row.propertyName}</td>
                  <td className="py-2 text-right">{row.woCount}</td>
                  <td className="py-2 text-right">{formatMoney(row.costCents, d.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
