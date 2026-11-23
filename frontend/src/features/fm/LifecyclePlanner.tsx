import React, { useState } from 'react';
import { MoneyText } from '../../components/ui/MoneyText';
import { Download, Sliders, Calendar } from 'lucide-react';

export const LifecyclePlanner: React.FC = () => {
  const [escalationPct, setEscalationPct] = useState(3.5);

  const planLines = [
    { year: 2027, asset: 'Lift A Governor & Machine Drive', category: 'Lifts', costCents: 4500000, priority: 'mandatory' },
    { year: 2028, asset: 'Basement Booster Pump Set Replacement', category: 'Plumbing', costCents: 2800000, priority: 'recommended' },
    { year: 2029, asset: 'External Membrane & Repaint', category: 'Building Fabric', costCents: 12000000, priority: 'mandatory' },
    { year: 2030, asset: 'Main Switchboard Thermographic Overhaul', category: 'Electrical', costCents: 3500000, priority: 'recommended' },
    { year: 2031, asset: 'Car Park Carbon Monoxide Exhaust Replacement', category: 'HVAC', costCents: 6200000, priority: 'optional' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            10-Year Lifecycle CAPEX Planner
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            10-year capital forecast matrix, escalation inflation indexing, and sinking fund alignment
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-1.5 rounded-md text-xs">
            <Sliders className="w-3.5 h-3.5 text-sky-600" />
            <span>Escalation: </span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="15"
              value={escalationPct}
              onChange={(e) => setEscalationPct(parseFloat(e.target.value))}
              className="w-12 text-center font-bold border-0 bg-transparent p-0 focus:ring-0"
            />
            <span>% p.a.</span>
          </div>

          <button
            onClick={() => alert('10-year CAPEX forecast exported to CSV')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-600 text-white rounded text-xs font-semibold hover:bg-sky-700 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Export Plan (CSV/PDF)</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] uppercase font-semibold border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="p-3">Forecast Year</th>
              <th className="p-3">Asset / Target Component</th>
              <th className="p-3">Trade Category</th>
              <th className="p-3">Statutory Priority</th>
              <th className="p-3 text-right">Base Estimated Cost</th>
              <th className="p-3 text-right">Escalated Cost ({escalationPct}%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {planLines.map((line, idx) => {
              const yearsAhead = line.year - 2026;
              const multiplier = Math.pow(1 + escalationPct / 100, yearsAhead);
              const escalatedCents = Math.round(line.costCents * multiplier);

              return (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="p-3 font-bold font-mono text-sky-600">{line.year}</td>
                  <td className="p-3 font-medium text-slate-900 dark:text-slate-100">{line.asset}</td>
                  <td className="p-3 text-slate-500">{line.category}</td>
                  <td className="p-3 capitalize">
                    <span
                      className={
                        line.priority === 'mandatory'
                          ? 'px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800'
                          : 'px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700'
                      }
                    >
                      {line.priority}
                    </span>
                  </td>
                  <td className="p-3 text-right font-mono">
                    <MoneyText cents={line.costCents} />
                  </td>
                  <td className="p-3 text-right font-mono font-bold text-emerald-600">
                    <MoneyText cents={escalatedCents} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
