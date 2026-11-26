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
  { month: 'Jun', completed: 48, planned: 38 },
  { month: 'Jul', completed: 62, planned: 52 },
  { month: 'Aug', completed: 70, planned: 60 },
  { month: 'Sep', completed: 72, planned: 64 },
  { month: 'Oct', completed: 86, planned: 76 },
  { month: 'Nov', completed: 92, planned: 84 },
];

export const PerformanceChart: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'fm' | 'adherence'>('fm');

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col justify-between h-full min-h-[250px]">
      {/* Header: Tabs on Left + Legend on Right */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#F0F5FA]">
        {/* Tabs */}
        <div className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('fm')}
            className={`pb-1 text-sm font-bold transition-all relative font-sans ${
              activeTab === 'fm'
                ? 'text-[#008F87] border-b-2 border-[#00B5A4]'
                : 'text-[#71849A] hover:text-[#102747]'
            }`}
          >
            FM Performance
          </button>
          <button
            onClick={() => setActiveTab('adherence')}
            className={`pb-1 text-sm font-semibold transition-all relative font-sans ${
              activeTab === 'adherence'
                ? 'text-[#008F87] border-b-2 border-[#00B5A4]'
                : 'text-[#71849A] hover:text-[#102747]'
            }`}
          >
            PPM Adherence
          </button>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-xs font-sans">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#008F87] shrink-0" />
            <span className="text-[#334B68] font-semibold">Work Orders Completed</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00B5A4] shrink-0" />
            <span className="text-[#334B68] font-semibold">Completion %</span>
          </div>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="h-40 sm:h-44 w-full pt-2 relative">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 15, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="brightDarkTealGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#008F87" stopOpacity={0.30} />
                <stop offset="95%" stopColor="#008F87" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="luminousTealGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00B5A4" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#00B5A4" stopOpacity={0.01} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="0 0"
              vertical={false}
              stroke="#F0F5FA"
            />

            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#71849A', fontSize: 11, fontWeight: 600 }}
              dy={6}
            />

            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#71849A', fontSize: 11, fontWeight: 600 }}
              tickFormatter={(v) => `${v}%`}
            />

            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                borderRadius: '8px',
                border: '1px solid #D5E5F2',
                boxShadow: '0 4px 12px rgba(8, 41, 74, 0.08)',
                fontSize: '12px',
                fontWeight: 600,
                color: '#102747',
              }}
              formatter={(value: any, name: any) => [
                `${value}%`,
                name === 'completed' ? 'Completion' : 'Target',
              ]}
            />

            <Area
              type="monotone"
              dataKey="completed"
              stroke="#008F87"
              strokeWidth={2.5}
              fill="url(#brightDarkTealGrad)"
              dot={{ stroke: '#008F87', strokeWidth: 2, fill: '#FFFFFF', r: 3.5 }}
              activeDot={{ r: 5, fill: '#008F87', stroke: '#FFFFFF', strokeWidth: 2 }}
            />

            <Area
              type="monotone"
              dataKey="planned"
              stroke="#00B5A4"
              strokeWidth={2.5}
              fill="url(#luminousTealGrad)"
              dot={{ stroke: '#00B5A4', strokeWidth: 2, fill: '#FFFFFF', r: 3.5 }}
              activeDot={{ r: 5, fill: '#00B5A4', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
