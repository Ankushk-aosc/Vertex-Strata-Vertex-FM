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
      badgeClass: 'bg-[#fdeff7] text-[#E665B1] border border-[#f8c2e1]',
      icon: AlertTriangle,
      iconColor: 'text-[#E665B1]',
      actionRoute: '/app/strata/arrears',
    },
    {
      id: 2,
      title: '5 High Priority Work Orders',
      subtitle: 'Require immediate attention',
      badgeClass: 'bg-[#fdf4e7] text-[#E59A28] border border-[#f8d8a7]',
      icon: Wrench,
      iconColor: 'text-[#E59A28]',
      actionRoute: '/app/fm/work-orders',
    },
    {
      id: 3,
      title: '1 Expiring Compliance Document',
      subtitle: 'Due in 7 days',
      badgeClass: 'bg-[#EAF3F8] text-[#1493B8] border border-[#B8E9F2]',
      icon: FileText,
      iconColor: 'text-[#1493B8]',
      actionRoute: '/app/common/suppliers',
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-soft-sm flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#E665B1]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight">
            Action Centre
          </h2>
          <span className="w-4 h-4 rounded-full bg-[#E665B1] text-white text-[10px] font-bold flex items-center justify-center">
            3
          </span>
        </div>
        <button
          onClick={() => navigate('/app/common/approvals')}
          className="text-[11.5px] font-semibold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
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
              className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#F4F8FC] border border-[#E2E8F0] hover:border-[#B8E9F2] transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-md bg-white flex items-center justify-center shadow-soft-sm shrink-0 border border-[#E2E8F0]">
                  <Icon className={`w-3.5 h-3.5 ${act.iconColor}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#102747] truncate">
                    {act.title}
                  </div>
                  <div className="text-[10px] text-[#71849A] truncate">
                    {act.subtitle}
                  </div>
                </div>
              </div>

              <button
                onClick={() => navigate(act.actionRoute)}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[#E665B1] hover:text-white bg-white hover:bg-[#E665B1] border border-[#f8c2e1] transition shadow-soft-sm shrink-0"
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
