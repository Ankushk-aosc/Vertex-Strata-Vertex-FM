import React, { useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const data = [
  { month: 'Jun', levies: 50, completion: 42, leviesAmount: '$210K', completedOrders: 42 },
  { month: 'Jul', levies: 60, completion: 45, leviesAmount: '$235K', completedOrders: 45 },
  { month: 'Aug', levies: 70, completion: 60, leviesAmount: '$268K', completedOrders: 58 },
  { month: 'Sep', levies: 75, completion: 63, leviesAmount: '$282K', completedOrders: 62 },
  { month: 'Oct', levies: 88, completion: 74, leviesAmount: '$315K', completedOrders: 71 },
  { month: 'Nov', levies: 92, completion: 78, leviesAmount: '$345K', completedOrders: 76 },
];

export const PerformanceChart: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'strata' | 'fm'>('strata');
  const [timeRange, setTimeRange] = useState<'6M' | '1Y' | '2Y'>('6M');

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm flex flex-col justify-between h-full">
      {/* Header: Tabs + Legend + Range Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3.5">
        {/* Tabs: Strata Performance vs FM Performance */}
        <div className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('strata')}
            className={`pb-1 text-sm sm:text-base font-bold transition-all relative ${
              activeTab === 'strata'
                ? 'text-teal-600 border-b-2 border-teal-500'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Strata Performance
          </button>
          <button
            onClick={() => setActiveTab('fm')}
            className={`pb-1 text-sm sm:text-base font-bold transition-all relative ${
              activeTab === 'fm'
                ? 'text-teal-600 border-b-2 border-teal-500'
                : 'text-slate-400 hover:text-slate-700'
            }`}
          >
            FM Performance
          </button>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-5 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-teal-500 shrink-0" />
            <span className="text-slate-700 font-semibold">Levies Collected</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#6366f1] shrink-0" />
            <span className="text-slate-700 font-semibold">Work Order Completion</span>
          </div>
        </div>

        {/* Time Filter Pills */}
        <div className="flex items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl text-xs font-semibold text-slate-600">
          {(['6M', '1Y', '2Y'] as const).map((range) => (
            <button
              key={range}
              onClick={() => setTimeRange(range)}
              className={`px-3 py-1 rounded-lg transition ${
                timeRange === range
                  ? 'bg-white text-slate-900 shadow-sm font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {range}
            </button>
          ))}
        </div>
      </div>

      {/* Big Chart Canvas */}
      <div className="h-72 sm:h-80 w-full pt-5 relative">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 15, right: 45, left: -15, bottom: 5 }}>
            <defs>
              <linearGradient id="tealGradientBig" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0d9488" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#0d9488" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="blueGradientBig" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="#f1f5f9"
            />

            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#64748b', fontSize: 12, fontWeight: 500 }}
              dy={10}
            />

            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#64748b', fontSize: 12, fontWeight: 500 }}
              tickFormatter={(v) => `${v}%`}
            />

            <Tooltip
              content={({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  return (
                    <div className="bg-slate-900/95 text-white p-3 rounded-xl text-xs shadow-xl backdrop-blur-md border border-slate-800 min-w-[170px]">
                      <div className="font-bold text-slate-200 mb-2 border-b border-slate-700/60 pb-1">
                        {label} Performance
                      </div>
                      <div className="flex items-center justify-between gap-3 text-teal-300 py-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                          <span>Levies:</span>
                        </div>
                        <span className="font-bold">{payload[0]?.value}% ({payload[0]?.payload.leviesAmount})</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-indigo-300 py-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
                          <span>Completion:</span>
                        </div>
                        <span className="font-bold">{payload[1]?.value}%</span>
                      </div>
                    </div>
                  );
                }
                return null;
              }}
            />

            <Area
              type="monotone"
              dataKey="levies"
              stroke="#0d9488"
              strokeWidth={3}
              fillOpacity={1}
              fill="url(#tealGradientBig)"
              dot={{ r: 4.5, fill: '#0d9488', stroke: '#fff', strokeWidth: 2 }}
              activeDot={{ r: 6.5, fill: '#0d9488', stroke: '#fff', strokeWidth: 2.5 }}
            />

            <Area
              type="monotone"
              dataKey="completion"
              stroke="#6366f1"
              strokeWidth={3}
              fillOpacity={1}
              fill="url(#blueGradientBig)"
              dot={{ r: 4.5, fill: '#6366f1', stroke: '#fff', strokeWidth: 2 }}
              activeDot={{ r: 6.5, fill: '#6366f1', stroke: '#fff', strokeWidth: 2.5 }}
            />
          </AreaChart>
        </ResponsiveContainer>

        {/* End Badges (Nov Data Points) */}
        <div className="absolute right-1 top-8 flex flex-col gap-1.5 pointer-events-none">
          <span className="bg-teal-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-md shadow-sm">
            92%
          </span>
          <span className="bg-indigo-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-md shadow-sm">
            78%
          </span>
        </div>
      </div>
    </div>
  );
};
