import React from 'react';
import {
  Wrench,
  UsersRound,
  FileBarChart,
  CalendarCheck,
  Building,
  Receipt,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const QuickActions: React.FC = () => {
  const navigate = useNavigate();

  const actions = [
    {
      title: 'Create Work Order',
      icon: Wrench,
      iconColor: 'text-blue-600',
      bgColor: 'bg-blue-50/70 hover:bg-blue-100/70',
      action: () => navigate('/app/fm/work-orders'),
    },
    {
      title: 'View Owners',
      icon: UsersRound,
      iconColor: 'text-purple-600',
      bgColor: 'bg-purple-50/70 hover:bg-purple-100/70',
      action: () => navigate('/app/strata/roll'),
    },
    {
      title: 'Generate Report',
      icon: FileBarChart,
      iconColor: 'text-teal-600',
      bgColor: 'bg-teal-50/70 hover:bg-teal-100/70',
      action: () => navigate('/app/strata/reports'),
    },
    {
      title: 'Book Inspection',
      icon: CalendarCheck,
      iconColor: 'text-orange-600',
      bgColor: 'bg-orange-50/70 hover:bg-orange-100/70',
      action: () => navigate('/app/fm/ppm'),
    },
    {
      title: 'Add Property',
      icon: Building,
      iconColor: 'text-sky-600',
      bgColor: 'bg-sky-50/70 hover:bg-sky-100/70',
      action: () => navigate('/app/strata/schemes'),
    },
    {
      title: 'View Invoices',
      icon: Receipt,
      iconColor: 'text-indigo-600',
      bgColor: 'bg-indigo-50/70 hover:bg-indigo-100/70',
      action: () => navigate('/app/strata/invoices'),
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm flex flex-col justify-between h-full min-h-[260px]">
      {/* Header */}
      <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
        <Zap className="w-4 h-4 text-blue-600 fill-blue-600" />
        <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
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
              className={`flex flex-col items-center justify-center p-3 rounded-xl border border-slate-100 hover:border-slate-200 hover:shadow-xs transition-all group ${act.bgColor}`}
            >
              <Icon className={`w-5 h-5 mb-1.5 transition-transform group-hover:scale-110 ${act.iconColor}`} />
              <span className="text-[11px] font-semibold text-slate-700 leading-tight text-center">
                {act.title}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom subtle hint */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span>One-click common operations</span>
        <span className="font-semibold text-teal-600">6 shortcuts</span>
      </div>
    </div>
  );
};
