import React from 'react';
import { Building2, Users, Wrench, DollarSign } from 'lucide-react';
import { useTenant } from '../../../contexts/TenantContext';

interface KPICardProps {
  id: string;
  icon: React.ReactNode;
  value: string;
  label: string;
  change: string;
  subText: string;
  isPositive: boolean;
}

const KPICard: React.FC<KPICardProps> = ({
  id,
  icon,
  value,
  label,
  change,
  subText,
  isPositive,
}) => {
  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)] hover:shadow-[0_4px_12px_rgba(0,181,164,0.06)] hover:border-[#00B5A4]/40 transition-all relative overflow-hidden flex flex-col justify-between group">
      {/* Top Row: Icon + Value/Label + Change Badge */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          {/* Luminous Pale Teal Icon Box */}
          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC] group-hover:scale-105 transition-transform">
            {icon}
          </div>
          <div>
            <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">
              {value}
            </div>
            <div className="text-xs font-semibold text-[#71849A] mt-1 font-sans">
              {label}
            </div>
          </div>
        </div>

        {/* Change Badge */}
        <div
          className={`text-[11px] font-bold px-2 py-0.5 rounded-md flex items-center gap-0.5 shrink-0 border ${
            isPositive
              ? 'text-[#00A878] bg-[#E8FAF2] border-[#B6F0D8]'
              : 'text-[#E65B51] bg-[#FDF0EE] border-[#FAC7C3]'
          }`}
        >
          <span>{change}</span>
        </div>
      </div>

      {/* Bottom Micro-Metric & Wavy Sparkline */}
      <div className="mt-3 pt-2 border-t border-[#F0F5FA] flex items-center justify-between">
        <span className="text-[11px] font-medium text-[#71849A] truncate">
          {subText}
        </span>

        {/* Sparkline with lighter shade below the curve */}
        <svg
          className="w-20 h-5 overflow-visible shrink-0"
          viewBox="0 0 80 20"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id={`sparkGrad-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#27C6B8" stopOpacity="0.35" />
              <stop offset="65%" stopColor="#00B5A4" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#00B5A4" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Lighter shade filled area below the wavy line */}
          <path
            d="M 0 16 C 18 17, 22 4, 38 7 C 54 10, 62 15, 80 5 L 80 20 L 0 20 Z"
            fill={`url(#sparkGrad-${id})`}
          />

          {/* Top smooth wavy line */}
          <path
            d="M 0 16 C 18 17, 22 4, 38 7 C 54 10, 62 15, 80 5"
            fill="none"
            stroke="#27C6B8"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
};

export const KPISection: React.FC = () => {
  const { tenantMetrics } = useTenant();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {/* Card 1: Total Buildings */}
      <KPICard
        id="bld"
        icon={<Building2 className="w-4 h-4" />}
        value={tenantMetrics.buildingsCount}
        label="Total Buildings"
        change={tenantMetrics.buildingsChange}
        subText={tenantMetrics.buildingsSub}
        isPositive={true}
      />

      {/* Card 2: Total Assets */}
      <KPICard
        id="ast"
        icon={<Users className="w-4 h-4" />}
        value={tenantMetrics.assetsCount}
        label="Total Assets / Units"
        change={tenantMetrics.assetsChange}
        subText={tenantMetrics.assetsSub}
        isPositive={true}
      />

      {/* Card 3: Open Work Orders */}
      <KPICard
        id="wo"
        icon={<Wrench className="w-4 h-4" />}
        value={tenantMetrics.openWOs}
        label="Open Work Orders"
        change={tenantMetrics.openWOsChange}
        subText={tenantMetrics.openWOsSub}
        isPositive={false}
      />

      {/* Card 4: Maintenance Spend */}
      <KPICard
        id="spd"
        icon={<DollarSign className="w-4 h-4" />}
        value={tenantMetrics.spend}
        label="Maintenance Spend"
        change={tenantMetrics.spendChange}
        subText={tenantMetrics.spendSub}
        isPositive={true}
      />
    </div>
  );
};
