/**
 * Strata Reports screen (BACKEND_AUDIT M8; REPORT_SPECIFICATION.md RPT-ST-01..10, RR-01): Aged Debtors (its own
 * page, RPT-ST-01) and the nine reports that share the StrataReport shape, on the real API. Each report asks only for
 * its own parameters, shows its sections, totals and notes, and downloads the API's own CSV or PDF.
 */
import { EmptyState, ErrorState, PageHeader, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery } from '@vertex/web-platform';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { AgedDebtorsPage } from './dashboard';
import { PermissionGate, allPages, problemOf, saveFile } from './shared';

type Cell = string | number | null;
type Row = Record<string, Cell>;
// Screen type; the API result is checked against it with `satisfies`, so it cannot drift from OPENAPI.yaml.
interface StrataReport {
  key: string;
  title: string;
  schemeName: string;
  registrationNo: string;
  currency: string;
  printedAt: string;
  parameters: Record<string, string | number | boolean | null>;
  columns: Array<{ key: string; label: string; kind: 'text' | 'money' | 'number' | 'date' }>;
  sections: Array<{ title: string | null; rows: Row[]; total: Row | null }>;
  total: Row | null;
  notes: string[];
}

type Param = 'scheme' | 'lot' | 'bankAccount' | 'period' | 'asAt' | 'fiscalYear' | 'range';
interface Def {
  key: string;
  label: string;
  params: Param[];
}
export const REPORTS: Def[] = [
  { key: 'levy-register', label: 'Levy register', params: ['scheme', 'range'] },
  { key: 'owner-statement', label: 'Owner statement', params: ['scheme', 'lot', 'range'] },
  { key: 'trial-balance', label: 'Trial balance', params: ['scheme', 'asAt'] },
  { key: 'income-expenditure', label: 'Income and expenditure', params: ['scheme', 'fiscalYear'] },
  { key: 'balance-sheet', label: 'Balance sheet', params: ['scheme', 'asAt'] },
  { key: 'budget-vs-actual', label: 'Budget vs actual', params: ['scheme', 'fiscalYear'] },
  { key: 'bank-reconciliation', label: 'Bank reconciliation', params: ['scheme', 'bankAccount', 'period'] },
  { key: 'creditors-aged', label: 'Creditors aged', params: ['scheme', 'asAt'] },
  { key: 'strata-roll', label: 'Strata roll', params: ['scheme', 'asAt'] },
];

const label = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function ReportView({ def }: { def: Def }) {
  const api = useApi();
  const [schemeId, setSchemeId] = useState('');
  const [lotId, setLotId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [asAt, setAsAt] = useState('');
  const [fiscalYear, setFiscalYear] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const needs = (p: Param) => def.params.includes(p);

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: () => allPages<{ id: string; name: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } })),
  });
  const scheme = schemeId || schemes.data?.[0]?.id || '';
  const lots = useQuery({
    queryKey: ['strata', 'lots', scheme],
    enabled: needs('lot') && Boolean(scheme),
    queryFn: () => allPages<{ id: string; lotNumber: string; unitLabel: string | null }>((query) => api.GET('/strata/schemes/{id}/lots', { params: { path: { id: scheme }, query: query as never } })),
  });
  const accounts = useQuery({
    queryKey: ['strata', 'bank-accounts', scheme],
    enabled: needs('bankAccount') && Boolean(scheme),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/bank-accounts', { params: { path: { id: scheme } } });
      if (error || !data) throw problemOf(error);
      return data.data as Array<{ id: string; bank: string; bsb: string; accountLast4: string }>;
    },
  });
  const lot = lotId || lots.data?.[0]?.id || '';
  const account = bankAccountId || accounts.data?.[0]?.id || '';

  // The query the API expects for this report; null until its required parameters are known.
  const query: Record<string, string> | null = (() => {
    const q: Record<string, string> = {};
    if (needs('lot')) {
      if (!lot) return null;
      q.lotId = lot;
    } else if (needs('bankAccount')) {
      if (!account) return null;
      q.bankAccountId = account;
      q.period = period;
    } else {
      if (!scheme) return null;
      q.schemeId = scheme;
    }
    if (needs('asAt') && asAt) q.asAt = asAt;
    if (needs('fiscalYear') && fiscalYear) q.fiscalYear = fiscalYear;
    if (needs('range') && from) q.from = from;
    if (needs('range') && to) q.to = to;
    return q;
  })();
  const path = `/strata/reports/${def.key}` as '/strata/reports/trial-balance';
  const report = useQuery({
    queryKey: ['strata', 'report', def.key, query],
    enabled: query !== null,
    retry: false,
    queryFn: async () => {
      const { data, error } = await api.GET(path, { params: { query: { ...query, format: 'json' } as never } });
      // format=json: the JSON body (the spec also lists the CSV and PDF renderings of this operation).
      if (error || !data || typeof data !== 'object') throw problemOf(error);
      return data satisfies StrataReport;
    },
  });
  const download = useMutation({
    mutationFn: async (format: 'csv' | 'pdf') => {
      const { data, error } = await api.GET(path, { params: { query: { ...query, format } as never }, parseAs: 'blob' });
      if (error || !data || typeof (data as Blob).size !== 'number') throw problemOf(error);
      saveFile(`${def.key}-${report.data?.printedAt ?? 'report'}.${format}`, data as Blob);
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={problemOf(schemes.error)} onRetry={() => void schemes.refetch()} />;
  if (!scheme) return <EmptyState title="No schemes available" help="Create a strata scheme to run reports." />;

  const r = report.data;
  const cell = (kind: string, v: Cell | undefined) => (v === null || v === undefined || v === '' ? '' : kind === 'money' && typeof v === 'number' && r ? formatMoney(v, r.currency) : kind === 'number' && typeof v === 'number' ? v.toLocaleString('en-AU') : String(v));
  const field = 'flex flex-col gap-1 text-sm';
  return (
    <div className="space-y-4">
      <form aria-label="Report parameters" className="flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
        <label className={field}>
          Scheme
          <select className="vx-input" value={scheme} onChange={(e) => (setSchemeId(e.target.value), setLotId(''), setBankAccountId(''))}>
            {(schemes.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {needs('lot') ? (
          <label className={field}>
            Lot
            <select className="vx-input" value={lot} onChange={(e) => setLotId(e.target.value)}>
              {(lots.data ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.unitLabel ? `${l.unitLabel} (lot ${l.lotNumber})` : `Lot ${l.lotNumber}`}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {needs('bankAccount') ? (
          <label className={field}>
            Bank account
            <select className="vx-input" value={account} onChange={(e) => setBankAccountId(e.target.value)}>
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} {a.bsb} ****{a.accountLast4}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {needs('period') ? (
          <label className={field}>
            Month
            <input type="month" className="vx-input" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </label>
        ) : null}
        {needs('asAt') ? (
          <label className={field}>
            As at
            <input type="date" className="vx-input" value={asAt} onChange={(e) => setAsAt(e.target.value)} />
          </label>
        ) : null}
        {needs('fiscalYear') ? (
          <label className={field}>
            Fiscal year (starting)
            <input type="number" min={2000} max={2100} placeholder="current" className="vx-input w-32" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} />
          </label>
        ) : null}
        {needs('range') ? (
          <>
            <label className={field}>
              From
              <input type="date" className="vx-input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className={field}>
              To
              <input type="date" className="vx-input" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </>
        ) : null}
        <button type="button" className="vx-btn vx-btn-secondary" disabled={!r || download.isPending} onClick={() => download.mutate('csv')}>
          <Download className="h-4 w-4" aria-hidden="true" />
          CSV
        </button>
        <button type="button" className="vx-btn vx-btn-secondary" disabled={!r || download.isPending} onClick={() => download.mutate('pdf')}>
          <Download className="h-4 w-4" aria-hidden="true" />
          PDF
        </button>
      </form>
      {download.isError ? (
        <p role="alert" className="vx-alert-error">
          {(download.error as { detail?: string }).detail ?? 'The download failed.'}
        </p>
      ) : null}
      {/* A disabled query stays "pending" (TanStack v5): only the list this report uses decides the empty state. */}
      {query === null && (needs('lot') ? lots.isSuccess : needs('bankAccount') ? accounts.isSuccess : false) ? <EmptyState title={needs('lot') ? 'This scheme has no lots' : 'This scheme has no bank account'} /> : null}
      {needs('bankAccount') && accounts.isError ? <ErrorState problem={problemOf(accounts.error)} onRetry={() => void accounts.refetch()} /> : null}
      {report.isPending && query !== null ? <Skeleton label={`Loading ${def.label}`} /> : null}
      {report.isError ? <ErrorState problem={problemOf(report.error)} onRetry={() => void report.refetch()} /> : null}
      {r ? (
        <section className="space-y-3" aria-label={r.title}>
          <p className="text-sm text-muted">
            {r.schemeName} ({r.registrationNo}) ·{' '}
            {Object.entries(r.parameters)
              .filter(([k, v]) => v !== null && v !== '' && !/Id$/.test(k))
              .map(([k, v]) => `${label(k)}: ${String(v)}`)
              .join(' · ')}
          </p>
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead>
                <tr>
                  {r.columns.map((c) => (
                    <th key={c.key} className={c.kind === 'money' || c.kind === 'number' ? 'text-right' : ''}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              {r.sections.map((s, si) => (
                <tbody key={si}>
                  {s.title ? (
                    <tr>
                      <th scope="rowgroup" colSpan={r.columns.length} className="bg-surface-bg px-3 py-2 text-left text-sm font-semibold text-heading">
                        {s.title}
                      </th>
                    </tr>
                  ) : null}
                  {s.rows.length === 0 ? (
                    <tr>
                      <td colSpan={r.columns.length} className="text-muted">
                        Nothing to show
                      </td>
                    </tr>
                  ) : null}
                  {s.rows.map((row, ri) => (
                    <tr key={ri}>
                      {r.columns.map((c) => (
                        <td key={c.key} className={c.kind === 'money' || c.kind === 'number' ? 'text-right tabular-nums' : ''}>
                          {cell(c.kind, row[c.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {s.total ? (
                    <tr className="font-semibold text-heading">
                      {r.columns.map((c) => (
                        <td key={c.key} className={c.kind === 'money' || c.kind === 'number' ? 'text-right tabular-nums' : ''}>
                          {cell(c.kind, s.total![c.key])}
                        </td>
                      ))}
                    </tr>
                  ) : null}
                </tbody>
              ))}
              {r.total ? (
                <tfoot>
                  <tr>
                    {r.columns.map((c) => (
                      <td key={c.key} className={c.kind === 'money' || c.kind === 'number' ? 'text-right tabular-nums' : ''}>
                        {cell(c.kind, r.total![c.key])}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
          {r.notes.length ? (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted" aria-label="Report notes">
              {r.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function ReportsScreen() {
  const [key, setKey] = useState('aged-debtors');
  const def = REPORTS.find((d) => d.key === key);
  return (
    <div className="space-y-5">
      <label className="flex items-center gap-2 text-sm font-medium text-heading">
        Report
        <select aria-label="Report" className="vx-input" value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="aged-debtors">Aged debtors</option>
          {REPORTS.map((d) => (
            <option key={d.key} value={d.key}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      {def ? (
        <>
          <PageHeader title={def.label} description="Built from the trust ledger and the scheme register; the notes say how." />
          <ReportView key={def.key} def={def} />
        </>
      ) : (
        <AgedDebtorsPage />
      )}
    </div>
  );
}

export const ReportsPage = () => (
  <PermissionGate anyOf={['strata.report.run']}>
    <ReportsScreen />
  </PermissionGate>
);
