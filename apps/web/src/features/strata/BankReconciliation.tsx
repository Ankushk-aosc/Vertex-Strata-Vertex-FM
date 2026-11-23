import React, { useState } from 'react';
import { MatchPane } from '../../components/ui/MatchPane';
import { mockBankTransactions } from '../../lib/mockData';
import { BankTransaction } from '../../types/strata';
import { UploadCloud } from 'lucide-react';

export const BankReconciliation: React.FC = () => {
  const [transactions, setTransactions] = useState<BankTransaction[]>(mockBankTransactions);
  const [differenceCents, setDifferenceCents] = useState(0);

  const handleAcceptMatch = (txId: string) => {
    setTransactions(
      transactions.map((tx) =>
        tx.id === txId ? { ...tx, status: 'matched' as const } : tx
      )
    );
  };

  const handleLockPeriod = () => {
    alert('Bank reconciliation period locked. Certified balance matched to zero variance.');
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Bank Feeds & Reconciliation
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Two-pane transaction matcher with AI suggested allocations and audit locking
          </p>
        </div>

        <button
          onClick={() => alert('Bank statement CSV imported')}
          className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50 transition shadow-soft-sm"
        >
          <UploadCloud className="w-4 h-4 text-sky-600" />
          <span>Import Bank Statement (CSV)</span>
        </button>
      </div>

      <MatchPane
        transactions={transactions}
        onAcceptMatch={handleAcceptMatch}
        onLockPeriod={handleLockPeriod}
        differenceCents={differenceCents}
      />
    </div>
  );
};
