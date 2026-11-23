import React, { useState } from 'react';
import { RRuleBuilder } from '../../components/ui/RRuleBuilder';
import { CalendarDays, Plus, CheckCircle, Layers } from 'lucide-react';

export const PPMPlans: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'plans' | 'planner52'>('planner52');

  // 52-week planner simulation (weeks 1 to 52 across top trades)
  const weeks = Array.from({ length: 52 }, (_, i) => i + 1);
  const trades = ['HVAC Maintenance', 'Fire Safety Testing', 'Lifts & Escalators', 'Hydraulics & Pumps'];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Preventative Maintenance & 52-Week Planner
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            RRULE recurring schedules, lead-time dispatch rules, and annual 52-week occurrence workload heatmap
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-md bg-slate-200 dark:bg-slate-800 p-0.5 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('planner52')}
              className={`px-3 py-1 rounded transition ${activeTab === 'planner52' ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}`}
            >
              52-Week Workload
            </button>
            <button
              onClick={() => setActiveTab('plans')}
              className={`px-3 py-1 rounded transition ${activeTab === 'plans' ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}`}
            >
              Recurrence Rule Builder
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'planner52' ? (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm overflow-x-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-sky-600" />
              <span>52-Week Planned Workload Schedule</span>
            </h3>
            <span className="text-xs text-slate-400">Click any cell to inspect scheduled work order</span>
          </div>

          <div className="min-w-[800px] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden text-[10px]">
            <div className="grid grid-cols-[160px_repeat(52,minmax(14px,1fr))] bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 font-bold p-1">
              <div>Trade Category</div>
              {weeks.map((w) => (
                <div key={w} className="text-center text-[9px] text-slate-400">
                  {w}
                </div>
              ))}
            </div>

            {trades.map((trade, tIdx) => (
              <div
                key={trade}
                className="grid grid-cols-[160px_repeat(52,minmax(14px,1fr))] border-b border-slate-100 dark:border-slate-800 items-center p-1 hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="font-semibold text-slate-800 dark:text-slate-200 truncate pr-2">
                  {trade}
                </div>
                {weeks.map((w) => {
                  const hasJob = (w + tIdx * 3) % 4 === 0;
                  return (
                    <div
                      key={w}
                      onClick={() => hasJob && alert(`Week ${w}: ${trade} scheduled occurrence.`)}
                      className={`h-4 rounded-sm mx-0.5 flex items-center justify-center cursor-pointer transition ${
                        hasJob ? 'bg-sky-500 text-white font-bold' : 'bg-slate-50 dark:bg-slate-800/20'
                      }`}
                      title={hasJob ? `Week ${w}: Scheduled maintenance job` : undefined}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <RRuleBuilder />
        </div>
      )}
    </div>
  );
};
