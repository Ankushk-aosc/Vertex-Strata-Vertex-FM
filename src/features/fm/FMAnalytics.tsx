import React, { useState } from 'react';
import { ChartCard } from '../../components/ui/ChartCard';
import { DataTable } from '../../components/ui/DataTable';
import { STATUS_STYLES } from '../../components/ui/StatusBadge';
import { Toast } from '../../components/ui/Toast';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';
import { DollarSign, CheckCircle2, ShieldCheck, TrendingUp, Download } from 'lucide-react';

export const FMAnalytics: React.FC = () => {
  const [period, setPeriod] = useState<'fy27' | '90d' | 'q4'>('fy27');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const costTrendData =
    period === 'fy27'
      ? [
          { property: 'Pacific Heights', cost: 18500 },
          { property: 'Aria Victoria', cost: 26400 },
          { property: 'Harbourview Tower', cost: 31000 },
          { property: 'Riverwalk Terraces', cost: 9200 },
        ]
      : period === '90d'
        ? [
            { property: 'Pacific Heights', cost: 7400 },
            { property: 'Aria Victoria', cost: 11200 },
            { property: 'Harbourview Tower', cost: 13800 },
            { property: 'Riverwalk Terraces', cost: 4100 },
          ]
        : [
            { property: 'Pacific Heights', cost: 5200 },
            { property: 'Aria Victoria', cost: 8100 },
            { property: 'Harbourview Tower', cost: 9600 },
            { property: 'Riverwalk Terraces', cost: 2900 },
          ];

  const monthlySpendData = [
    { month: 'Jun', planned: 8200, reactive: 5400 },
    { month: 'Jul', planned: 9100, reactive: 4800 },
    { month: 'Aug', planned: 10400, reactive: 4200 },
    { month: 'Sep', planned: 9800, reactive: 3900 },
    { month: 'Oct', planned: 11500, reactive: 3600 },
    { month: 'Nov', planned: 12200, reactive: 3100 },
  ];

  const supplierPerf = [
    { supplier: 'KONE Elevators Pty Ltd', trade: 'Vertical Transport', jobs: 18, avgHours: 2.4, slaPct: '98.5%', slaNum: 98.5, totalSpend: '$42,500.00' },
    { supplier: 'Rapid Response Hydraulics', trade: 'Plumbing & Hydraulics', jobs: 24, avgHours: 1.8, slaPct: '95.0%', slaNum: 95.0, totalSpend: '$21,400.00' },
    { supplier: 'Airflow Systems Australia', trade: 'HVAC & Mechanical', jobs: 12, avgHours: 4.6, slaPct: '83.3%', slaNum: 83.3, totalSpend: '$18,900.00' },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            FM Analytics & BI Insights
          </h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            Maintenance spend trends, contractor SLA scorecards, and portfolio performance benchmarks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[#F4F8FC] border border-[#E5EEF5] rounded-lg p-0.5 text-xs font-bold">
            {[
              { id: 'fy27', label: 'FY27 YTD' },
              { id: '90d', label: 'Last 90 Days' },
              { id: 'q4', label: 'Current Quarter' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id as any)}
                className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                  period === tab.id
                    ? 'bg-[#08294A] text-white shadow-2xs'
                    : 'text-[#71849A] hover:text-[#102747]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setToastMessage('FM Analytics & BI report exported as CSV.')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[#CBD5E1] bg-white hover:bg-[#F4F8FC] text-[#102747] rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#008F87]" />
            <span>Export BI Report</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-4 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Total Maintenance Spend</span>
            <p className="text-xl font-bold text-[#102747] mt-0.5">
              {period === 'fy27' ? '$85,100' : period === '90d' ? '$36,500' : '$25,800'}
            </p>
            <span className="text-[11px] font-normal text-[#71849A]">Across 4 managed sites</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#E6F8F6] text-[#008F87] flex items-center justify-center shrink-0">
            <DollarSign className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-4 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Completed Work Orders</span>
            <p className="text-xl font-bold text-[#102747] mt-0.5">54</p>
            <span className="text-[11px] font-normal text-[#71849A]">Avg 2.9h resolution time</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#EAF3F8] text-[#1493B8] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-4 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Portfolio SLA Score</span>
            <p className="text-xl font-bold text-[#102747] mt-0.5">92.3%</p>
            <span className="text-[11px] font-normal text-[#71849A]">3 active trade contractors</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#ECFDF5] text-[#047857] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-4 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Planned vs Reactive</span>
            <p className="text-xl font-bold text-[#102747] mt-0.5">68% / 32%</p>
            <span className="text-[11px] font-normal text-[#71849A]">Preventive shift +8% YoY</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#F4F8FC] text-[#08294A] flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Maintenance Cost by Property">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costTrendData} barSize={44}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5EEF5" />
                <XAxis dataKey="property" stroke="#71849A" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#71849A" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v / 1000}k`} />
                <Tooltip
                  formatter={(val: any) => [`$${val.toLocaleString()}`, 'Spend']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#E5EEF5',
                    borderRadius: '8px',
                    color: '#102747',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(8,41,74,0.08)',
                  }}
                />
                <Bar dataKey="cost" fill="#00B5A4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Planned vs Reactive Spend Trend (6 Months)">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySpendData}>
                <defs>
                  <linearGradient id="plannedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00B5A4" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#00B5A4" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="reactiveGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#08294A" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#08294A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5EEF5" />
                <XAxis dataKey="month" stroke="#71849A" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#71849A" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v / 1000}k`} />
                <Tooltip
                  formatter={(val: any, name: any) => [`$${val.toLocaleString()}`, name === 'planned' ? 'Planned (PPM)' : 'Reactive']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#E5EEF5',
                    borderRadius: '8px',
                    color: '#102747',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(8,41,74,0.08)',
                  }}
                />
                <Legend
                  verticalAlign="top"
                  height={28}
                  formatter={(val) => (val === 'planned' ? 'Planned (PPM)' : 'Reactive')}
                  wrapperStyle={{ fontSize: '11px', color: '#71849A' }}
                />
                <Area type="monotone" dataKey="planned" stroke="#00B5A4" strokeWidth={2} fillOpacity={1} fill="url(#plannedGrad)" />
                <Area type="monotone" dataKey="reactive" stroke="#08294A" strokeWidth={2} fillOpacity={1} fill="url(#reactiveGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Full-Width Contractor SLA Scorecard */}
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#102747]">
              Contractor SLA Performance Scorecard
            </h3>
            <p className="text-[11px] font-normal text-[#71849A]">
              Vendor SLA adherence, average turnaround time, and YTD maintenance spend
            </p>
          </div>
        </div>
        <DataTable
          data={supplierPerf}
          keyExtractor={(s) => s.supplier}
          columns={[
            {
              key: 'supplier',
              header: 'Contractor',
              className: 'min-w-[220px]',
              render: (s) => (
                <div>
                  <div className="font-sans font-bold text-[#102747] text-xs">{s.supplier}</div>
                  <div className="font-sans font-normal text-[11px] text-[#71849A]">{s.trade}</div>
                </div>
              ),
            },
            {
              key: 'jobs',
              header: 'Completed Jobs',
              align: 'left',
              className: 'whitespace-nowrap',
              render: (s) => <span className="font-sans text-[#102747] font-bold text-xs">{s.jobs}</span>,
            },
            {
              key: 'avgHours',
              header: 'Avg Duration',
              align: 'left',
              className: 'whitespace-nowrap',
              render: (s) => <span className="font-sans text-[#102747] font-bold text-xs">{s.avgHours}h</span>,
            },
            {
              key: 'slaPct',
              header: 'SLA Score',
              align: 'left',
              className: 'whitespace-nowrap',
              render: (s) => {
                const badgeStyle = s.slaNum >= 95 ? STATUS_STYLES.done : STATUS_STYLES.warning;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[75px] py-0.5 rounded-full text-[11px] font-bold border text-center ${badgeStyle.bg} ${badgeStyle.text} ${badgeStyle.border}`}
                  >
                    {s.slaPct}
                  </span>
                );
              },
            },
            {
              key: 'totalSpend',
              header: 'Total Spend',
              align: 'left',
              className: 'whitespace-nowrap',
              render: (s) => <span className="font-sans font-bold text-[#102747] text-xs">{s.totalSpend}</span>,
            },
          ]}
        />
      </div>

      {toastMessage && (
        <Toast
          message={toastMessage}
          type="success"
          onClose={() => setToastMessage(null)}
        />
      )}
    </div>
  );
};
