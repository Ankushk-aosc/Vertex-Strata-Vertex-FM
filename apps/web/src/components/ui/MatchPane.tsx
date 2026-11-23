import React, { useState } from 'react';
import { BankTransaction } from '../../types/strata';
import { MoneyText } from './MoneyText';
import { formatDate, cn } from '../../lib/utils';
import { Check, Search, Lock, ArrowRight, ShieldCheck } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';

interface MatchPaneProps {
  transactions: BankTransaction[];
  onAcceptMatch: (txId: string) => void;
  onLockPeriod: () => void;
  differenceCents: number;
}

export const MatchPane: React.FC<MatchPaneProps> = ({
  transactions,
  onAcceptMatch,
  onLockPeriod,
  differenceCents,
}) => {
  const [selectedTx, setSelectedTx] = useState<BankTransaction | null>(transactions[0] || null);
  const [showLockConfirm, setShowLockConfirm] = useState(false);

  return (
    <div className="space-y-4">
      {/* Top Banner Status */}
      <div className="flex items-center justify-between p-4 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
        <div>
          <span className="text-xs uppercase font-bold text-slate-500">Reconciliation Variance</span>
          <div className="text-2xl font-bold font-mono">
            <MoneyText cents={differenceCents} colored />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            disabled={differenceCents !== 0}
            onClick={() => setShowLockConfirm(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-md text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition"
          >
            <Lock className="w-4 h-4" />
            <span>Lock Reconciliation</span>
          </button>
        </div>
      </div>

      {/* Two-Pane Matcher */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Pane: Bank Statement Lines */}
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
            <h4 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
              Bank Statement Transactions ({transactions.length})
            </h4>
            <span className="text-[10px] text-slate-400">Click to inspect suggestion</span>
          </div>

          <div className="space-y-2">
            {transactions.map((tx) => {
              const isSelected = selectedTx?.id === tx.id;
              const hasSuggested = !!tx.suggestedMatch;

              return (
                <div
                  key={tx.id}
                  onClick={() => setSelectedTx(tx)}
                  className={cn(
                    'p-3 rounded-lg border text-xs cursor-pointer transition-all',
                    isSelected
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{tx.description}</span>
                    <MoneyText cents={tx.amountCents} colored className="text-sm font-bold" />
                  </div>
                  <div className="flex items-center justify-between mt-1 text-slate-500 text-[11px]">
                    <span>Ref: {tx.reference}</span>
                    <span>{formatDate(tx.date)}</span>
                  </div>

                  {hasSuggested && (
                    <div className="mt-2 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        Matched: {tx.suggestedMatch?.ownerName} (Score: {tx.suggestedMatch?.confidenceScore}%)
                      </span>
                      <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded text-[10px]">
                        Suggestion
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Pane: Match Details & Resolution */}
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
          <div>
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
              <h4 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Suggested Match & Allocation
              </h4>
            </div>

            {selectedTx ? (
              <div className="space-y-4">
                <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Selected Line</span>
                  <div className="text-sm font-semibold mt-1">{selectedTx.description}</div>
                  <div className="flex items-center gap-4 mt-2 text-xs">
                    <div>Amount: <MoneyText cents={selectedTx.amountCents} /></div>
                    <div>Ref: <span className="font-mono">{selectedTx.reference}</span></div>
                  </div>
                </div>

                {selectedTx.suggestedMatch ? (
                  <div className="p-4 border-2 border-dashed border-emerald-300 dark:border-emerald-800 rounded-lg bg-emerald-50/30 dark:bg-emerald-950/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 uppercase">
                        AI Match Proposed
                      </span>
                      <span className="px-2 py-0.5 text-xs font-bold bg-emerald-600 text-white rounded-full">
                        {selectedTx.suggestedMatch.confidenceScore}% Match
                      </span>
                    </div>

                    <div className="text-xs space-y-1">
                      <div><strong>Lot:</strong> Lot {selectedTx.suggestedMatch.lotNumber}</div>
                      <div><strong>Owner:</strong> {selectedTx.suggestedMatch.ownerName}</div>
                      <div><strong>Basis:</strong> {selectedTx.suggestedMatch.reason}</div>
                    </div>

                    <button
                      onClick={() => onAcceptMatch(selectedTx.id)}
                      className="w-full flex items-center justify-center gap-1.5 py-2 bg-emerald-600 text-white rounded-md text-xs font-semibold hover:bg-emerald-700 transition"
                    >
                      <Check className="w-4 h-4" />
                      <span>Accept Match & Allocate Receipt</span>
                    </button>
                  </div>
                ) : (
                  <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg text-center space-y-3">
                    <Search className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-500">No automatic match found. Search for Lot or Debtor to allocate.</p>
                    <input
                      type="text"
                      placeholder="Search lot, owner, or CRN..."
                      className="w-full text-xs p-2 rounded border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Select a transaction on the left to review details.</p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-500" />
            <span>Bank reconciliation locks are audit-stamped and irreversible.</span>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showLockConfirm}
        onClose={() => setShowLockConfirm(false)}
        onConfirm={onLockPeriod}
        title="Lock Bank Reconciliation"
        description="Are you sure you want to lock this reconciliation period? The variance is $0.00. Once locked, transactions in this period cannot be modified or re-allocated without formal audit supervisor override."
        requiredWord="LOCK"
      />
    </div>
  );
};
