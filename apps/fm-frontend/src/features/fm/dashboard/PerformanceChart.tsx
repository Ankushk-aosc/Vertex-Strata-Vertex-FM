import React, { useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { monthLabel, type FmDashboardData } from '../../../lib/fmDashboardApi';

const RANGES = { '6M': 6, '12M': 12 } as const;

/** FE-06: work orders raised and completed per month, from GET /fm/dashboard. */
export const PerformanceChart: React.FC<{ data: FmDashboardData | null }> = ({ data }) => {
  const [range, setRange] = useState<keyof typeof RANGES>('6M');
  const rows = (data?.monthly ?? []).slice(-RANGES[range]).map((m) => ({ month: monthLabel(m.month, range === '12M'), created: m.created, completed: m.completed }));

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col justify-between h-full min-h-[250px]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#F0F5FA]">
        <h2 className="text-sm font-bold text-[#102747] tracking-tight font-sans">Work Orders per Month</h2>
        <div className="flex items-center gap-4 text-xs font-sans">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#008F87]" />
            <span className="text-[#334B68] font-semibold text-[11px]">Completed</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#68E0D6]" />
            <span className="text-[#334B68] font-semibold text-[11px]">Raised</span>
          </span>
          <div className="flex items-center gap-1 bg-[#F4F8FC] p-0.5 rounded-lg border border-[#E5EEF5]">
            {(Object.keys(RANGES) as Array<keyof typeof RANGES>).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                aria-pressed={range === r}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition ${range === r ? 'bg-white text-[#008F87] shadow-xs border border-[#E5EEF5]' : 'text-[#71849A] hover:text-[#102747]'}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-[190px] mt-3 -ml-3">
        {!data ? (
          <p className="pl-3 text-xs text-[#71849A]">Loading…</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fmCompletedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#008F87" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#008F87" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="fmCreatedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#68E0D6" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="#68E0D6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F0F5FA" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#71849A', fontSize: 11, fontWeight: 600 }} />
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#71849A', fontSize: 11, fontWeight: 600 }} width={36} />
              <Tooltip
                contentStyle={{ backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #D5E5F2', fontSize: '12px', fontWeight: 600, color: '#102747' }}
                formatter={(value, name) => [value, name === 'completed' ? 'Completed' : 'Raised']}
              />
              <Area type="monotone" dataKey="completed" stroke="#008F87" strokeWidth={2.5} fill="url(#fmCompletedGrad)" dot={{ r: 3 }} />
              <Area type="monotone" dataKey="created" stroke="#68E0D6" strokeWidth={2.5} fill="url(#fmCreatedGrad)" dot={{ r: 3 }} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};
