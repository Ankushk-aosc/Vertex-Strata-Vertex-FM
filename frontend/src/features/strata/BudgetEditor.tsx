import React, { useState } from 'react';
import { MoneyText } from '../../components/ui/MoneyText';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { mockBudgetLines } from '../../lib/mockData';
import { BudgetLine } from '../../types/strata';
import { Calculator, Check, Plus, Eye, Send } from 'lucide-react';

export const BudgetEditor: React.FC = () => {
  const [lines, setLines] = useState<BudgetLine[]>(mockBudgetLines);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  const totalAdminBudget = lines
    .filter((l) => l.fund === 'administrative')
    .reduce((acc, l) => acc + l.amountCents, 0);

  const totalCapitalBudget = lines
    .filter((l) => l.fund === 'capital_works')
    .reduce((acc, l) => acc + l.amountCents, 0);

  const handleAmountChange = (id: string, newCents: number) => {
    setLines(lines.map((l) => (l.id === id ? { ...l, amountCents: newCents } : l)));
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Annual Budget Planner & Levies
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            FY27 Proposed Budget with automated entitlement-based levy calculations
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPreviewModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50 transition shadow-soft-sm"
          >
            <Eye className="w-4 h-4 text-sky-600" />
            <span>Levy Preview Modal</span>
          </button>
          <button
            onClick={() => alert('Proposed budget submitted to committee for review.')}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 shadow-soft transition"
          >
            <Send className="w-4 h-4" />
            <span>Submit Budget for Approval</span>
          </button>
        </div>
      </div>

      {/* Summary Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-soft">
          <span className="text-[11px] uppercase font-semibold text-slate-500 tracking-wider">Administrative Fund</span>
          <div className="text-2xl font-bold mt-1 text-sky-700 dark:text-sky-400">
            <MoneyText cents={totalAdminBudget} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-soft">
          <span className="text-[11px] uppercase font-semibold text-slate-500 tracking-wider">Capital Works Fund</span>
          <div className="text-2xl font-bold mt-1 text-emerald-700 dark:text-emerald-400">
            <MoneyText cents={totalCapitalBudget} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-soft">
          <span className="text-[11px] uppercase font-semibold text-slate-500 tracking-wider">Total Combined Levy</span>
          <div className="text-2xl font-bold mt-1 text-slate-900 dark:text-slate-100">
            <MoneyText cents={totalAdminBudget + totalCapitalBudget} />
          </div>
        </div>
      </div>

      {/* Spreadsheet Grid Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 overflow-x-auto shadow-soft">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 uppercase text-[10px] font-semibold tracking-wider">
            <tr>
              <th className="p-3">Fund</th>
              <th className="p-3">Account Code</th>
              <th className="p-3">Description</th>
              <th className="p-3 text-right">Prior Year Actual</th>
              <th className="p-3 text-right w-44">FY27 Proposed Budget</th>
              <th className="p-3">Notes & Assumptions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {lines.map((line) => (
              <tr key={line.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition">
                <td className="p-3 font-semibold">
                  <span
                    className={
                      line.fund === 'administrative'
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }
                  >
                    {line.fund === 'administrative' ? 'Admin' : 'Capital Works'}
                  </span>
                </td>
                <td className="p-3 font-mono text-slate-500">{line.accountCode}</td>
                <td className="p-3 font-medium text-slate-900 dark:text-slate-100">{line.accountName}</td>
                <td className="p-3 text-right font-mono">
                  <MoneyText cents={line.priorYearActualCents} />
                </td>
                <td className="p-3 text-right">
                  <MoneyInput
                    valueCents={line.amountCents}
                    onChangeCents={(val) => handleAmountChange(line.id, val)}
                  />
                </td>
                <td className="p-3 text-slate-400 text-[11px]">{line.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Levy Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-soft-lg border border-slate-200 dark:border-slate-800 w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-sky-600" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Levy Preview per Lot Entitlement
                </h3>
              </div>
              <button onClick={() => setShowPreviewModal(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <div className="text-xs text-slate-500">
              Based on total annual budget of <strong className="text-slate-800 dark:text-slate-200"><MoneyText cents={totalAdminBudget + totalCapitalBudget} /></strong> across 1,000 unit entitlements (Quarterly split):
            </div>

            <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-[10px] uppercase font-semibold text-slate-600 dark:text-slate-300 tracking-wider">
                  <tr>
                    <th className="p-2.5">Lot</th>
                    <th className="p-2.5">Registered Owner</th>
                    <th className="p-2.5 text-right">UOE</th>
                    <th className="p-2.5 text-right">Admin / Qtr</th>
                    <th className="p-2.5 text-right">Capital / Qtr</th>
                    <th className="p-2.5 text-right">Total / Qtr</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                  <tr>
                    <td className="p-2.5">Lot 1</td>
                    <td className="p-2.5 font-sans">Alexander Vance</td>
                    <td className="p-2.5 text-right">210</td>
                    <td className="p-2.5 text-right">$887.25</td>
                    <td className="p-2.5 text-right">$472.50</td>
                    <td className="p-2.5 text-right font-bold text-sky-600">$1,359.75</td>
                  </tr>
                  <tr>
                    <td className="p-2.5">Lot 2</td>
                    <td className="p-2.5 font-sans">Elena Rostova</td>
                    <td className="p-2.5 text-right">215</td>
                    <td className="p-2.5 text-right">$908.38</td>
                    <td className="p-2.5 text-right">$483.75</td>
                    <td className="p-2.5 text-right font-bold text-sky-600">$1,392.13</td>
                  </tr>
                  <tr>
                    <td className="p-2.5">Lot 3</td>
                    <td className="p-2.5 font-sans">David Thorne</td>
                    <td className="p-2.5 text-right">230</td>
                    <td className="p-2.5 text-right">$971.75</td>
                    <td className="p-2.5 text-right">$517.50</td>
                    <td className="p-2.5 text-right font-bold text-sky-600">$1,489.25</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex justify-between items-center pt-2">
              <span className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
                <Check className="w-4 h-4" /> Entitlement allocation validated: 100.00%
              </span>
              <button
                onClick={() => setShowPreviewModal(false)}
                className="px-4 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg text-xs font-semibold"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
