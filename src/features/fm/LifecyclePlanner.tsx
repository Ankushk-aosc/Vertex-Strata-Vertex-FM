import React, { useState } from 'react';
import { MoneyText } from '../../components/ui/MoneyText';
import { Download, Sliders } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';
import { PRIORITY_STYLES, CATEGORY_STYLES } from '../../components/ui/StatusBadge';

export const LifecyclePlanner: React.FC = () => {
  const [escalationPct, setEscalationPct] = useState(3.5);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const planLines = [
    { year: 2027, asset: 'Lift A Governor & Machine Drive', category: 'Lifts', costCents: 4500000, priority: 'mandatory' },
    { year: 2028, asset: 'Basement Booster Pump Set Replacement', category: 'Plumbing', costCents: 2800000, priority: 'recommended' },
    { year: 2029, asset: 'External Membrane & Repaint', category: 'Building Fabric', costCents: 12000000, priority: 'mandatory' },
    { year: 2030, asset: 'Main Switchboard Thermographic Overhaul', category: 'Electrical', costCents: 3500000, priority: 'recommended' },
    { year: 2031, asset: 'Car Park Carbon Monoxide Exhaust Replacement', category: 'HVAC', costCents: 6200000, priority: 'optional' },
  ];

  const handleExportPlan = () => {
    const headers = ['Forecast Year', 'Asset Component', 'Category', 'Priority', 'Base Cost (AUD)', `Escalated Cost (${escalationPct}% p.a.)`];
    const rows = planLines.map((line) => {
      const yearsAhead = line.year - 2026;
      const multiplier = Math.pow(1 + escalationPct / 100, yearsAhead);
      const escalatedCents = Math.round(line.costCents * multiplier);
      return [
        `"${line.year}"`,
        `"${line.asset.replace(/"/g, '""')}"`,
        `"${line.category}"`,
        `"${line.priority}"`,
        `"$${(line.costCents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2 })}"`,
        `"$${(escalatedCents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2 })}"`,
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `10_year_capex_lifecycle_forecast_${new Date().getFullYear()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setToastMessage('10-Year Lifecycle CAPEX forecast exported successfully as CSV.');
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            10-Year Lifecycle CAPEX Planner
          </h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            10-year capital forecast matrix, escalation inflation indexing, and sinking fund alignment
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-[#F4F8FC] border border-[#E5EEF5] px-3 py-1.5 rounded-lg text-xs">
            <Sliders className="w-3.5 h-3.5 text-[#008F87]" />
            <span className="text-[#334B68] font-medium">Escalation: </span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="15"
              value={escalationPct}
              onChange={(e) => setEscalationPct(parseFloat(e.target.value))}
              className="w-12 text-center font-bold border border-[#CBD5E1] bg-white rounded text-[#102747] px-1 py-0.5"
            />
            <span className="text-[#71849A] font-medium">% p.a.</span>
          </div>

          <button
            onClick={handleExportPlan}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Plan (CSV/PDF)</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E5EEF5] border-t-2 border-t-[#CBD5E1] overflow-x-auto shadow-2xs">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#F8FAFC] text-sm uppercase font-bold text-[#102747] border-b border-[#E5EEF5] tracking-wider">
            <tr>
              <th className="p-3">Forecast Year</th>
              <th className="p-3">Asset / Target Component</th>
              <th className="p-3">Trade Category</th>
              <th className="p-3">Statutory Priority</th>
              <th className="p-3 text-left whitespace-nowrap">Base Estimated Cost</th>
              <th className="p-3 text-left whitespace-nowrap">Escalated Cost ({escalationPct}%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {planLines.map((line, idx) => {
              const yearsAhead = line.year - 2026;
              const multiplier = Math.pow(1 + escalationPct / 100, yearsAhead);
              const escalatedCents = Math.round(line.costCents * multiplier);

              return (
                <tr key={idx} className="hover:bg-[#F4F8FC] transition">
                  <td className="p-3 font-sans font-bold text-[#102747] text-xs">{line.year}</td>
                  <td className="p-3 font-bold text-[#102747]">{line.asset}</td>
                  <td className="p-3 font-bold text-[#102747]">{line.category}</td>
                  <td className="p-3 capitalize">
                    <span
                      className={
                        line.priority === 'mandatory'
                          ? `inline-flex items-center justify-center w-[105px] py-0.5 rounded text-[10.5px] font-bold border text-center ${PRIORITY_STYLES.high.bg} ${PRIORITY_STYLES.high.text} ${PRIORITY_STYLES.high.border}`
                          : line.priority === 'recommended'
                            ? `inline-flex items-center justify-center w-[105px] py-0.5 rounded text-[10.5px] font-bold border text-center ${CATEGORY_STYLES.sky.bg} ${CATEGORY_STYLES.sky.text} ${CATEGORY_STYLES.sky.border}`
                            : `inline-flex items-center justify-center w-[105px] py-0.5 rounded text-[10.5px] font-bold border text-center ${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`
                      }
                    >
                      {line.priority}
                    </span>
                  </td>
                  <td className="p-3 text-left font-sans font-bold text-[#102747] text-xs">
                    <MoneyText cents={line.costCents} />
                  </td>
                  <td className="p-3 text-left font-sans font-bold text-[#102747] text-xs">
                    <MoneyText cents={escalatedCents} />
                  </td>
                </tr>
              );
            })}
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
