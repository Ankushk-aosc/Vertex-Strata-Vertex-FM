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
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-soft-sm flex flex-col justify-between h-full min-h-[260px]">
      {/* Card Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-[#00B5A4]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight">
            Portfolio Overview
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/strata/schemes')}
          className="text-xs font-semibold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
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
              stroke="#F4F8FC"
              strokeWidth="11"
            />
            {/* Healthy: 85% (Healthy Teal / #00A878) */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#00A878"
              strokeWidth="11"
              strokeDasharray={`${healthyStroke} ${circumference}`}
              strokeDashoffset={0}
              strokeLinecap="round"
            />
            {/* Attention: 8% (Warning Amber / #E59A28) */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#E59A28"
              strokeWidth="11"
              strokeDasharray={`${attentionStroke} ${circumference}`}
              strokeDashoffset={-(healthyStroke + 4)}
              strokeLinecap="round"
            />
            {/* Critical: 7% (Critical Rose / #E665B1) */}
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="transparent"
              stroke="#E665B1"
              strokeWidth="11"
              strokeDasharray={`${criticalStroke} ${circumference}`}
              strokeDashoffset={-(healthyStroke + attentionStroke + 8)}
              strokeLinecap="round"
            />
          </svg>

          {/* Donut Inner Label */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl sm:text-3xl font-black text-[#102747] tracking-tight leading-none font-sans">
              85%
            </span>
            <span className="text-[10px] sm:text-[11px] font-medium text-[#71849A] mt-1">
              Portfolio Health
            </span>
          </div>
        </div>

        {/* Legend List */}
        <div className="flex flex-col gap-2.5 sm:gap-3 min-w-[120px]">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00A878] shrink-0" />
              <span className="font-medium text-[#334B68]">Healthy</span>
            </div>
            <span className="font-bold text-[#102747] ml-4">10</span>
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E59A28] shrink-0" />
              <span className="font-medium text-[#334B68]">Attention</span>
            </div>
            <span className="font-bold text-[#102747] ml-4">1</span>
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E665B1] shrink-0" />
              <span className="font-medium text-[#334B68]">Critical</span>
            </div>
            <span className="font-bold text-[#102747] ml-4">1</span>
          </div>
        </div>
      </div>

      {/* Segmented Progress Bar */}
      <div className="pt-3 border-t border-[#E2E8F0]">
        <div className="h-2 w-full bg-[#EAF3F8] rounded-full overflow-hidden flex">
          <div
            style={{ width: '85%' }}
            className="bg-[#00A878] h-full"
            title="Healthy: 85%"
          />
          <div
            style={{ width: '8%' }}
            className="bg-[#E59A28] h-full"
            title="Attention: 8%"
          />
          <div
            style={{ width: '7%' }}
            className="bg-[#E665B1] h-full"
            title="Critical: 7%"
          />
        </div>
        <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-[#71849A] mt-1 font-medium">
          <span>85% Healthy</span>
          <span>8% Attention</span>
          <span>7% Critical</span>
        </div>
      </div>
    </div>
  );
};
