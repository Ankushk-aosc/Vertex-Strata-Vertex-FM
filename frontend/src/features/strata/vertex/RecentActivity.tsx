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
      dotColor: 'bg-[#00B5A4] ring-[#DDF5F4]',
    },
    {
      id: 2,
      title: 'Levies payment received – $12,500',
      time: '3h ago',
      dotColor: 'bg-[#00A878] ring-[#e6f7f2]',
    },
    {
      id: 3,
      title: 'Compliance document expiring in 7 days',
      time: '5h ago',
      dotColor: 'bg-[#E59A28] ring-[#fdf4e7]',
    },
    {
      id: 4,
      title: 'New maintenance request submitted',
      time: '6h ago',
      dotColor: 'bg-[#1493B8] ring-[#EAF3F8]',
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-soft-sm flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#00B5A4]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight">
            Recent Activity
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/settings/audit')}
          className="text-[11.5px] font-semibold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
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
              <span className="font-medium text-[#334B68] truncate leading-snug">
                {item.title}
              </span>
            </div>
            <span className="text-[11px] font-normal text-[#71849A] shrink-0">
              {item.time}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
