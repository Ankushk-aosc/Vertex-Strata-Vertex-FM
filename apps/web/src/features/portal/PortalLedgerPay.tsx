import React from 'react';
import { LedgerTable } from '../../components/ui/LedgerTable';
import { mockLedgerEntries } from '../../lib/mockData';
import { CreditCard, Download, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const PortalLedgerPay: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
        <span className="text-xs text-slate-500 font-semibold uppercase">Levy Account Balance</span>
        <div className="flex items-center justify-between">
          <div className="text-2xl font-bold font-mono text-rose-600">$3,450.00</div>
          <button
            onClick={() => navigate('/pay/demo-token-102')}
            className="flex items-center gap-1.5 px-4 py-2 bg-sky-600 text-white rounded-lg text-xs font-bold hover:bg-sky-700 shadow transition"
          >
            <CreditCard className="w-4 h-4" />
            <span>Pay $3,450.00</span>
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-center px-1">
          <h3 className="text-xs font-bold uppercase text-slate-500">Contribution Statement & History</h3>
          <button
            onClick={() => alert('Statement PDF downloaded')}
            className="text-[11px] text-sky-600 flex items-center gap-1 font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> PDF Statement
          </button>
        </div>

        <LedgerTable entries={mockLedgerEntries} />
      </div>
    </div>
  );
};
