import React from 'react';
import { LedgerEntry } from '../../types/strata';
import { MoneyText } from './MoneyText';
import { formatDate, cn } from '../../lib/utils';
import { AlertCircle } from 'lucide-react';

interface LedgerTableProps {
  entries: LedgerEntry[];
  showLotColumn?: boolean;
  className?: string;
}

export const LedgerTable: React.FC<LedgerTableProps> = ({
  entries,
  showLotColumn = false,
  className,
}) => {
  return (
    <div className={cn('bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto', className)}>
      <table className="w-full text-xs text-left border-collapse">
        <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 uppercase text-[11px] font-semibold">
          <tr>
            <th className="p-3">Date</th>
            {showLotColumn && <th className="p-3">Lot</th>}
            <th className="p-3">Type</th>
            <th className="p-3">Fund</th>
            <th className="p-3">Description</th>
            <th className="p-3 text-right">Debit (DR)</th>
            <th className="p-3 text-right">Credit (CR)</th>
            <th className="p-3 text-right">Running Balance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
          {entries.length === 0 ? (
            <tr>
              <td colSpan={showLotColumn ? 8 : 7} className="p-6 text-center text-slate-400 font-sans">
                No ledger transactions found for this period.
              </td>
            </tr>
          ) : (
            entries.map((entry) => {
              const isPenalty = entry.isPenalty;
              return (
                <tr
                  key={entry.id}
                  className={cn(
                    'hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors',
                    isPenalty && 'bg-amber-50/40 dark:bg-amber-950/20'
                  )}
                >
                  <td className="p-3 whitespace-nowrap font-sans">{formatDate(entry.date)}</td>
                  {showLotColumn && <td className="p-3 font-sans font-semibold">{entry.lotId}</td>}
                  <td className="p-3 font-sans">
                    <span className="capitalize px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {entry.type.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-3 font-sans">
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-medium',
                        entry.fund === 'administrative'
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      )}
                    >
                      {entry.fund === 'administrative' ? 'Admin' : 'Capital Works'}
                    </span>
                  </td>
                  <td className="p-3 font-sans">
                    <div className="flex items-center gap-1.5">
                      {isPenalty && (
                        <span title="Interest/Recovery Penalty">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        </span>
                      )}
                      <span className={isPenalty ? 'text-amber-900 dark:text-amber-200 font-medium' : ''}>
                        {entry.description}
                      </span>
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    {entry.debitCents > 0 ? <MoneyText cents={entry.debitCents} /> : '—'}
                  </td>
                  <td className="p-3 text-right text-emerald-600">
                    {entry.creditCents > 0 ? <MoneyText cents={entry.creditCents} /> : '—'}
                  </td>
                  <td className="p-3 text-right font-bold">
                    <MoneyText cents={entry.runningBalanceCents} showParensForNegative colored />
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};
