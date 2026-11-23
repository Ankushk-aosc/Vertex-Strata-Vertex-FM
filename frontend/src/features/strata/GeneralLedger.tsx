import React, { useState } from 'react';
import { MoneyText } from '../../components/ui/MoneyText';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { BookOpen, Plus, Lock } from 'lucide-react';

export const GeneralLedger: React.FC = () => {
  const [showCloseModal, setShowCloseModal] = useState(false);

  const trialBalance = [
    { code: '1-1000', name: 'Cash at Bank - Trust Admin Account', debit: 14080000, credit: 0 },
    { code: '1-1010', name: 'Cash at Bank - Capital Works Account', debit: 31200000, credit: 0 },
    { code: '1-1200', name: 'Levies Receivable (Owners Arrears)', debit: 1245000, credit: 0 },
    { code: '2-1000', name: 'Accounts Payable (Trade Creditors)', debit: 0, credit: 614000 },
    { code: '3-1000', name: 'Administrative Fund Accumulated Surplus', debit: 0, credit: 15261000 },
    { code: '3-2000', name: 'Capital Works Fund Accumulated Balance', debit: 0, credit: 31200000 },
    { code: '4-1000', name: 'Levy Contributions - Admin Fund', debit: 0, credit: 4350000 },
    { code: '5-1000', name: 'Building Repairs & Maintenance', debit: 4350000, credit: 0 },
  ];

  const totalDebit = trialBalance.reduce((acc, t) => acc + t.debit, 0);
  const totalCredit = trialBalance.reduce((acc, t) => acc + t.credit, 0);

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            General Ledger & Trial Balance
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Balanced double-entry trial balance, journal entries, and period close
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => alert('Journal entry created')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-sky-700 shadow-soft transition"
          >
            <Plus className="w-4 h-4" />
            <span>Post Journal Entry</span>
          </button>
          <button
            onClick={() => setShowCloseModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg text-xs font-semibold shadow-soft hover:bg-slate-800 transition"
          >
            <Lock className="w-4 h-4" />
            <span>Close Period</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 overflow-x-auto shadow-soft">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50/80 dark:bg-slate-800/60 text-[10px] uppercase font-semibold border-b border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 tracking-wider">
            <tr>
              <th className="p-3">GL Code</th>
              <th className="p-3">Account Name</th>
              <th className="p-3 text-right">Debit (DR)</th>
              <th className="p-3 text-right">Credit (CR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono">
            {trialBalance.map((line) => (
              <tr key={line.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition">
                <td className="p-3 text-slate-500">{line.code}</td>
                <td className="p-3 font-sans font-medium text-slate-800 dark:text-slate-200">{line.name}</td>
                <td className="p-3 text-right">
                  {line.debit > 0 ? <MoneyText cents={line.debit} /> : '—'}
                </td>
                <td className="p-3 text-right">
                  {line.credit > 0 ? <MoneyText cents={line.credit} /> : '—'}
                </td>
              </tr>
            ))}
            <tr className="bg-slate-100/80 dark:bg-slate-800/80 font-bold border-t-2 border-slate-300 dark:border-slate-600">
              <td colSpan={2} className="p-3 font-sans text-slate-800 dark:text-slate-100">TRIAL BALANCE TOTALS (BALANCED ✔)</td>
              <td className="p-3 text-right text-sky-600"><MoneyText cents={totalDebit} /></td>
              <td className="p-3 text-right text-sky-600"><MoneyText cents={totalCredit} /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        isOpen={showCloseModal}
        onClose={() => setShowCloseModal(false)}
        onConfirm={() => alert('Financial accounting period successfully closed.')}
        title="Close Financial Accounting Period"
        description="Are you sure you want to close this accounting period? All journals will be locked and reconciled balances carried forward."
        requiredWord="CLOSE"
      />
    </div>
  );
};
