/**
 * Strata Dashboard (DB-ST-01) & Aged Debtors Report (RPT-ST-01) wired to VX-070 APIs.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useQuery } from '@vertex/web-platform';
import { useState } from 'react';

interface SchemeItem {
  id: string;
  name: string;
  registrationNo: string;
}

interface DashboardData {
  asAt: string;
  currency: string;
  kpis: {
    arrearsTotalCents: number;
    arrearsBuckets: { days1to30: number; days31to60: number; days61to90: number; days91plus: number };
    paidInFullPct: number;
    paidLots: number;
    totalLots: number;
    trustCashCents: number;
    pendingInvoicesCount: number;
    pendingInvoicesCents: number;
    unreconciledBankCount: number;
  };
  topSchemesByArrears: Array<{ schemeId: string; name: string; registrationNo: string; arrearsCents: number }>;
}

interface AgedDebtorRow {
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  ownerName: string;
  chargeGroup: 'Levy' | 'Sundry';
  debtorLevel: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days91plus: number;
  totalCents: number;
}

interface AgedDebtorsReport {
  schemeId: string;
  schemeName: string;
  registrationNo: string;
  asAt: string;
  currency: string;
  excludeUnpresented: boolean;
  note: string;
  levyRows: AgedDebtorRow[];
  levyTotal: { totalCents: number };
  sundryRows: AgedDebtorRow[];
  sundryTotal: { totalCents: number };
  grandTotal: { days1to30: number; days31to60: number; days61to90: number; days91plus: number; totalCents: number };
}

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

function KpiCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-2 text-2xl font-semibold text-slate-900">{children}</div>
    </div>
  );
}

export function StrataDashboardPage() {
  const api = useApi();
  const [schemeId, setSchemeId] = useState<string>('');

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: SchemeItem[] }).data ?? []) as SchemeItem[];
    },
  });

  const dashboard = useQuery({
    queryKey: ['strata', 'dashboard', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/dashboard', { params: { query: schemeId ? { schemeId } : {} } });
      if (error || !data) throw problemOf(error);
      return data as unknown as DashboardData;
    },
  });

  if (dashboard.isPending) return <Skeleton label="Loading Strata dashboard" />;
  if (dashboard.isError) return <ErrorState problem={dashboard.error as never} onRetry={() => void dashboard.refetch()} />;

  const d = dashboard.data;
  const cur = d.currency || 'AUD';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <PageTitle>Strata dashboard</PageTitle>
          <p className="text-xs text-slate-500">As at {d.asAt}</p>
        </div>
        <label className="text-sm text-slate-700">
          Scheme:{' '}
          <select aria-label="Filter by scheme" className="ml-2 rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            <option value="">All schemes</option>
            {(schemes.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.registrationNo})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Total arrears">{formatMoney(d.kpis.arrearsTotalCents, cur)}</KpiCard>
        <KpiCard label="Paid in full">
          {d.kpis.paidInFullPct}% <span className="text-xs font-normal text-slate-500">({d.kpis.paidLots}/{d.kpis.totalLots} lots)</span>
        </KpiCard>
        <KpiCard label="Trust cash">{formatMoney(d.kpis.trustCashCents, cur)}</KpiCard>
        <KpiCard label="Invoices pending">
          {d.kpis.pendingInvoicesCount}
        </KpiCard>
        <KpiCard label="Unreconciled bank lines">{d.kpis.unreconciledBankCount}</KpiCard>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Arrears ageing buckets</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <div><span className="text-xs text-slate-500">1–30 days</span><div className="font-medium">{formatMoney(d.kpis.arrearsBuckets.days1to30, cur)}</div></div>
          <div><span className="text-xs text-slate-500">31–60 days</span><div className="font-medium">{formatMoney(d.kpis.arrearsBuckets.days31to60, cur)}</div></div>
          <div><span className="text-xs text-slate-500">61–90 days</span><div className="font-medium">{formatMoney(d.kpis.arrearsBuckets.days61to90, cur)}</div></div>
          <div><span className="text-xs text-slate-500">91+ days</span><div className="font-medium">{formatMoney(d.kpis.arrearsBuckets.days91plus, cur)}</div></div>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Top schemes by arrears</h2>
        {d.topSchemesByArrears.length === 0 ? (
          <EmptyState title="No schemes yet" help="Create a scheme to see portfolio arrears." />
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Scheme</th>
                <th className="py-2">Registration</th>
                <th className="py-2 text-right">Overdue arrears</th>
              </tr>
            </thead>
            <tbody>
              {d.topSchemesByArrears.map((s) => (
                <tr key={s.schemeId} className="border-b border-slate-100">
                  <td className="py-2 font-medium text-slate-900">{s.name}</td>
                  <td className="py-2 text-slate-600">{s.registrationNo}</td>
                  <td className="py-2 text-right">{formatMoney(s.arrearsCents, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function AgedDebtorsPage() {
  const api = useApi();
  const [selectedScheme, setSelectedScheme] = useState<string>('');
  const [excludeUnpresented, setExcludeUnpresented] = useState(true);

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: SchemeItem[] }).data ?? []) as SchemeItem[];
    },
  });

  const activeSchemeId = selectedScheme || schemes.data?.[0]?.id || '';

  const report = useQuery({
    queryKey: ['strata', 'aged-debtors', activeSchemeId, excludeUnpresented],
    enabled: Boolean(activeSchemeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/reports/{key}', {
        params: { path: { key: 'aged-debtors' }, query: { schemeId: activeSchemeId, excludeUnpresented, format: 'json' } },
      });
      if (error || !data) throw problemOf(error);
      return data as unknown as AgedDebtorsReport;
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeSchemeId) return <EmptyState title="No schemes available" help="Create a strata scheme to run the Aged Debtors report." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <PageTitle>Aged Debtors</PageTitle>
          <p className="text-xs text-slate-500">{report.data ? `${report.data.schemeName} (${report.data.registrationNo}) · as at ${report.data.asAt}` : 'RPT-ST-01'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Select scheme" className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={activeSchemeId} onChange={(e) => setSelectedScheme(e.target.value)}>
            {(schemes.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-sm text-slate-700">
            <input type="checkbox" checked={excludeUnpresented} onChange={(e) => setExcludeUnpresented(e.target.checked)} />
            Excludes Unpresented Transactions
          </label>
        </div>
      </div>

      {report.isPending && <Skeleton label="Loading Aged Debtors report" />}
      {report.isError && <ErrorState problem={report.error as never} onRetry={() => void report.refetch()} />}
      {report.data && (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          {report.data.levyRows.length === 0 && report.data.sundryRows.length === 0 ? (
            <EmptyState title="No overdue debtors" help="All lots are up to date as at the selected date." />
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Lot</th>
                  <th className="py-2">Unit</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Type</th>
                  <th className="py-2">Level</th>
                  <th className="py-2 text-right">1–30</th>
                  <th className="py-2 text-right">31–60</th>
                  <th className="py-2 text-right">61–90</th>
                  <th className="py-2 text-right">91+</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {[...report.data.levyRows, ...report.data.sundryRows].map((r) => (
                  <tr key={`${r.lotId}-${r.chargeGroup}`} className="border-b border-slate-100">
                    <td className="py-2">{r.lotNumber}</td>
                    <td className="py-2">{r.unitLabel ?? '—'}</td>
                    <td className="py-2">{r.ownerName}</td>
                    <td className="py-2">{r.chargeGroup}</td>
                    <td className="py-2">L{r.debtorLevel}</td>
                    <td className="py-2 text-right">{formatMoney(r.days1to30, report.data.currency)}</td>
                    <td className="py-2 text-right">{formatMoney(r.days31to60, report.data.currency)}</td>
                    <td className="py-2 text-right">{formatMoney(r.days61to90, report.data.currency)}</td>
                    <td className="py-2 text-right">{formatMoney(r.days91plus, report.data.currency)}</td>
                    <td className="py-2 text-right font-medium">{formatMoney(r.totalCents, report.data.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-300 font-semibold">
                  <td colSpan={9} className="py-2">Grand Total ({report.data.note})</td>
                  <td className="py-2 text-right">{formatMoney(report.data.grandTotal.totalCents, report.data.currency)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
