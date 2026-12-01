import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MoneyText } from '../../components/ui/MoneyText';
import { ChartCard } from '../../components/ui/ChartCard';
import { Download, Sliders, Sparkles, CheckCircle2 } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';
import { PRIORITY_STYLES, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { cn } from '../../lib/utils';
import { problemText } from '../../lib/apiClient';
import { fetchPropertyOptions, type PropertyOption } from '../../lib/fmApi';
import { type ApiAsset, fetchAssets } from '../../lib/fmRegistersApi';
import { fetchAllPages } from '../../lib/fmPropertiesApi';
import {
  ASSUMED_TEXT,
  type ApiAssetPlan,
  type ApiAssetPlanSummary,
  createAssetPlan,
  exportAssetPlanCsv,
  fetchAssetPlan,
  fetchAssetPlans,
  publishAssetPlan,
} from '../../lib/fmLifecycleApi';

/** Display band for the API's priority score (criticality x shortfall, up to 30); the bands are this screen's choice. */
function priorityStyle(score: number): string {
  const s = score >= 15 ? PRIORITY_STYLES.high : score >= 8 ? CATEGORY_STYLES.sky : CATEGORY_STYLES.slate;
  return `inline-flex items-center justify-center w-[70px] py-0.5 rounded text-[10.5px] font-bold border ${s.bg} ${s.text} ${s.border}`;
}

export const LifecyclePlanner: React.FC = () => {
  const [plans, setPlans] = useState<ApiAssetPlanSummary[]>([]);
  const [planId, setPlanId] = useState('');
  const [plan, setPlan] = useState<ApiAssetPlan | null>(null);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [assets, setAssets] = useState<ApiAsset[]>([]);
  const [escalationPct, setEscalationPct] = useState(3.5);
  const [generateFor, setGenerateFor] = useState<string>('all');
  const [propertyFilter, setPropertyFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadPlan = useCallback(async (id: string) => {
    if (!id) {
      setPlan(null);
      return;
    }
    const p = await fetchAssetPlan(id);
    setPlan(p);
    setEscalationPct(p.escalationPct);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [list, props, assetPages] = await Promise.all([
          fetchAssetPlans(),
          fetchPropertyOptions().catch(() => []),
          fetchAllPages((cursor) => fetchAssets({ limit: 100, cursor }), 2000).catch(() => ({ rows: [] as ApiAsset[], complete: true })),
        ]);
        if (!active) return;
        setPlans(list);
        setProperties(props);
        setAssets(assetPages.rows);
        const first = list[0]?.id ?? ''; // the API lists the latest start year first
        setPlanId(first);
        await loadPlan(first);
      } catch (e) {
        if (active) setError(problemText(e, 'Lifecycle plans could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadPlan]);

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const propertyName = (id?: string) => (id ? properties.find((p) => p.id === id)?.name ?? 'Property not in your list' : '—');

  const lines = useMemo(
    () =>
      (plan?.lines ?? []).map((l) => {
        const a = assetById.get(l.assetId);
        return { ...l, propertyId: a?.propertyId, category: a?.assetTypeName ?? '—' };
      }),
    [plan, assetById],
  );
  const categories = useMemo(() => [...new Set(lines.map((l) => l.category))].sort(), [lines]);

  const filteredLines = useMemo(
    () =>
      lines.filter((line) => {
        if (propertyFilter !== 'all' && line.propertyId !== propertyFilter) return false;
        if (categoryFilter !== 'all' && line.category !== categoryFilter) return false;
        return true;
      }),
    [lines, propertyFilter, categoryFilter],
  );

  const yearlyChartData = useMemo(() => {
    if (!plan) return [];
    const map = new Map<number, number>();
    for (let y = plan.startYear; y < plan.startYear + plan.horizonYears; y++) map.set(y, 0);
    filteredLines.forEach((l) => map.set(l.year, (map.get(l.year) ?? 0) + l.costCents));
    return Array.from(map.entries()).map(([year, cents]) => ({ year: String(year), capex: Math.round(cents / 100) }));
  }, [plan, filteredLines]);

  const choosePlan = async (id: string) => {
    setPlanId(id);
    setError(null);
    try {
      await loadPlan(id);
    } catch (e) {
      setError(problemText(e, 'The plan could not be loaded.'));
    }
  };

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    try {
      const startYear = new Date().getFullYear();
      const scopeName = generateFor === 'all' ? 'All properties' : propertyName(generateFor);
      const created = await createAssetPlan({
        name: `${scopeName} ${startYear}–${startYear + 9} lifecycle plan`,
        startYear,
        escalationPct,
        ...(generateFor !== 'all' ? { propertyId: generateFor } : {}),
      });
      setPlans((prev) => [created, ...prev]);
      setPlanId(created.id);
      setPlan(created);
      setToastMessage(`Generated a draft plan with ${created.lines.length} renewal lines from the current asset register.`);
    } catch (e) {
      setError(problemText(e, 'The plan could not be generated.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const published = await publishAssetPlan(plan.id);
      setPlan({ ...plan, ...published });
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? { ...p, status: published.status } : p)));
      setToastMessage('Lifecycle plan published.');
    } catch (e) {
      setError(problemText(e, 'The plan could not be published.'));
    } finally {
      setBusy(false);
    }
  };

  const handleExportPlan = async () => {
    if (!plan) return;
    try {
      const blob = await exportAssetPlanCsv(plan.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `lifecycle_plan_${plan.startYear}_${plan.status}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setToastMessage('Lifecycle CAPEX plan exported as CSV.');
    } catch (e) {
      setError(problemText(e, 'The plan could not be exported.'));
    }
  };

  const status = plan?.status ?? 'none';

  return (
    <div className="space-y-5 max-w-7xl mx-auto font-sans">
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747]">10-Year Lifecycle CAPEX Planner</h1>
              {plan && (
                <span
                  className={cn(
                    'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0',
                    status === 'published' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200',
                  )}
                >
                  {status}
                </span>
              )}
            </div>
            <p className="text-xs text-[#71849A] font-medium mt-0.5">Condition-adjusted replacement modelling (`ASSET_LIFECYCLE` formula), inflation indexing, and plan publishing</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-[#F4F8FC] border border-[#E5EEF5] px-2.5 py-1.5 rounded-lg text-xs">
              <Sliders className="w-3.5 h-3.5 text-[#008F87] shrink-0" />
              <span className="text-[#334B68] font-medium">Escalation:</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="25"
                aria-label="Escalation percent per year for the next generated plan"
                value={escalationPct}
                onChange={(e) => setEscalationPct(Math.min(25, Math.max(0, parseFloat(e.target.value) || 0)))}
                className="w-11 text-center font-bold border border-[#CBD5E1] bg-white rounded text-[#102747] px-1 py-0.5"
              />
              <span className="text-[#71849A] font-medium">% p.a.</span>
            </div>

            <select
              aria-label="Generate a plan for"
              value={generateFor}
              onChange={(e) => setGenerateFor(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D5E5F2] bg-white text-xs font-semibold text-[#102747]"
            >
              <option value="all">All properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              onClick={() => void handleGenerate()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F4F8FC] hover:bg-[#E6F8F6] disabled:opacity-50 text-[#008F87] border border-[#00B5A4]/40 rounded-lg text-xs font-bold transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Plan</span>
            </button>

            {plan && status === 'draft' && (
              <button
                onClick={() => void handlePublish()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#08294A] hover:bg-[#0D4775] disabled:opacity-50 text-white rounded-lg text-xs font-bold transition cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Publish Plan</span>
              </button>
            )}

            <button
              onClick={() => void handleExportPlan()}
              disabled={!plan}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
            {error}
          </p>
        )}
        {loading && (
          <p role="status" className="text-xs text-[#334B68] font-medium">
            Loading lifecycle plans…
          </p>
        )}
        {!loading && plans.length === 0 && !error && (
          <p role="status" className="text-xs text-[#334B68] font-medium">
            No lifecycle plans yet. Choose a scope and an escalation rate, then Generate Plan.
          </p>
        )}

        {/* Plan, Property & Category Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#F0F5FA] text-xs">
          {plans.length > 0 && (
            <select
              value={planId}
              onChange={(e) => void choosePlan(e.target.value)}
              aria-label="Plan"
              className="px-3 py-1.5 rounded-lg border border-[#D5E5F2] bg-white font-semibold text-[#102747]"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.status}, {p.escalationPct}% p.a.)
                </option>
              ))}
            </select>
          )}
          <select
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
            aria-label="Filter by property"
            className="px-3 py-1.5 rounded-lg border border-[#D5E5F2] bg-white font-semibold text-[#102747]"
          >
            <option value="all">All Properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-1.5 rounded-lg border border-[#D5E5F2] bg-white font-semibold text-[#102747]"
          >
            <option value="all">All Asset Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {plan && (
        <>
          {/* 10-Year CAPEX Chart */}
          <ChartCard
            title={`${plan.horizonYears}-Year CAPEX Forecast by Year (${plan.currency})`}
            subtitle={`Escalated at ${plan.escalationPct}% p.a. across ${filteredLines.length} scheduled asset renewals`}
            accessibleTable={{
              headers: ['Year', `Projected CAPEX (${plan.currency})`],
              rows: yearlyChartData.map((d) => [d.year, `$${d.capex.toLocaleString()}`]),
            }}
          >
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={yearlyChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEF5" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#71849A' }} />
                <YAxis tick={{ fontSize: 11, fill: '#71849A' }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(value: number) => [`$${value.toLocaleString()}`, 'Projected CAPEX']} />
                <Bar dataKey="capex" fill="#00B5A4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Matrix Table */}
          <div className="bg-white rounded-xl border border-[#E5EEF5] border-t-2 border-t-[#CBD5E1] overflow-x-auto shadow-2xs">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] text-xs uppercase font-bold text-[#102747] border-b border-[#E5EEF5] tracking-wider">
                <tr>
                  <th className="p-3">Year</th>
                  <th className="p-3">Property</th>
                  <th className="p-3">Asset Component</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Priority Score</th>
                  <th className="p-3 whitespace-nowrap">Escalated Cost ({plan.escalationPct}%)</th>
                  <th className="p-3">Assumed Inputs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {filteredLines.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-[#71849A]">
                      No renewals are due within the plan horizon for this selection.
                    </td>
                  </tr>
                )}
                {filteredLines.map((line) => (
                  <tr key={line.id} className="hover:bg-[#F4F8FC] transition">
                    <td className="p-3 font-bold text-[#102747]">{line.year}</td>
                    <td className="p-3 font-medium text-[#334B68]">{propertyName(line.propertyId)}</td>
                    <td className="p-3 font-bold text-[#102747]">
                      {line.assetCode} — {line.assetName}
                      <span className="block font-normal text-[11px] text-[#71849A]">{line.category}</span>
                    </td>
                    <td className="p-3 capitalize font-semibold text-[#008F87]">{line.action}</td>
                    <td className="p-3">
                      <span className={priorityStyle(line.priority)}>{line.priority}</span>
                    </td>
                    <td className="p-3 font-bold text-[#102747]">
                      <MoneyText cents={line.costCents} currency={plan.currency} />
                    </td>
                    <td className="p-3 text-[11px] text-amber-700">{line.assumedInputs.length ? line.assumedInputs.map((k) => ASSUMED_TEXT[k] ?? k).join(', ') : <span className="text-[#71849A]">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {toastMessage && <Toast message={toastMessage} type="success" onClose={() => setToastMessage(null)} />}
    </div>
  );
};
