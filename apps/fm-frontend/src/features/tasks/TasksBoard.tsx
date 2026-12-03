import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, RefreshCw } from 'lucide-react';
import { useCan } from '../../lib/myPermissions';
import { problemText } from '../../lib/apiClient';
import type { ApiWorkOrder } from '../../lib/fmApi';
import { approvalRef, type ApiApproval } from '../../lib/fmWorkApi';
import { LANE_TEXT, fetchMyOpenWorkOrders, fetchMyPendingApprovals, laneOf, type WorkLane } from '../../lib/fmMyWork';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] block hover:border-[#00B5A4]';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50 inline-flex items-center gap-1';
const STATUS_TEXT: Record<string, string> = {
  new: 'New',
  assigned: 'Assigned',
  accepted: 'Accepted',
  in_progress: 'In progress',
  on_hold: 'On hold',
  awaiting_approval: 'Awaiting approval',
};
const SLA_BADGE: Record<string, string> = { breached: 'bg-rose-50 text-rose-700 border-rose-200', at_risk: 'bg-amber-50 text-amber-700 border-amber-200' };
const money = (cents: number, currency: string) => new Intl.NumberFormat('en-AU', { style: 'currency', currency }).format(cents / 100);
const dueText = (iso: string | null | undefined) => (iso ? `due ${new Date(iso).toLocaleString('en-AU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'no due date');

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
      {text}
    </p>
  ) : null;

const Lane: React.FC<{ title: string; count: number | null; children: React.ReactNode }> = ({ title, count, children }) => (
  <section aria-label={title} className="bg-[#F7FAFD] rounded-2xl border border-[#E5EEF5] p-3 space-y-2.5 min-h-[180px]">
    <h2 className="flex items-center justify-between text-xs font-bold text-[#102747] px-1">
      {title}
      {count !== null && <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5EEF5] text-[10px]">{count}</span>}
    </h2>
    {children}
  </section>
);

/**
 * "My Work" (no tasks API): open work orders in the user's reach from GET /fm/me/work-orders (a technician or
 * contractor sees only their own) and the approvals waiting for this user. Each card opens the real record.
 */
export const TasksBoard: React.FC = () => {
  const { can, loaded } = useCan();
  const canRead = can('fm.workorder.read');
  const [tick, setTick] = useState(0);
  const [wos, setWos] = useState<ApiWorkOrder[] | null>(null);
  const [woError, setWoError] = useState<string | null>(null);
  const [approvals, setApprovals] = useState<ApiApproval[] | null>(null);
  const [apprError, setApprError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setApprovals(null);
    setApprError(null);
    fetchMyPendingApprovals()
      .then((a) => active && setApprovals(a))
      .catch((e) => active && setApprError(problemText(e, 'Approvals could not be loaded.')));
    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    setWos(null);
    setWoError(null);
    fetchMyOpenWorkOrders()
      .then((w) => active && setWos(w))
      .catch((e) => active && setWoError(problemText(e, 'Work orders could not be loaded.')));
    return () => {
      active = false;
    };
  }, [canRead, tick]);

  const lanes: WorkLane[] = ['todo', 'waiting', 'unassigned'];
  const inLane = (lane: WorkLane) => (wos ?? []).filter((w) => laneOf(w.status) === lane);

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747]">My Work</h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">Open work orders in your reach and approvals waiting for you, from the live records.</p>
        </div>
        <button type="button" className={small} onClick={() => setTick((t) => t + 1)}>
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <Lane title="Approvals for me" count={approvals?.length ?? null}>
          <Alert text={apprError} />
          {!approvals && !apprError && <p role="status" className="text-[11px] text-[#71849A] px-1">Loading…</p>}
          {approvals?.length === 0 && <p className="text-[11px] text-[#71849A] px-1">Nothing is waiting for your approval.</p>}
          {approvals?.map((a) => (
            <Link key={a.id} to="/app/common/approvals" className={card}>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#71849A]">{approvalRef(a)}</p>
              <p className="text-xs font-bold text-[#102747] mt-0.5">{a.title}</p>
              <p className="text-[11px] text-[#334B68] mt-1 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#00B5A4]" />
                {a.amount ? money(a.amount.amountCents, a.amount.currency) : 'Decide'}
              </p>
            </Link>
          ))}
        </Lane>

        {loaded && !canRead ? (
          <div className="lg:col-span-3 text-xs text-[#71849A] p-3" role="note">
            Your role does not include work orders.
          </div>
        ) : (
          lanes.map((lane) => {
            const rows = inLane(lane);
            return (
              <Lane key={lane} title={LANE_TEXT[lane]} count={wos ? rows.length : null}>
                {lane === 'todo' && <Alert text={woError} />}
                {!wos && !woError && <p role="status" className="text-[11px] text-[#71849A] px-1">Loading…</p>}
                {wos && rows.length === 0 && <p className="text-[11px] text-[#71849A] px-1">None.</p>}
                {rows.map((w) => (
                  <Link key={w.id} to={`/app/fm/work-orders/${w.id}`} className={card}>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#71849A] flex items-center justify-between gap-2">
                      <span>
                        {w.number} · {w.priority} · {STATUS_TEXT[w.status] ?? w.status}
                      </span>
                      {w.slaState && SLA_BADGE[w.slaState] && <span className={`px-1.5 py-0.5 rounded-full border text-[9px] ${SLA_BADGE[w.slaState]}`}>{w.slaState === 'breached' ? 'SLA breached' : 'SLA at risk'}</span>}
                    </p>
                    <p className="text-xs font-bold text-[#102747] mt-0.5 line-clamp-2">{w.description}</p>
                    <p className="text-[11px] text-[#334B68] mt-1">
                      {[w.assignment?.assigneeName, dueText(w.completeDueAt)].filter(Boolean).join(' · ')}
                    </p>
                  </Link>
                ))}
              </Lane>
            );
          })
        )}
      </div>
      {approvals?.length === 0 && wos?.length === 0 && (
        <p className="text-xs text-[#71849A] flex items-center gap-2">
          <ClipboardList className="w-4 h-4" /> You are all caught up.
        </p>
      )}
    </div>
  );
};

export default TasksBoard;
