import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Clock, Inbox, ArrowRight } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { SLAClock } from '../../components/ui/SLAClock';
import { problemText } from '../../lib/apiClient';
import { ACTIVE_STATUSES, fetchMyWorkOrders, OFFERED_STATUSES } from '../../lib/fieldApi';
import { fetchPropertyOptions, mapApiWorkOrderToUI } from '../../lib/fmApi';
import { useCan } from '../../lib/myPermissions';
import { type WorkOrder } from '../../types/fm';

/**
 * The technician's jobs (GET /fm/me/work-orders). "/field" lists work in hand (accepted, in progress, on hold);
 * "/field/upcoming" lists jobs offered and waiting to be accepted. The list API gives no schedule time, so jobs are
 * grouped by status, most urgent SLA first.
 */
export const FieldJobList: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isUpcoming = location.pathname.includes('/upcoming');
  const { can, loaded } = useCan();
  const allowed = can('fm.workorder.read');
  const [jobs, setJobs] = useState<WorkOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setError(null);
    Promise.all([fetchMyWorkOrders(), fetchPropertyOptions().catch(() => [])])
      .then(([page, props]) => {
        if (!active) return;
        const names = Object.fromEntries(props.map((p) => [p.id, p.name]));
        setJobs(page.data.map((w) => mapApiWorkOrderToUI(w, names)));
      })
      .catch((e) => active && setError(problemText(e, 'Your jobs could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed]);

  if (loaded && !allowed) {
    return (
      <p role="status" className="p-4 rounded-xl bg-white border border-[#E5EEF5] text-xs text-[#4A6585]">
        You do not have access to field jobs.
      </p>
    );
  }

  const wanted = isUpcoming ? OFFERED_STATUSES : ACTIVE_STATUSES;
  const current = (jobs ?? []).filter((w) => wanted.has(w.status)).sort((a, b) => b.slaPercentUsed - a.slaPercentUsed);

  return (
    <div className="space-y-4 font-sans">
      <div className="flex items-center gap-2">
        {isUpcoming ? <Inbox className="w-4 h-4 text-[#00B5A4]" /> : <Clock className="w-4 h-4 text-[#00B5A4]" />}
        <h2 className="text-sm font-bold text-[#102747] tracking-tight">{isUpcoming ? 'Offered Jobs (awaiting your acceptance)' : 'My Active Jobs'}</h2>
      </div>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}
      {!jobs && !error && <p className="text-xs text-[#71849A]">Loading your jobs…</p>}
      {jobs && current.length === 0 && (
        <p className="p-6 text-center rounded-xl border border-dashed border-[#D5E5F2] text-xs text-[#71849A]">
          {isUpcoming ? 'No jobs are waiting for you to accept.' : 'You have no active jobs.'}
        </p>
      )}

      <div className="space-y-3">
        {current.map((wo) => (
          <button
            type="button"
            key={wo.id}
            onClick={() => navigate(`/field/job/${wo.id}`)}
            className="w-full text-left p-4 rounded-xl bg-white border border-[#E5EEF5] hover:border-[#00B5A4] shadow-[0_2px_8px_rgba(8,41,74,0.04)] hover:shadow-md transition text-xs space-y-3 cursor-pointer"
          >
            <div className="flex justify-between items-start">
              <div>
                <span className="font-bold text-[#102747] text-sm">{wo.number}</span>
                <div className="text-[11px] text-[#71849A] font-medium mt-0.5">
                  {wo.propertyName} · {wo.priority} · {wo.category}
                </div>
              </div>
              <StatusBadge status={wo.status} />
            </div>

            <p className="text-[#334B68] font-medium leading-relaxed">{wo.description}</p>

            <div className="flex items-center justify-between pt-2.5 border-t border-[#F0F5FA] text-[11px]">
              {wo.slaDue ? <SLAClock dueIsoString={wo.slaDue} slaPercentUsed={wo.slaPercentUsed} slaState={wo.slaState} /> : <span className="text-[#71849A]">No SLA due date</span>}
              <span className="inline-flex items-center gap-1 font-bold text-[#008F87]">
                Open job <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
