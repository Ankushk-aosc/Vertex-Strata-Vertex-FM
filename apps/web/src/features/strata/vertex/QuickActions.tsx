import React from 'react';
import {
  Wrench,
  Users,
  FileBarChart,
  ClipboardCheck,
  Building2,
  Wallet,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const QuickActions: React.FC = () => {
  const navigate = useNavigate();

  const actions = [
    {
      title: 'Create Work Order',
      icon: Wrench,
      iconColor: 'text-[#0D4775]',
      bgColor: 'bg-[#EAF3F8] hover:bg-[#DDF5F4]',
      action: () => navigate('/app/fm/work-orders'),
    },
    {
      title: 'View Owners',
      icon: Users,
      iconColor: 'text-[#008F87]',
      bgColor: 'bg-[#DDF5F4] hover:bg-[#B8E9F2]',
      action: () => navigate('/app/strata/roll'),
    },
    {
      title: 'Generate Report',
      icon: FileBarChart,
      iconColor: 'text-[#00B5A4]',
      bgColor: 'bg-[#EAF3F8] hover:bg-[#DDF5F4]',
      action: () => navigate('/app/strata/reports'),
    },
    {
      title: 'Book Inspection',
      icon: ClipboardCheck,
      iconColor: 'text-[#E59A28]',
      bgColor: 'bg-[#fdf4e7] hover:bg-[#fce8cd]',
      action: () => navigate('/app/fm/ppm'),
    },
    {
      title: 'Add Property',
      icon: Building2,
      iconColor: 'text-[#1493B8]',
      bgColor: 'bg-[#DDF5F4] hover:bg-[#B8E9F2]',
      action: () => navigate('/app/strata/schemes'),
    },
    {
      title: 'View Invoices',
      icon: Wallet,
      iconColor: 'text-[#0D4775]',
      bgColor: 'bg-[#EAF3F8] hover:bg-[#B8E9F2]',
      action: () => navigate('/app/strata/invoices'),
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-soft-sm flex flex-col justify-between h-full min-h-[260px]">
      {/* Header */}
      <div className="flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
        <Zap className="w-4 h-4 text-[#00B5A4] fill-[#00B5A4]" />
        <h2 className="text-sm font-bold text-[#102747] tracking-tight">
          Quick Actions
        </h2>
      </div>

      {/* 3x2 Grid matching Portfolio Overview height */}
      <div className="grid grid-cols-3 gap-3 my-auto py-2">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.title}
              onClick={act.action}
              className={`flex flex-col items-center justify-center p-3 rounded-lg border border-[#E2E8F0]/70 hover:border-[#00B5A4]/40 hover:shadow-soft-sm transition-all group ${act.bgColor}`}
            >
              <Icon className={`w-5 h-5 mb-1.5 transition-transform group-hover:scale-105 ${act.iconColor}`} />
              <span className="text-[11.5px] font-semibold text-[#102747] leading-tight text-center">
                {act.title}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom subtle hint */}
      <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#71849A]">
        <span>One-click common operations</span>
        <span className="font-semibold text-[#00B5A4]">6 shortcuts</span>
      </div>
    </div>
  );
};
