import React from 'react';
import { ChartCard } from '../../components/ui/ChartCard';
import { KPITile } from '../../components/ui/KPITile';
import { DataTable } from '../../components/ui/DataTable';
import { BarChart, Bar, ResponsiveContainer, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';

export const FMAnalytics: React.FC = () => {
  const costTrendData = [
    { property: 'Pacific Heights', cost: 18500 },
    { property: 'Aria Victoria', cost: 26400 },
    { property: 'Harbourview Tower', cost: 31000 },
    { property: 'Riverwalk Terraces', cost: 9200 },
  ];

  const supplierPerf = [
    { supplier: 'KONE Elevators Pty Ltd', jobs: 18, avgHours: 2.4, slaPct: '98.5%', totalSpend: '$42,500.00' },
    { supplier: 'Rapid Response Hydraulics', jobs: 24, avgHours: 1.8, slaPct: '95.0%', totalSpend: '$21,400.00' },
    { supplier: 'Airflow Systems Australia', jobs: 12, avgHours: 4.6, slaPct: '83.3%', totalSpend: '$18,900.00' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          FM Analytics & BI Insights (SCR-216)
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Maintenance spend trends, contractor SLA scorecards, and asset failure distributions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Maintenance Cost by Property (FY27 YTD)">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costTrendData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="property" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={(v) => `$${v / 1000}k`} />
                <Tooltip
                  formatter={(val: any) => [`$${val.toLocaleString()}`, 'Spend']}
                  contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff' }}
                />
                <Bar dataKey="cost" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* Supplier Scorecard Table */}
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Contractor SLA Performance Scorecard
          </h3>
          <DataTable
            data={supplierPerf}
            keyExtractor={(s) => s.supplier}
            columns={[
              { key: 'supplier', header: 'Contractor' },
              { key: 'jobs', header: 'Completed Jobs', align: 'center' },
              { key: 'avgHours', header: 'Avg Duration', align: 'center', render: (s) => `${s.avgHours}h` },
              { key: 'slaPct', header: 'SLA Score', align: 'right' },
              { key: 'totalSpend', header: 'Total Spend', align: 'right' },
            ]}
          />
        </div>
      </div>
    </div>
  );
};
