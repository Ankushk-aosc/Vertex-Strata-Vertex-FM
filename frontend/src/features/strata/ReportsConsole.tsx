import React from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { MoneyText } from '../../components/ui/MoneyText';
import { Download, FileText, BarChart2 } from 'lucide-react';

export const ReportsConsole: React.FC = () => {
  const agedDebtorsData = [
    { lot: 'Lot 1 (Unit 101)', owner: 'Alexander Vance', d30: 0, d60: 0, d90: 0, d90plus: 0, total: 0 },
    { lot: 'Lot 2 (Unit 102)', owner: 'Elena Rostova', d30: 185000, d60: 110000, d90: 50000, d90plus: 0, total: 345000 },
    { lot: 'Lot 3 (Unit 201)', owner: 'David Thorne', d30: 185000, d60: 110000, d90: 185000, d90plus: 100000, total: 580000 },
    { lot: 'Lot 5 (PH 1)', owner: 'Victoria Sterling', d30: 320000, d60: 0, d90: 0, d90plus: 0, total: 320000 },
  ];

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Financial Reporting & Aged Debtors
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Audit-ready reporting: Aged Debtors Aging Ledger, Balance Sheet, and Income & Expenditure
          </p>
        </div>

        <button
          onClick={() => alert('Certified financial PDF exported.')}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
        >
          <Download className="w-4 h-4" />
          <span>Export Certified Financial PDF</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
        <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Aged Debtors Summary Report
            </h3>
            <span className="text-xs text-slate-400">As at 23 Nov 2026 • The Pacific Heights (SP10492)</span>
          </div>
        </div>

        <DataTable
          data={agedDebtorsData}
          keyExtractor={(d) => d.lot}
          columns={[
            { key: 'lot', header: 'Lot & Unit' },
            { key: 'owner', header: 'Debtor' },
            {
              key: 'd30',
              header: '1–30 Days',
              align: 'right',
              render: (d) => <MoneyText cents={d.d30} />,
            },
            {
              key: 'd60',
              header: '31–60 Days',
              align: 'right',
              render: (d) => <MoneyText cents={d.d60} />,
            },
            {
              key: 'd90',
              header: '61–90 Days',
              align: 'right',
              render: (d) => <MoneyText cents={d.d90} />,
            },
            {
              key: 'd90plus',
              header: '91+ Days',
              align: 'right',
              render: (d) => <MoneyText cents={d.d90plus} />,
            },
            {
              key: 'total',
              header: 'Total Overdue',
              align: 'right',
              render: (d) => <MoneyText cents={d.total} colored />,
            },
          ]}
        />
      </div>
    </div>
  );
};
