import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { formatDate } from '../../lib/utils';
import { Play, FileText, CheckCircle2 } from 'lucide-react';
import { LevyRun } from '../../types/strata';

export const LevyRuns: React.FC = () => {
  const [runs, setRuns] = useState<LevyRun[]>([
    {
      id: 'lr-01',
      schemeId: 'sp-10492',
      periodName: 'Q1 FY27 (01 Jul 2026 – 30 Sep 2026)',
      dueDate: '2026-07-01',
      totalLevyCents: 4350000,
      noticesCount: 48,
      status: 'completed',
      issuedAt: '2026-06-15T10:00:00Z',
    },
    {
      id: 'lr-02',
      schemeId: 'sp-10492',
      periodName: 'Q2 FY27 (01 Oct 2026 – 31 Dec 2026)',
      dueDate: '2026-10-01',
      totalLevyCents: 4350000,
      noticesCount: 48,
      status: 'completed',
      issuedAt: '2026-09-15T10:00:00Z',
    },
    {
      id: 'lr-03',
      schemeId: 'sp-10492',
      periodName: 'Q3 FY27 (01 Jan 2027 – 31 Mar 2027)',
      dueDate: '2027-01-01',
      totalLevyCents: 4350000,
      noticesCount: 48,
      status: 'draft',
    },
  ]);

  const [isRunning, setIsRunning] = useState(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);

  const handleRunNow = () => {
    setIsRunning(true);
    setTimeout(() => {
      setIsRunning(false);
      setRuns(
        runs.map((r) =>
          r.id === 'lr-03' ? { ...r, status: 'completed', issuedAt: new Date().toISOString() } : r
        )
      );
      setShowSummaryModal(true);
    }, 1200);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Levy Schedules & Generation
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated statutory levy notice creation, email dispatch, and BPAY reference generation
          </p>
        </div>

        <button
          onClick={handleRunNow}
          disabled={isRunning}
          className="flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition disabled:opacity-50"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>{isRunning ? 'Processing Run...' : 'Execute Q3 FY27 Levy Run'}</span>
        </button>
      </div>

      <DataTable
        data={runs}
        keyExtractor={(r) => r.id}
        columns={[
          { key: 'periodName', header: 'Levy Period' },
          {
            key: 'dueDate',
            header: 'Due Date',
            render: (r) => formatDate(r.dueDate),
          },
          {
            key: 'totalLevyCents',
            header: 'Total Value',
            align: 'right',
            render: (r) => <MoneyText cents={r.totalLevyCents} />,
          },
          { key: 'noticesCount', header: 'Notices Count', align: 'center' },
          {
            key: 'status',
            header: 'Status',
            render: (r) => <StatusBadge status={r.status} />,
          },
          {
            key: 'issuedAt',
            header: 'Issued Date',
            render: (r) => (r.issuedAt ? formatDate(r.issuedAt) : 'Scheduled'),
          },
        ]}
      />

      {showSummaryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-soft-lg border border-slate-200 dark:border-slate-800 w-full max-w-md p-6 space-y-4 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Levy Run Successfully Generated
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              48 notices created for The Pacific Heights (SP10492) totaling $43,500.00. PDF notices emailed to registered owners with BPAY CRN details.
            </p>

            <div className="flex justify-center gap-2 pt-2">
              <button
                onClick={() => alert('Sample Notice PDF opened')}
                className="flex items-center gap-1 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-50 transition"
              >
                <FileText className="w-4 h-4" /> View Sample Notice
              </button>
              <button
                onClick={() => setShowSummaryModal(false)}
                className="px-4 py-2 bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-sky-700 shadow-soft transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
