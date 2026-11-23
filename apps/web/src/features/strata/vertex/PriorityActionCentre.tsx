import React from 'react';
import { AlertTriangle, Wrench, FileText, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const PriorityActionCentre: React.FC = () => {
  const navigate = useNavigate();

  const actions = [
    {
      id: 1,
      title: '2 Overdue Levies',
      subtitle: 'Action required for 2 owners',
      badge: 'Red Alert',
      badgeClass: 'bg-rose-50 text-rose-600 border border-rose-200/80',
      icon: AlertTriangle,
      iconColor: 'text-rose-500',
      actionRoute: '/app/strata/arrears',
    },
    {
      id: 2,
      title: '5 High Priority Work Orders',
      subtitle: 'Require immediate attention',
      badge: 'Amber Priority',
      badgeClass: 'bg-amber-50 text-amber-600 border border-amber-200/80',
      icon: Wrench,
      iconColor: 'text-amber-500',
      actionRoute: '/app/fm/work-orders',
    },
    {
      id: 3,
      title: '1 Expiring Compliance Document',
      subtitle: 'Due in 7 days',
      badge: 'Blue Info',
      badgeClass: 'bg-blue-50 text-blue-600 border border-blue-200/80',
      icon: FileText,
      iconColor: 'text-blue-500',
      actionRoute: '/app/common/suppliers',
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-500" />
          <h2 className="text-sm font-bold text-slate-900 tracking-tight">
            Action Centre
          </h2>
          <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
            3
          </span>
        </div>
        <button
          onClick={() => navigate('/app/common/approvals')}
          className="text-[11.5px] font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1 transition"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Action Rows */}
      <div className="space-y-2.5 flex-1 flex flex-col justify-around">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <div
              key={act.id}
              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/70 border border-slate-100 hover:border-slate-200 transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-white flex items-center justify-center shadow-xs shrink-0 border border-slate-100">
                  <Icon className={`w-3.5 h-3.5 ${act.iconColor}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate">
                    {act.title}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {act.subtitle}
                  </div>
                </div>
              </div>

              <button
                onClick={() => navigate(act.actionRoute)}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 transition shadow-xs shrink-0"
              >
                View
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
