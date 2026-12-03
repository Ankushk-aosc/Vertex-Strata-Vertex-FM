import React from 'react';
import {
  Wrench,
  Users,
  BarChart2,
  CalendarCheck,
  Building,
  FileText,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const QuickActions: React.FC = () => {
  const navigate = useNavigate();

  const actions = [
    {
      title: 'Create\nWork Order',
      icon: Wrench,
      action: () => navigate('/app/fm/work-orders'),
    },
    {
      title: 'View\nVendors',
      icon: Users,
      action: () => navigate('/app/common/suppliers'),
    },
    {
      title: 'View\nAnalytics',
      icon: BarChart2,
      action: () => navigate('/app/fm/analytics'),
    },
    {
      title: 'Book\nInspection',
      icon: CalendarCheck,
      action: () => navigate('/app/fm/inspections'),
    },
    {
      title: 'Add\nProperty',
      icon: Building,
      action: () => navigate('/app/fm/properties'),
    },
    {
      title: 'Review\nApprovals',
      icon: FileText,
      action: () => navigate('/app/common/approvals'),
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col justify-between h-full min-h-[220px]">
      {/* Header: Quick Actions */}
      <div className="flex items-center gap-2 pb-2 border-b border-[#F0F5FA] mb-3">
        <Zap className="w-4 h-4 text-[#00B5A4] fill-[#00B5A4]" />
        <h2 className="text-sm font-bold text-[#102747] tracking-tight font-sans">
          Quick Actions
        </h2>
      </div>

      {/* 6 Action Cards */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 my-auto">
        {actions.map((act, idx) => {
          const Icon = act.icon;
          return (
            <button
              key={idx}
              onClick={act.action}
              className="flex flex-col items-center justify-center p-2.5 rounded-lg bg-[#F4F8FC] hover:bg-[#EAF3F8] border border-[#E5EEF5] hover:border-[#00B5A4]/60 hover:shadow-2xs transition-all group min-h-[95px] cursor-pointer"
            >
              <Icon className="w-4 h-4 mb-1.5 text-[#00B5A4] group-hover:scale-110 group-hover:text-[#008F87] transition-all" />
              <span className="text-[11px] font-bold text-[#102747] leading-tight text-center whitespace-pre-line font-sans">
                {act.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
