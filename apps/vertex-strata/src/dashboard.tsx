/**
 * Strata Dashboard (DB-ST-01) & Aged Debtors Report (RPT-ST-01) wired to VX-070 APIs.
 * Layout from the separately built Strata UI (docs/08-ux/UI_CONSOLIDATION.md): KPI tiles, arrears ageing bars and
 * a ranked arrears list. Every figure comes from the API response; the API returns no history, so there is no trend
 * chart. Aged Debtors downloads come from the API's own CSV and PDF formats.
 */
import { EmptyState, ErrorState, KPIRow, KPITile, PageHeader, Panel, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { AlertTriangle, Banknote, CheckCircle2, Download, FileText, Landmark } from 'lucide-react';
import { useState } from 'react';
import { saveFile, allPages, problemOf } from './shared';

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


/**
 * Horizontal bars for a few categorical amounts. Each bar's amount is printed beside it, so the length is never the
 * only way to read the value.
 */
function AmountBars({ rows, currency, label }: { rows: Array<{ key: string; label: string; cents: number; tone?: string }>; currency: string; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="truncate text-body">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
            <span className={`block h-full rounded-full ${r.tone ?? 'bg-teal-dark'}`} style={{ width: `${(r.cents / max) * 100}%` }} />
          </span>
          <span className="text-right font-semibold tabular-nums text-heading">{formatMoney(r.cents, currency)}</span>
        </li>
      ))}
    </ul>
  );
}

export function StrataDashboardPage() {
  const api = useApi();
  const firstName = useQueryClient().getQueryData<{ user?: { name?: string } }>(['me'])?.user?.name?.split(/\s+/)[0];
  const [schemeId, setSchemeId] = useState<string>('');

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      return allPages<SchemeItem>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
    },
  });

  const dashboard = useQuery({
    queryKey: ['strata', 'dashboard', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/dashboard', { params: { query: schemeId ? { schemeId } : {} } });
      if (error || !data) throw problemOf(error);
      return data satisfies DashboardData;
    },
  });

  if (dashboard.isPending) return <Skeleton label="Loading Strata dashboard" />;
  if (dashboard.isError) return <ErrorState problem={dashboard.error as never} onRetry={() => void dashboard.refetch()} />;

  const d = dashboard.data;
  const cur = d.currency;
  const b = d.kpis.arrearsBuckets;
  const selected = (schemes.data ?? []).find((s) => s.id === schemeId);

  return (
    <div className="space-y-5">
      {/* Hero banner from the approved design (FE-01); the welcome uses the signed-in user's name. */}
      <section className="relative flex min-h-[170px] items-center justify-between overflow-hidden rounded-2xl border border-[#D5E5F2] bg-white shadow-[0_2px_8px_rgba(8,41,74,0.04)]">
        <img src="/assets/user-hero-banner.jpg" alt="" className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-right" />
        <div className="pointer-events-none absolute inset-0 w-[65%] bg-gradient-to-r from-white via-white/85 to-transparent" aria-hidden="true" />
        <div className="relative z-10 flex max-w-[70%] flex-col py-4 pl-6 sm:max-w-[60%] sm:pl-8">
          <div className="flex items-stretch gap-3">
            <span className="w-[3.5px] shrink-0 rounded-full bg-[#00B5A4] shadow-[0_0_6px_rgba(0,181,164,0.3)]" aria-hidden="true" />
            <div className="flex flex-col">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#008F87]">{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</p>
              <h1 className="mt-1 text-xl font-black leading-[1.25] tracking-tight text-[#102747] sm:text-[23px]">Strata dashboard</h1>
              <p className="mt-1 text-xs font-medium text-[#5A7184]">
                {selected ? `${selected.name} (${selected.registrationNo})` : 'All schemes'} · as at {d.asAt}
              </p>
            </div>
          </div>
        </div>
        <label className="relative z-10 mr-5 self-start pt-4 text-xs font-semibold text-[#102747]">
          <span className="sr-only">Scheme</span>
          <select aria-label="Filter by scheme" className="rounded-lg border border-[#D5E5F2] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#102747] shadow-sm" value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            <option value="">All schemes</option>
            {(schemes.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.registrationNo})
              </option>
            ))}
          </select>
        </label>
      </section>

      <KPIRow label="Key figures">
        <KPITile
          label="Total arrears"
          value={formatMoney(d.kpis.arrearsTotalCents, cur)}
          note={b.days91plus > 0 ? `${formatMoney(b.days91plus, cur)} over 90 days` : 'Nothing over 90 days'}
          tone={b.days91plus > 0 ? 'bad' : d.kpis.arrearsTotalCents > 0 ? 'warning' : 'good'}
          icon={<AlertTriangle className="h-5 w-5" />}
        />
        <KPITile
          label="Paid in full"
          value={`${d.kpis.paidInFullPct}%`}
          note={`${d.kpis.paidLots} of ${d.kpis.totalLots} lots`}
          tone="good"
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <KPITile label="Trust cash" value={formatMoney(d.kpis.trustCashCents, cur)} note="Across trust bank accounts" icon={<Landmark className="h-5 w-5" />} />
        <KPITile
          label="Invoices pending"
          value={d.kpis.pendingInvoicesCount}
          note={`${formatMoney(d.kpis.pendingInvoicesCents, cur)} awaiting approval or payment`}
          tone={d.kpis.pendingInvoicesCount > 0 ? 'warning' : 'neutral'}
          icon={<FileText className="h-5 w-5" />}
        />
      </KPIRow>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Arrears ageing">
          <AmountBars
            label="Arrears by age"
            currency={cur}
            rows={[
              { key: '1-30', label: '1–30 days', cents: b.days1to30, tone: 'bg-accent' },
              { key: '31-60', label: '31–60 days', cents: b.days31to60, tone: 'bg-[#C98A1E]' },
              { key: '61-90', label: '61–90 days', cents: b.days61to90, tone: 'bg-warning' },
              { key: '91+', label: '91+ days', cents: b.days91plus, tone: 'bg-error' },
            ]}
          />
        </Panel>

        <Panel title="Top schemes by arrears">
          {d.topSchemesByArrears.length === 0 ? (
            <EmptyState title="No schemes yet" help="Create a scheme to see portfolio arrears." />
          ) : (
            <div className="-mx-5 -mb-5 overflow-x-auto">
              <table className="vx-table">
                <thead>
                  <tr>
                    <th className="pl-5">Scheme</th>
                    <th>Registration</th>
                    <th className="pr-5 text-right">Overdue arrears</th>
                  </tr>
                </thead>
                <tbody>
                  {d.topSchemesByArrears.map((s) => (
                    <tr key={s.schemeId}>
                      <td className="pl-5 font-medium text-heading">{s.name}</td>
                      <td>{s.registrationNo}</td>
                      <td className="pr-5 text-right tabular-nums">{formatMoney(s.arrearsCents, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Needs attention">
        <ul className="grid gap-3 sm:grid-cols-2">
          <li className="flex items-center gap-3 rounded-lg bg-surface-bg p-3">
            <Banknote className="h-5 w-5 shrink-0 text-teal-dark" aria-hidden="true" />
            <span className="text-sm text-body">
              <b className="text-heading">{d.kpis.unreconciledBankCount}</b> unreconciled bank lines
            </span>
          </li>
          <li className="flex items-center gap-3 rounded-lg bg-surface-bg p-3">
            <FileText className="h-5 w-5 shrink-0 text-teal-dark" aria-hidden="true" />
            <span className="text-sm text-body">
              <b className="text-heading">{d.kpis.pendingInvoicesCount}</b> supplier invoices pending
            </span>
          </li>
        </ul>
      </Panel>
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
      return allPages<SchemeItem>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
    },
  });

  const activeSchemeId = selectedScheme || schemes.data?.[0]?.id || '';

  const report = useQuery({
    queryKey: ['strata', 'aged-debtors', activeSchemeId, excludeUnpresented],
    enabled: Boolean(activeSchemeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/reports/aged-debtors', {
        params: { query: { schemeId: activeSchemeId, excludeUnpresented, format: 'json' } },
      });
      if (error || !data) throw problemOf(error);
      return data satisfies AgedDebtorsReport;
    },
  });

  // Downloads: the API renders the CSV or PDF; the browser only saves it.
  const download = useMutation({
    mutationFn: async (format: 'csv' | 'pdf') => {
      const { data, error } = await api.GET('/strata/reports/aged-debtors', {
        params: { query: { schemeId: activeSchemeId, excludeUnpresented, format } },
        parseAs: 'blob',
      });
      // Not `instanceof Blob`: a Blob from another realm (e.g. the runtime's fetch) is still a Blob.
      if (error || !data || typeof (data as Blob).size !== 'number') throw problemOf(error);
      saveFile(`aged-debtors-${activeSchemeId}.${format}`, data as Blob);
      return format;
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeSchemeId) return <EmptyState title="No schemes available" help="Create a strata scheme to run the Aged Debtors report." />;

  const r = report.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title="Aged Debtors"
        description={r ? `${r.schemeName} (${r.registrationNo}) · as at ${r.asAt}` : 'RPT-ST-01'}
        actions={
          <>
            <select aria-label="Select scheme" className="vx-input" value={activeSchemeId} onChange={(e) => setSelectedScheme(e.target.value)}>
              {(schemes.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-body">
              <input type="checkbox" className="h-4 w-4 accent-teal-dark" checked={excludeUnpresented} onChange={(e) => setExcludeUnpresented(e.target.checked)} />
              Excludes Unpresented Transactions
            </label>
            <button type="button" className="vx-btn vx-btn-secondary" disabled={!r || download.isPending} onClick={() => download.mutate('csv')}>
              <Download className="h-4 w-4" aria-hidden="true" />
              CSV
            </button>
            <button type="button" className="vx-btn vx-btn-secondary" disabled={!r || download.isPending} onClick={() => download.mutate('pdf')}>
              <Download className="h-4 w-4" aria-hidden="true" />
              PDF
            </button>
          </>
        }
      />
      {download.isError && (
        <p role="alert" className="vx-alert-error">
          {(download.error as { detail?: string }).detail ?? 'The download failed.'}
        </p>
      )}

      {report.isPending && <Skeleton label="Loading Aged Debtors report" />}
      {report.isError && <ErrorState problem={report.error as never} onRetry={() => void report.refetch()} />}
      {r && (
        <>
          <KPIRow label="Report totals">
            <KPITile label="Total overdue" value={formatMoney(r.grandTotal.totalCents, r.currency)} tone={r.grandTotal.totalCents > 0 ? 'warning' : 'good'} />
            <KPITile label="Levies" value={formatMoney(r.levyTotal.totalCents, r.currency)} note={`${r.levyRows.length} lots`} />
            <KPITile label="Sundry" value={formatMoney(r.sundryTotal.totalCents, r.currency)} note={`${r.sundryRows.length} lots`} />
            <KPITile label="Over 90 days" value={formatMoney(r.grandTotal.days91plus, r.currency)} tone={r.grandTotal.days91plus > 0 ? 'bad' : 'good'} />
          </KPIRow>
          {r.levyRows.length === 0 && r.sundryRows.length === 0 ? (
            <EmptyState title="No overdue debtors" help="All lots are up to date as at the selected date." />
          ) : (
            <div className="vx-table-wrap">
              <table className="vx-table">
                <thead>
                  <tr>
                    <th>Lot</th>
                    <th>Unit</th>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Level</th>
                    <th className="text-right">1–30</th>
                    <th className="text-right">31–60</th>
                    <th className="text-right">61–90</th>
                    <th className="text-right">91+</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {[...r.levyRows, ...r.sundryRows].map((row) => (
                    <tr key={`${row.lotId}-${row.chargeGroup}`}>
                      <td className="font-medium text-heading">{row.lotNumber}</td>
                      <td>{row.unitLabel ?? '—'}</td>
                      <td>{row.ownerName}</td>
                      <td>{row.chargeGroup}</td>
                      <td>L{row.debtorLevel}</td>
                      <td className="text-right tabular-nums">{formatMoney(row.days1to30, r.currency)}</td>
                      <td className="text-right tabular-nums">{formatMoney(row.days31to60, r.currency)}</td>
                      <td className="text-right tabular-nums">{formatMoney(row.days61to90, r.currency)}</td>
                      <td className="text-right tabular-nums">{formatMoney(row.days91plus, r.currency)}</td>
                      <td className="text-right font-semibold tabular-nums text-heading">{formatMoney(row.totalCents, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={9}>Grand Total ({r.note})</td>
                    <td className="text-right tabular-nums">{formatMoney(r.grandTotal.totalCents, r.currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
