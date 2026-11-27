/**
 * FM Ops Centre (DB-FM-01) & FM Analytics (DB-FM-02) wired to VX-046 APIs.
 * Layout from the separately built FM UI (docs/08-ux/UI_CONSOLIDATION.md): KPI tiles, status breakdown and cost
 * bars. Every figure comes from the API response; nothing is computed or filled in on the client.
 */
import { EmptyState, ErrorState, KPIRow, KPITile, PageHeader, Panel, Skeleton, StatusBadge, formatMoney } from '@vertex/shared-ui';
import { useApi, useQuery } from '@vertex/web-platform';
import { AlertTriangle, CalendarCheck, CheckCircle2, ClipboardList, Clock, Gauge, Inbox, ShieldAlert, Timer, Wallet } from 'lucide-react';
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
  /** null when the caller may not see suppliers (no supplier.manage / supplier.compliance.verify). */
  complianceAlerts: {
    activeSuppliers: number;
    nonCompliantCount: number;
    suppliers: Array<{ id: string; name: string; status: string }>;
  } | null;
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
const statusLabel = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
/** SLA percentages: 95 %+ on target, 80–95 % watch, below 80 % off target. The note text says which. */
const pctTone = (p: number) => (p >= 95 ? 'good' : p >= 80 ? 'warning' : 'bad');
const pctNote = (p: number) => (p >= 95 ? 'On target' : p >= 80 ? 'Below target' : 'Well below target');

function PropertyFilter({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: PropertyOption[] }) {
  return (
    <select aria-label="Filter by property" className="vx-input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All properties</option>
      {options.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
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
  const statuses = Object.entries(d.openByStatus).filter(([, n]) => n > 0);
  const maxStatus = Math.max(1, ...statuses.map(([, n]) => n));
  const slaTotal = d.sla.atRiskCount + d.sla.breachedCount;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ops centre"
        description={`Live operations as at ${d.asAt}`}
        actions={
          <>
            <PropertyFilter value={propertyId} onChange={setPropertyId} options={properties.data ?? []} />
            <select aria-label="Filter by priority" className="vx-input" value={priority} onChange={(e) => setPriority(e.target.value as '' | 'P1' | 'P2' | 'P3' | 'P4')}>
              <option value="">All priorities</option>
              <option value="P1">P1</option>
              <option value="P2">P2</option>
              <option value="P3">P3</option>
              <option value="P4">P4</option>
            </select>
          </>
        }
      />

      <KPIRow label="Key figures">
        <KPITile label="Open work orders" value={d.openTotal} icon={<ClipboardList className="h-5 w-5" />} />
        <KPITile
          label="Unassigned queue"
          value={d.unassignedCount}
          note={d.unassignedCount > 0 ? 'Waiting for a contractor' : 'Everything is assigned'}
          tone={d.unassignedCount > 0 ? 'warning' : 'good'}
          icon={<Inbox className="h-5 w-5" />}
        />
        <KPITile
          label="SLA at-risk / breached"
          value={`${d.sla.atRiskCount} / ${d.sla.breachedCount}`}
          note={d.sla.breachedCount > 0 ? `${d.sla.breachedCount} breached` : slaTotal > 0 ? `${d.sla.atRiskCount} at risk` : 'All within SLA'}
          tone={d.sla.breachedCount > 0 ? 'bad' : slaTotal > 0 ? 'warning' : 'good'}
          icon={<Timer className="h-5 w-5" />}
        />
        <KPITile
          label="Today PPM done"
          value={`${d.todayPlanned.done} / ${d.todayPlanned.total}`}
          note="Planned maintenance due today"
          tone={d.todayPlanned.total > 0 && d.todayPlanned.done === d.todayPlanned.total ? 'good' : 'neutral'}
          icon={<CalendarCheck className="h-5 w-5" />}
        />
      </KPIRow>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Open by status">
          {statuses.length === 0 ? (
            <EmptyState title="No open work orders" help="New and in-progress work orders will appear here." />
          ) : (
            <ul aria-label="Open work orders by status" className="space-y-3">
              {statuses.map(([status, n]) => (
                <li key={status} className="grid grid-cols-[7rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
                  <span className="truncate text-body">{statusLabel(status)}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                    <span className="block h-full rounded-full bg-teal-dark" style={{ width: `${(n / maxStatus) * 100}%` }} />
                  </span>
                  <span className="text-right font-semibold tabular-nums text-heading">{n}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex items-center gap-2 border-t border-surface-line pt-3 text-sm text-body">
            <Clock className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>
              <b className="text-heading">{d.awaitingApprovalCount}</b> awaiting client approval
            </span>
          </p>
        </Panel>

        <Panel title="SLA alerts" className="lg:col-span-2">
          {d.sla.alerts.length === 0 ? (
            <EmptyState title="No SLA alerts" help="No open work orders are currently at risk or breached." icon={<CheckCircle2 className="h-5 w-5" />} />
          ) : (
            <ul className="divide-y divide-surface-line text-sm">
              {d.sla.alerts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <AlertTriangle className={`h-4 w-4 shrink-0 ${a.slaState === 'breached' ? 'text-error' : 'text-warning'}`} aria-hidden="true" />
                    <strong className="text-heading">{a.number}</strong>
                    <span className="rounded bg-surface px-1.5 text-xs font-semibold text-body">{a.priority}</span>
                    <span className="truncate text-body">{a.description}</span>
                  </span>
                  <StatusBadge status={a.slaState} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {d.complianceAlerts && (
      <Panel title={`Supplier compliance alerts (${d.complianceAlerts.nonCompliantCount})`}>
        {d.complianceAlerts.suppliers.length === 0 ? (
          <EmptyState title="All active suppliers compliant" help="No compliance gaps detected." icon={<CheckCircle2 className="h-5 w-5" />} />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {d.complianceAlerts.suppliers.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-bg px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-error" aria-hidden="true" />
                  <span className="truncate text-heading">{s.name}</span>
                </span>
                <StatusBadge status={s.status} />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">{d.complianceAlerts.activeSuppliers} active suppliers checked</p>
      </Panel>
      )}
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
  const k = d.kpis;
  const maxCost = Math.max(1, ...d.costByProperty.map((r) => r.costCents));

  return (
    <div className="space-y-5">
      <PageHeader
        title="FM analytics"
        description={`${k.totalWorkOrders} work orders analysed · ${k.completedCount} completed`}
        actions={<PropertyFilter value={propertyId} onChange={setPropertyId} options={properties.data ?? []} />}
      />

      <KPIRow label="Service levels">
        <KPITile label="Completion SLA" value={`${k.slaCompletionPct}%`} note={pctNote(k.slaCompletionPct)} tone={pctTone(k.slaCompletionPct)} icon={<CheckCircle2 className="h-5 w-5" />} />
        <KPITile label="Response SLA" value={`${k.responseSlaPct}%`} note={pctNote(k.responseSlaPct)} tone={pctTone(k.responseSlaPct)} icon={<Timer className="h-5 w-5" />} />
        <KPITile label="PPM compliance" value={`${k.ppmCompliancePct}%`} note={pctNote(k.ppmCompliancePct)} tone={pctTone(k.ppmCompliancePct)} icon={<CalendarCheck className="h-5 w-5" />} />
        <KPITile label="Mean time to complete" value={`${k.meanTimeToCompleteHours} h`} note={`${k.assetFailuresCount} asset failures`} icon={<Gauge className="h-5 w-5" />} />
      </KPIRow>

      <Panel
        title="Cost by property"
        actions={
          <span className="inline-flex items-center gap-1.5 text-sm text-body">
            <Wallet className="h-4 w-4 text-muted" aria-hidden="true" />
            Total maintenance cost <b className="tabular-nums text-heading">{formatMoney(k.totalCostCents, d.currency)}</b>
          </span>
        }
      >
        {d.costByProperty.length === 0 ? (
          <EmptyState title="No work order cost data" help="Completed work orders will appear here." />
        ) : (
          <div className="-mx-5 -mb-5 overflow-x-auto">
            <table className="vx-table">
              <thead>
                <tr>
                  <th className="pl-5">Property</th>
                  <th className="w-2/5">Share of cost</th>
                  <th className="text-right">Work orders</th>
                  <th className="pr-5 text-right">Cost</th>
                </tr>
              </thead>
              <tbody>
                {d.costByProperty.map((row) => (
                  <tr key={row.propertyId}>
                    <td className="pl-5 font-medium text-heading">{row.propertyName}</td>
                    <td>
                      <span className="block h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${(row.costCents / maxCost) * 100}%` }} />
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{row.woCount}</td>
                    <td className="pr-5 text-right tabular-nums">{formatMoney(row.costCents, d.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
