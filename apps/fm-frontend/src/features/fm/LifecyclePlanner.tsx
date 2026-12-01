import React, { useState, useMemo } from 'react';
import { MoneyText } from '../../components/ui/MoneyText';
import { ChartCard } from '../../components/ui/ChartCard';
import { Download, Sliders, Sparkles, CheckCircle2, Archive } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';
import { PRIORITY_STYLES, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { mockAssets, mockProperties } from '../../lib/mockData';
import { generateTenYearLifecyclePlan, type GeneratedLifecycleLine } from '../../utils/fmCalculations';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { cn } from '../../lib/utils';

type PlanState = 'draft' | 'published' | 'superseded';

export const LifecyclePlanner: React.FC = () => {
  const [escalationPct, setEscalationPct] = useState(3.5);
  const [planState, setPlanState] = useState<PlanState>('draft');
  const [propertyFilter, setPropertyFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const generatedLines: GeneratedLifecycleLine[] = useMemo(
    () => generateTenYearLifecyclePlan(mockAssets, escalationPct, 2026),
    [escalationPct]
  );

  const filteredLines = useMemo(() => {
    return generatedLines.filter((line) => {
      if (propertyFilter !== 'all' && line.propertyId !== propertyFilter) return false;
      if (categoryFilter !== 'all' && line.category !== categoryFilter) return false;
      return true;
    });
  }, [generatedLines, propertyFilter, categoryFilter]);

  const yearlyChartData = useMemo(() => {
    const map = new Map<number, number>();
    for (let y = 2026; y <= 2036; y++) map.set(y, 0);
    filteredLines.forEach((l) => {
      map.set(l.year, (map.get(l.year) || 0) + Math.round(l.escalatedCostCents / 100));
    });
    return Array.from(map.entries()).map(([year, amount]) => ({
      year: String(year),
      capex: amount,
    }));
  }, [filteredLines]);

  const handleRegenerate = () => {
    setPlanState('draft');
    setToastMessage(`Generated ${filteredLines.length} 10-year CAPEX lines using ISO 55001 condition-adjusted formula.`);
  };

  const handleExportPlan = () => {
    const headers = ['Forecast Year', 'Property', 'Asset Component', 'Category', 'Action', 'Priority', 'Base Cost (AUD)', `Escalated Cost (${escalationPct}% p.a.)`];
    const rows = filteredLines.map((line) => [
      `"${line.year}"`,
      `"${line.propertyName.replace(/"/g, '""')}"`,
      `"${line.asset.replace(/"/g, '""')}"`,
      `"${line.category}"`,
      `"${line.action}"`,
      `"${line.priority}"`,
      `"$${(line.baseCostCents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2 })}"`,
      `"$${(line.escalatedCostCents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2 })}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `10_year_capex_lifecycle_forecast_${planState}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setToastMessage('10-Year Lifecycle CAPEX forecast exported as CSV.');
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto font-sans">
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747]">
                10-Year Lifecycle CAPEX Planner
              </h1>
              <span
                className={cn(
                  'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0',
                  planState === 'published'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : planState === 'superseded'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                )}
              >
                {planState}
              </span>
            </div>
            <p className="text-xs text-[#71849A] font-medium mt-0.5">
              Condition-adjusted replacement modelling (`ASSET_LIFECYCLE` formula), inflation indexing, and plan publishing
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <div className="flex items-center gap-1.5 bg-[#F4F8FC] border border-[#E5EEF5] px-2.5 py-1.5 rounded-lg text-xs">
              <Sliders className="w-3.5 h-3.5 text-[#008F87] shrink-0" />
              <span className="text-[#334B68] font-medium">Escalation:</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="15"
                value={escalationPct}
                onChange={(e) => setEscalationPct(Math.min(15, Math.max(0, parseFloat(e.target.value) || 0)))}
                className="w-11 text-center font-bold border border-[#CBD5E1] bg-white rounded text-[#102747] px-1 py-0.5"
              />
              <span className="text-[#71849A] font-medium">% p.a.</span>
            </div>

            <button
              onClick={handleRegenerate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F4F8FC] hover:bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40 rounded-lg text-xs font-bold transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Plan</span>
            </button>

            {planState === 'draft' && (
              <button
                onClick={() => {
                  setPlanState('published');
                  setToastMessage('10-Year Lifecycle Plan published to Client Portal.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#08294A] hover:bg-[#0D4775] text-white rounded-lg text-xs font-bold transition cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Publish Plan</span>
              </button>
            )}

            {planState === 'published' && (
              <button
                onClick={() => {
                  setPlanState('superseded');
                  setToastMessage('Previous plan marked superseded.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Supersede</span>
              </button>
            )}

            <button
              onClick={handleExportPlan}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Property & Category Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#F0F5FA] text-xs">
          <select
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
            aria-label="Filter by property"
            className="px-3 py-1.5 rounded-lg border border-[#D5E5F2] bg-white font-semibold text-[#102747]"
          >
            <option value="all">All Properties</option>
            {mockProperties.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-1.5 rounded-lg border border-[#D5E5F2] bg-white font-semibold text-[#102747]"
          >
            <option value="all">All Asset Categories</option>
            {['HVAC', 'Lift', 'Fire Safety', 'Electrical', 'Plumbing', 'Security'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 10-Year CAPEX Chart */}
      <ChartCard
        title="10-Year CAPEX Forecast by Year (AUD)"
        subtitle={`Escalated at ${escalationPct}% p.a. across ${filteredLines.length} scheduled asset renewals`}
        accessibleTable={{
          headers: ['Year', 'Projected CAPEX (AUD)'],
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
              <th className="p-3">Priority</th>
              <th className="p-3 whitespace-nowrap">Base Cost</th>
              <th className="p-3 whitespace-nowrap">Escalated ({escalationPct}%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {filteredLines.map((line) => (
              <tr key={line.id} className="hover:bg-[#F4F8FC] transition">
                <td className="p-3 font-bold text-[#102747]">{line.year}</td>
                <td className="p-3 font-medium text-[#334B68]">{line.propertyName}</td>
                <td className="p-3 font-bold text-[#102747]">{line.asset}</td>
                <td className="p-3 capitalize font-semibold text-[#008F87]">{line.action}</td>
                <td className="p-3 capitalize">
                  <span
                    className={
                      line.priority === 'mandatory'
                        ? `inline-flex items-center justify-center w-[100px] py-0.5 rounded text-[10.5px] font-bold border ${PRIORITY_STYLES.high.bg} ${PRIORITY_STYLES.high.text} ${PRIORITY_STYLES.high.border}`
                        : line.priority === 'recommended'
                          ? `inline-flex items-center justify-center w-[100px] py-0.5 rounded text-[10.5px] font-bold border ${CATEGORY_STYLES.sky.bg} ${CATEGORY_STYLES.sky.text} ${CATEGORY_STYLES.sky.border}`
                          : `inline-flex items-center justify-center w-[100px] py-0.5 rounded text-[10.5px] font-bold border ${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`
                    }
                  >
                    {line.priority}
                  </span>
                </td>
                <td className="p-3 font-bold text-[#102747]">
                  <MoneyText cents={line.baseCostCents} />
                </td>
                <td className="p-3 font-bold text-[#102747]">
                  <MoneyText cents={line.escalatedCostCents} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {toastMessage && (
        <Toast
          message={toastMessage}
          type="success"
          onClose={() => setToastMessage(null)}
        />
      )}
    </div>
  );
};
