import React from 'react';
import { BarChart2, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const AssetHealth: React.FC = () => {
  const navigate = useNavigate();

  const circumference = 263.89;
  const operationalStroke = circumference * 0.85; // 224.3 (85%)
  const attentionStroke = circumference * 0.08;   // 21.1 (8%)
  const criticalStroke = circumference * 0.07;    // 18.5 (7%)

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col justify-between h-full min-h-[250px]">
      {/* Header: Portfolio Overview + View Details */}
      <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-[#00B5A4]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight font-sans">
            Portfolio Overview
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/fm/assets')}
          className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
        >
          <span>View Details</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Donut Chart & Legend */}
      <div className="my-auto py-3 flex items-center justify-around gap-6">
        {/* Donut Chart */}
        <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
          <svg className="w-full h-full -rotate-90 drop-shadow-xs" viewBox="0 0 100 100">
            {/* Background Track */}
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="transparent"
              stroke="#F4F8FC"
              strokeWidth="11"
            />
            {/* Healthy: 85% (#008F87 Deep Teal) */}
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="transparent"
              stroke="#008F87"
              strokeWidth="11"
              strokeDasharray={`${operationalStroke} ${circumference}`}
              strokeDashoffset={0}
              strokeLinecap="round"
            />
            {/* Attention: 8% (#68E0D6 Light Teal) */}
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="transparent"
              stroke="#68E0D6"
              strokeWidth="11"
              strokeDasharray={`${attentionStroke} ${circumference}`}
              strokeDashoffset={-(operationalStroke + 2)}
            />
            {/* Critical: 7% (Soft Blue #B8E9F2 matching explicit specification) */}
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="transparent"
              stroke="#B8E9F2"
              strokeWidth="11"
              strokeDasharray={`${criticalStroke} ${circumference}`}
              strokeDashoffset={-(operationalStroke + attentionStroke + 4)}
            />
          </svg>

          {/* Donut Inner Label: 85% Portfolio Health */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl sm:text-3xl font-black text-[#102747] tracking-tight leading-none font-sans">
              85%
            </span>
            <span className="text-[10.5px] font-semibold text-[#71849A] mt-1 font-sans">
              Portfolio Health
            </span>
          </div>
        </div>

        {/* Legend List */}
        <div className="flex flex-col gap-2.5 min-w-[125px]">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#008F87] shrink-0 shadow-[0_0_6px_rgba(0,143,135,0.6)]" />
              <span className="font-semibold text-[#334B68]">Healthy</span>
            </div>
            <span className="font-sans text-xs font-bold text-[#102747] ml-4">10</span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#68E0D6] shrink-0 shadow-[0_0_6px_rgba(104,224,214,0.6)]" />
              <span className="font-semibold text-[#334B68]">Attention</span>
            </div>
            <span className="font-sans text-xs font-bold text-[#102747] ml-4">1</span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#B8E9F2] shrink-0 shadow-[0_0_6px_rgba(184,233,242,0.8)]" />
              <span className="font-semibold text-[#334B68]">Critical</span>
            </div>
            <span className="font-sans text-xs font-bold text-[#102747] ml-4">1</span>
          </div>
        </div>
      </div>
    </div>
  );
};
