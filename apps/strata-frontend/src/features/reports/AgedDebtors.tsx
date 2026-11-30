/**
 * Aged Debtors Report (RPT-ST-01)
 * Wired to Vertex Strata backend APIs (`/strata/schemes`, `/strata/reports/aged-debtors`),
 * When the API cannot answer, the page says why and shows no figures (no fallback data).
 */
import React, { useState, useEffect, useCallback } from 'react';
import { Download, RefreshCw, Filter, Wifi, WifiOff } from 'lucide-react';
import { fetchSchemes, fetchAgedDebtorsReport, apiErrorMessage, getApiBaseUrl, type ApiSchemeItem, type ApiAgedDebtorsReport } from '../../services/api/vertexApi';

/** A report with no rows, shown while loading or when the API could not answer. */
function emptyReport(scheme: ApiSchemeItem | undefined, excludeUnpresented: boolean): ApiAgedDebtorsReport {
  const zero = { days1to30: 0, days31to60: 0, days61to90: 0, days91plus: 0, totalCents: 0 };
  return {
    schemeId: scheme?.id ?? '',
    schemeName: scheme?.name ?? 'No scheme',
    registrationNo: scheme?.registrationNo ?? '—',
    asAt: '—',
    currency: 'AUD',
    excludeUnpresented,
    note: '',
    levyRows: [],
    sundryRows: [],
    grandTotal: zero,
  };
}

/** One CSV cell: quoted, and a leading = + - @ made inert so a spreadsheet does not run it as a formula. */
function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function formatMoney(cents: number, currency = 'AUD'): string {
  if (cents === 0) return '—';
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

const LEVEL_BADGE: Record<number, string> = {
  0: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  1: 'bg-amber-50 text-amber-700 border-amber-200',
  2: 'bg-orange-50 text-orange-700 border-orange-200',
  3: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const AgedDebtorsPage: React.FC = () => {
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [selectedScheme, setSelectedScheme] = useState<string>('');
  const [excludeUnpresented, setExcludeUnpresented] = useState(false);
  const [report, setReport] = useState<ApiAgedDebtorsReport>(() => emptyReport(undefined, false));
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isLiveBackend = !isLoading && loadError === null && report.schemeId !== '';

  const loadData = useCallback(
    async (schemeIdToLoad: string, exclude: boolean) => {
      setIsLoading(true);
      try {
        setLoadError(null);
        const activeSchemes = await fetchSchemes();
        setSchemes(activeSchemes);
        if (activeSchemes.length === 0) {
          setReport(emptyReport(undefined, exclude));
          setLoadError('You have no schemes to report on.');
          return;
        }

        const targetSchemeId =
          activeSchemes.some((s) => s.id === schemeIdToLoad)
            ? schemeIdToLoad
            : activeSchemes[0]?.id ?? schemeIdToLoad;

        if (targetSchemeId !== selectedScheme) {
          setSelectedScheme(targetSchemeId);
        }

        const liveReport = await fetchAgedDebtorsReport(targetSchemeId, exclude);
        setReport(liveReport);
      } catch (e) {
        setLoadError(apiErrorMessage(e, 'The aged debtors report could not be loaded.'));
        setReport(emptyReport(undefined, exclude));
      } finally {
        setIsLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    void loadData(selectedScheme, excludeUnpresented);
  }, [selectedScheme, excludeUnpresented, loadData]);

  const allRows = [...report.levyRows, ...report.sundryRows];

  const handleExport = () => {
    const headers = ['Lot', 'Unit', 'Owner', 'Type', 'Level', '1–30 days', '31–60 days', '61–90 days', '91+ days', 'Total'];
    const rows = allRows.map((r) => [
      r.lotNumber,
      r.unitLabel ?? '—',
      r.ownerName,
      r.chargeGroup,
      `L${r.debtorLevel}`,
      (r.days1to30 / 100).toFixed(2),
      (r.days31to60 / 100).toFixed(2),
      (r.days61to90 / 100).toFixed(2),
      (r.days91plus / 100).toFixed(2),
      (r.totalCents / 100).toFixed(2),
    ]);
    const csv = [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aged-debtors-${report.schemeName.replace(/\s+/g, '-')}-${report.asAt.replace(/\//g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold text-[#102747] font-sans">Aged Debtors Report</h1>
            {isLiveBackend ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-sans">
                <Wifi className="w-3 h-3" />
                Live data
              </span>
            ) : (
              <span
                title={`Tried ${getApiBaseUrl()}/strata/reports/aged-debtors`}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 font-sans"
              >
                <WifiOff className="w-3 h-3" />
                {isLoading ? 'Loading…' : 'Not connected'}
              </span>
            )}
          </div>
          {loadError && (
            <p role="alert" className="mt-2 p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium font-sans">
              {loadError}
            </p>
          )}
          <p className="text-xs text-slate-500 mt-0.5 font-sans">
            RPT-ST-01 · {report.schemeName} ({report.registrationNo}) · as at {report.asAt}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => void loadData(selectedScheme, excludeUnpresented)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-[#102747] bg-white hover:bg-slate-50 transition-colors font-sans"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {loadError ? 'Retry' : 'Refresh'}
          </button>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#00B5A4] text-white hover:bg-[#009D8E] transition-colors font-sans"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <label className="text-xs font-semibold text-[#102747] font-sans">Scheme</label>
          <select
            aria-label="Select scheme"
            value={selectedScheme}
            onChange={(e) => setSelectedScheme(e.target.value)}
            className="ml-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#102747] font-sans focus:outline-none focus:ring-2 focus:ring-[#00B5A4]/40"
          >
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={excludeUnpresented}
            onChange={(e) => setExcludeUnpresented(e.target.checked)}
            className="rounded border-slate-300 text-[#00B5A4] focus:ring-[#00B5A4]"
          />
          <span className="text-xs text-[#102747] font-sans">Exclude unpresented transactions</span>
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: '1–30 Days', value: report.grandTotal.days1to30, color: 'border-amber-200 bg-amber-50' },
          { label: '31–60 Days', value: report.grandTotal.days31to60, color: 'border-orange-200 bg-orange-50' },
          { label: '61–90 Days', value: report.grandTotal.days61to90, color: 'border-rose-200 bg-rose-50' },
          { label: '91+ Days', value: report.grandTotal.days91plus, color: 'border-red-200 bg-red-50' },
        ].map((bucket) => (
          <div key={bucket.label} className={`rounded-xl border ${bucket.color} px-4 py-3`}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-sans">{bucket.label}</p>
            <p className="text-lg font-bold text-[#102747] mt-1 font-sans">
              {formatMoney(bucket.value, report.currency)}
            </p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {allRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400">
            <p className="text-sm font-semibold font-sans">No overdue debtors</p>
            <p className="text-xs mt-1 font-sans">All lots are up to date as at the selected date.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  {['Lot', 'Unit', 'Owner', 'Type', 'Level', '1–30 Days', '31–60 Days', '61–90 Days', '91+ Days', 'Total'].map(
                    (h) => (
                      <th
                        key={h}
                        className="px-4 py-3 font-bold text-[#102747] text-[11px] uppercase tracking-wide font-sans whitespace-nowrap last:text-right"
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allRows.map((row) => (
                  <tr key={`${row.lotId}-${row.chargeGroup}`} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-semibold text-[#102747] font-sans">{row.lotNumber}</td>
                    <td className="px-4 py-3 text-[#102747] font-sans">{row.unitLabel ?? '—'}</td>
                    <td className="px-4 py-3 text-[#102747] font-sans">{row.ownerName}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-slate-50 text-slate-600 border-slate-200 font-sans">
                        {row.chargeGroup}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border font-sans ${
                          LEVEL_BADGE[row.debtorLevel] ?? LEVEL_BADGE[3]
                        }`}
                      >
                        L{row.debtorLevel}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-[#102747] font-sans tabular-nums">
                      {formatMoney(row.days1to30, report.currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#102747] font-sans tabular-nums">
                      {formatMoney(row.days31to60, report.currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#102747] font-sans tabular-nums">
                      {formatMoney(row.days61to90, report.currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#102747] font-sans tabular-nums">
                      {formatMoney(row.days91plus, report.currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#102747] font-sans tabular-nums">
                      {formatMoney(row.totalCents, report.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold">
                  <td colSpan={5} className="px-4 py-3 text-[#102747] text-xs font-sans">
                    Grand Total
                    <span className="ml-2 text-[10px] font-normal text-slate-400">({report.note})</span>
                  </td>
                  <td className="px-4 py-3 text-right text-[#102747] text-xs font-sans tabular-nums">
                    {formatMoney(report.grandTotal.days1to30, report.currency)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#102747] text-xs font-sans tabular-nums">
                    {formatMoney(report.grandTotal.days31to60, report.currency)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#102747] text-xs font-sans tabular-nums">
                    {formatMoney(report.grandTotal.days61to90, report.currency)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#102747] text-xs font-sans tabular-nums">
                    {formatMoney(report.grandTotal.days91plus, report.currency)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#102747] text-xs font-sans tabular-nums">
                    {formatMoney(report.grandTotal.totalCents, report.currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AgedDebtorsPage;
