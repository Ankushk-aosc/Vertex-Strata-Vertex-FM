import React from 'react';
import { BarChart2, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const PortfolioHealth: React.FC = () => {
  const navigate = useNavigate();

  const circumference = 263.89;
  const healthyStroke = circumference * 0.85; // 224.3
  const attentionStroke = circumference * 0.08; // 21.1
  const criticalStroke = circumference * 0.07; // 18.5

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm flex flex-col justify-between h-full min-h-[260px]">
      {/* Card Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-teal-600" />
          <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
            Portfolio Overview
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/strata/schemes')}
          className="text-xs font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1 transition"
        >
          <span>View Details</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Donut & Metrics */}
      <div className="my-auto py-3 sm:py-4 flex items-center justify-around gap-6">
        {/* Donut Chart */}
        <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
            {/* Background Track */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#f1f5f9"
              strokeWidth="11"
            />
            {/* Healthy: 85% (Teal) */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#0d9488"
              strokeWidth="11"
              strokeDasharray={`${healthyStroke} ${circumference}`}
              strokeDashoffset={0}
              strokeLinecap="round"
            />
            {/* Attention: 8% (Blue) */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#3b82f6"
              strokeWidth="11"
              strokeDasharray={`${attentionStroke} ${circumference}`}
              strokeDashoffset={-(healthyStroke + 4)}
              strokeLinecap="round"
            />
            {/* Critical: 7% (Orange) */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#f97316"
              strokeWidth="11"
              strokeDasharray={`${criticalStroke} ${circumference}`}
              strokeDashoffset={-(healthyStroke + attentionStroke + 8)}
              strokeLinecap="round"
            />
          </svg>

          {/* Donut Inner Label */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-none font-sans">
              85%
            </span>
            <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 mt-1">
              Portfolio Health
            </span>
          </div>
        </div>

        {/* Legend List */}
        <div className="flex flex-col gap-2.5 sm:gap-3 min-w-[120px]">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-teal-500 shrink-0" />
              <span className="font-medium text-slate-700">Healthy</span>
            </div>
            <span className="font-bold text-slate-900 ml-4">10</span>
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
              <span className="font-medium text-slate-700">Attention</span>
            </div>
            <span className="font-bold text-slate-900 ml-4">1</span>
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-orange-500 shrink-0" />
              <span className="font-medium text-slate-700">Critical</span>
            </div>
            <span className="font-bold text-slate-900 ml-4">1</span>
          </div>
        </div>
      </div>

      {/* Segmented Progress Bar */}
      <div className="pt-3 border-t border-slate-100">
        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden flex">
          <div
            style={{ width: '85%' }}
            className="bg-teal-500 h-full"
            title="Healthy: 85%"
          />
          <div
            style={{ width: '8%' }}
            className="bg-amber-400 h-full"
            title="Attention: 8%"
          />
          <div
            style={{ width: '7%' }}
            className="bg-rose-500 h-full"
            title="Critical: 7%"
          />
        </div>
        <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400 mt-1 font-medium">
          <span>85% Healthy</span>
          <span>8% Attention</span>
          <span>7% Critical</span>
        </div>
      </div>
    </div>
  );
};
