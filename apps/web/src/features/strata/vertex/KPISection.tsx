import React from 'react';
import { Building2, Users, Wrench, Wallet } from 'lucide-react';

interface KPICardProps {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  value: string;
  label: string;
  change: string;
  isPositive: boolean;
  strokeColor: string;
  sparklinePath: string;
}

const KPICard: React.FC<KPICardProps> = ({
  icon,
  iconBg,
  iconColor,
  value,
  label,
  change,
  isPositive,
  strokeColor,
  sparklinePath,
}) => {
  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-soft-sm hover:shadow-soft transition-shadow relative overflow-hidden flex flex-col justify-between">
      {/* Top Row: Icon + Value + Change Badge */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}
          >
            {icon}
          </div>
          <div>
            <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">
              {value}
            </div>
            <div className="text-[11.5px] font-medium text-[#71849A] mt-1">
              {label}
            </div>
          </div>
        </div>

        {/* Change Badge */}
        <div
          className={`px-2 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-0.5 shrink-0 ${
            isPositive
              ? 'bg-[#e6f7f2] text-[#00A878] border border-[#a3e8d2]'
              : 'bg-[#fdeff7] text-[#E665B1] border border-[#f8c2e1]'
          }`}
        >
          <span>{change}</span>
        </div>
      </div>

      {/* Bottom Sparkline Mini Graph */}
      <div className="mt-3 pt-1 flex items-end justify-end">
        <svg
          className="w-full h-6 overflow-visible"
          viewBox="0 0 100 24"
          preserveAspectRatio="none"
        >
          <path
            d={sparklinePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
};

export const KPISection: React.FC = () => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* Card 1: Total Buildings */}
      <KPICard
        icon={<Building2 className="w-4 h-4" />}
        iconBg="bg-[#EAF3F8]"
        iconColor="text-[#0D4775]"
        value="12"
        label="Total Buildings"
        change="↑ 5%"
        isPositive={true}
        strokeColor="#00B5A4"
        sparklinePath="M 0 18 Q 20 22, 40 14 T 70 16 T 100 8"
      />

      {/* Card 2: Total Owners */}
      <KPICard
        icon={<Users className="w-4 h-4" />}
        iconBg="bg-[#DDF5F4]"
        iconColor="text-[#008F87]"
        value="1,250"
        label="Total Owners"
        change="↑ 8%"
        isPositive={true}
        strokeColor="#1493B8"
        sparklinePath="M 0 16 Q 25 18, 50 12 T 80 14 T 100 6"
      />

      {/* Card 3: Open Work Orders */}
      <KPICard
        icon={<Wrench className="w-4 h-4" />}
        iconBg="bg-[#EAF3F8]"
        iconColor="text-[#1493B8]"
        value="48"
        label="Open Work Orders"
        change="↓ 12%"
        isPositive={false}
        strokeColor="#E665B1"
        sparklinePath="M 0 8 Q 20 6, 45 16 T 75 14 T 100 18"
      />

      {/* Card 4: Outstanding Levies */}
      <KPICard
        icon={<Wallet className="w-4 h-4" />}
        iconBg="bg-[#fdf4e7]"
        iconColor="text-[#E59A28]"
        value="$245K"
        label="Outstanding Levies"
        change="↑ 3%"
        isPositive={true}
        strokeColor="#E59A28"
        sparklinePath="M 0 14 Q 25 10, 50 16 T 80 10 T 100 6"
      />
    </div>
  );
};
