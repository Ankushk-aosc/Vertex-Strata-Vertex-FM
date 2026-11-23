import React from 'react';
import { KPITile } from '../../components/ui/KPITile';
import { MoneyText } from '../../components/ui/MoneyText';
import { useNavigate } from 'react-router-dom';
import { CreditCard, Wrench, FileText, CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react';

export const PortalHome: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="space-y-4 max-w-lg mx-auto">
      {/* Welcome Card & Outstanding Balance */}
      <div className="bg-gradient-to-tr from-sky-700 via-sky-600 to-indigo-700 rounded-2xl p-6 text-white shadow-soft-lg space-y-4">
        <div className="flex justify-between items-start">
          <div>
            <span className="text-xs text-sky-100 font-medium">Welcome back, Elena</span>
            <h2 className="text-xl font-bold tracking-tight font-sans">Unit 102 (Lot 2)</h2>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/20 backdrop-blur-md ring-1 ring-white/30">
            Arrears Level 2
          </span>
        </div>

        <div className="pt-1">
          <div className="text-[11px] text-sky-100 uppercase tracking-wider font-semibold">Total Balance Due</div>
          <div className="text-3xl font-bold font-mono tracking-tight mt-0.5">$3,450.00</div>
          <div className="text-xs text-sky-200 mt-1">Overdue since 01 Jul 2026</div>
        </div>

        <button
          onClick={() => navigate('/portal/ledger')}
          className="w-full py-3 bg-white text-sky-800 font-bold rounded-xl text-xs shadow-soft hover:bg-sky-50 transition flex items-center justify-center gap-2"
        >
          <CreditCard className="w-4 h-4" />
          <span>Pay Overdue Levies ($3,450.00)</span>
        </button>
      </div>

      {/* Committee Overview Tiles */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800/80 shadow-soft space-y-3.5">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          The Pacific Heights Financials
        </h3>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-slate-400 text-[11px]">Admin Fund Cash</span>
            <div className="text-sm font-bold font-mono mt-1 text-sky-600">$140,800.00</div>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-slate-400 text-[11px]">Capital Works Reserve</span>
            <div className="text-sm font-bold font-mono mt-1 text-emerald-600">$312,000.00</div>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-slate-400 text-[11px]">Bank Balance</span>
            <div className="text-sm font-bold font-mono mt-1">$452,800.00</div>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <span className="text-slate-400 text-[11px]">Total Scheme Arrears</span>
            <div className="text-sm font-bold font-mono mt-1 text-rose-600">$12,450.00</div>
          </div>
        </div>
      </div>

      {/* Quick Action Navigation Buttons */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => navigate('/portal/requests')}
          className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 text-left hover:border-slate-300 dark:hover:border-slate-700 transition shadow-soft group"
        >
          <Wrench className="w-5 h-5 text-sky-600 mb-1.5 transition group-hover:scale-105" />
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Report an Issue</div>
          <div className="text-[10px] text-slate-400">Raise maintenance request</div>
        </button>

        <button
          onClick={() => navigate('/portal/voting')}
          className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 text-left hover:border-slate-300 dark:hover:border-slate-700 transition shadow-soft group"
        >
          <CheckCircle2 className="w-5 h-5 text-purple-600 mb-1.5 transition group-hover:scale-105" />
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">AGM Ballot</div>
          <div className="text-[10px] text-slate-400">3 Motions open for vote</div>
        </button>
      </div>
    </div>
  );
};
