import React from 'react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { SLAClock } from '../../components/ui/SLAClock';
import { mockWorkOrders } from '../../lib/mockData';
import { useNavigate, useLocation } from 'react-router-dom';
import { Navigation, Clock, Calendar, ArrowRight } from 'lucide-react';

export const FieldJobList: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isUpcoming = location.pathname.includes('/upcoming');

  // Today's urgent active jobs (WO-8801, WO-8802)
  const todayJobs = [
    {
      ...mockWorkOrders[0],
      scheduledTime: 'Today • 10:00 AM',
    },
    {
      ...mockWorkOrders[1],
      scheduledTime: 'Today • 01:30 PM',
    },
  ];

  // Upcoming scheduled dispatches (WO-8790, WO-8815, WO-8820)
  const upcomingJobs = [
    {
      ...mockWorkOrders[2], // WO-8790 - Aria Victoria Residences
      scheduledTime: 'Tomorrow • 09:00 AM',
      slaDue: '2026-11-26T17:00:00Z',
      slaPercentUsed: 15,
      slaState: 'normal' as const,
    },
    {
      ...mockWorkOrders[3], // WO-8815 - Harbourview Tower
      scheduledTime: 'Thu, 27 Nov • 11:00 AM',
      slaDue: '2026-11-27T17:00:00Z',
      slaPercentUsed: 22,
      slaState: 'normal' as const,
    },
    {
      ...mockWorkOrders[4], // WO-8820 - The Pacific Heights Complex
      scheduledTime: 'Fri, 28 Nov • 02:30 PM',
      slaDue: '2026-11-28T17:00:00Z',
      slaPercentUsed: 5,
      slaState: 'normal' as const,
    },
  ];

  const currentJobs = isUpcoming ? upcomingJobs : todayJobs;

  return (
    <div className="space-y-4 font-sans">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isUpcoming ? (
            <Calendar className="w-4 h-4 text-[#00B5A4]" />
          ) : (
            <Clock className="w-4 h-4 text-[#00B5A4]" />
          )}
          <h2 className="text-sm font-bold text-[#102747] tracking-tight">
            {isUpcoming ? 'Upcoming Scheduled Jobs' : "Today's Assigned Jobs"}
          </h2>
        </div>
      </div>

      <div className="space-y-3">
        {currentJobs.map((wo) => (
          <div
            key={wo.id}
            onClick={() => navigate(`/field/job/${wo.id}`)}
            className="p-4 rounded-xl bg-white border border-[#E5EEF5] hover:border-[#00B5A4] shadow-[0_2px_8px_rgba(8,41,74,0.04)] hover:shadow-md transition text-xs space-y-3 cursor-pointer"
          >
            <div className="flex justify-between items-start">
              <div>
                <span className="font-bold text-[#102747] text-sm">{wo.number}</span>
                <div className="text-[11px] text-[#71849A] font-medium mt-0.5">{wo.propertyName}</div>
              </div>
              <StatusBadge status={wo.status} />
            </div>

            <p className="text-[#334B68] font-medium leading-relaxed">{wo.description}</p>

            <div className="flex items-center justify-between pt-2.5 border-t border-[#F0F5FA] text-[11px]">
              <div className="flex items-center gap-1.5 text-[#71849A]">
                {isUpcoming ? (
                  <Calendar className="w-3.5 h-3.5 text-[#1493B8]" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-[#1493B8]" />
                )}
                <span className="font-medium">{wo.scheduledTime}</span>
              </div>
              <SLAClock
                dueIsoString={wo.slaDue}
                slaPercentUsed={wo.slaPercentUsed}
                slaState={wo.slaState}
              />
            </div>

            <button className="w-full py-2.5 bg-[#00B5A4] hover:bg-[#008F87] active:bg-[#006B65] text-white font-bold rounded-lg transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer">
              {isUpcoming ? (
                <>
                  <span>View Job Details & Plan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Navigate & Open Job</span>
                </>
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
