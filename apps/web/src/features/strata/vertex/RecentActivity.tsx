import React from 'react';
import { Clock, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const RecentActivity: React.FC = () => {
  const navigate = useNavigate();

  const activities = [
    {
      id: 1,
      title: 'Work Order #WO-1024 updated to In Progress',
      time: '2h ago',
      dotColor: 'bg-teal-500 ring-teal-100',
    },
    {
      id: 2,
      title: 'Levies payment received – $12,500',
      time: '3h ago',
      dotColor: 'bg-emerald-500 ring-emerald-100',
    },
    {
      id: 3,
      title: 'Compliance document expiring in 7 days',
      time: '5h ago',
      dotColor: 'bg-amber-500 ring-amber-100',
    },
    {
      id: 4,
      title: 'New maintenance request submitted',
      time: '6h ago',
      dotColor: 'bg-blue-500 ring-blue-100',
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-teal-600" />
          <h2 className="text-sm font-bold text-slate-900 tracking-tight">
            Recent Activity
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/settings/audit')}
          className="text-[11.5px] font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1 transition"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Activity Timeline Items */}
      <div className="space-y-3.5 flex-1 flex flex-col justify-around">
        {activities.map((item) => (
          <div key={item.id} className="flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ring-4 ${item.dotColor}`}
              />
              <span className="font-medium text-slate-700 truncate leading-snug">
                {item.title}
              </span>
            </div>
            <span className="text-[11px] font-normal text-slate-400 shrink-0">
              {item.time}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
