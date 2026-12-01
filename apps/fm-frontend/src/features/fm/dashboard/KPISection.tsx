import React from 'react';
import { Building2, Boxes, Wrench, DollarSign } from 'lucide-react';
import { compactMoney, type FmDashboardData } from '../../../lib/fmDashboardApi';

interface KPICardProps {
  icon: React.ReactNode;
  value: string;
  label: string;
  subText: string;
}

const KPICard: React.FC<KPICardProps> = ({ icon, value, label, subText }) => (
  <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)] hover:shadow-[0_4px_12px_rgba(0,181,164,0.06)] hover:border-[#00B5A4]/40 transition-all flex flex-col justify-between group">
    <div className="flex items-center gap-3">
      <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC] group-hover:scale-105 transition-transform">{icon}</div>
      <div>
        <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">{value}</div>
        <div className="text-xs font-semibold text-[#71849A] mt-1 font-sans">{label}</div>
      </div>
    </div>
    <div className="mt-3 pt-2 border-t border-[#F0F5FA]">
      <span className="text-[11px] font-medium text-[#71849A] truncate block">{subText}</span>
    </div>
  </div>
);

/** FE-06: the four headline figures from GET /fm/dashboard ("—" until it answers; "Not in your role" when withheld). */
export const KPISection: React.FC<{ data: FmDashboardData | null }> = ({ data }) => {
  const k = data?.kpis;
  const dash = '—';
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      <KPICard icon={<Building2 className="w-4.5 h-4.5" />} value={k ? String(k.properties) : dash} label="Properties" subText="Sites in your portfolio" />
      <KPICard
        icon={<Boxes className="w-4.5 h-4.5" />}
        value={k ? (k.assets === null ? dash : k.assets.toLocaleString()) : dash}
        label="Registered Assets"
        subText={k && k.assets === null ? 'Not available to your role' : 'On the asset register'}
      />
      <KPICard
        icon={<Wrench className="w-4.5 h-4.5" />}
        value={k ? k.openWorkOrders.toLocaleString() : dash}
        label="Open Work Orders"
        subText={k ? `${k.openP1} P1 emergenc${k.openP1 === 1 ? 'y' : 'ies'} open` : ' '}
      />
      <KPICard
        icon={<DollarSign className="w-4.5 h-4.5" />}
        value={k ? (k.spendLast12MonthsCents === null ? dash : compactMoney(k.spendLast12MonthsCents, data?.currency)) : dash}
        label="Maintenance Spend"
        subText={k && k.spendLast12MonthsCents === null ? 'Not available to your role' : 'Work order costs, last 12 months'}
      />
    </div>
  );
};
