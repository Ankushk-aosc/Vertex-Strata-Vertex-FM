import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarClock, ClipboardList, FileCheck } from 'lucide-react';
import type { OpsCentreData } from '../../../lib/fmApi';
import type { FmDashboardData } from '../../../lib/fmDashboardApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col min-h-[220px]';
const PRIORITY = { P1: 'bg-rose-50 text-rose-700 border-rose-200', P2: 'bg-amber-50 text-amber-800 border-amber-200', P3: 'bg-sky-50 text-sky-800 border-sky-200', P4: 'bg-slate-50 text-slate-700 border-slate-200' } as Record<string, string>;
const statusText = (s: string) => s.replace(/_/g, ' ');

const Panel: React.FC<{ icon: React.ReactNode; title: string; link?: { label: string; to: string }; children: React.ReactNode }> = ({ icon, title, link, children }) => {
  const navigate = useNavigate();
  return (
    <section className={card} aria-label={title}>
      <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#102747]">
          {icon}
          {title}
        </h2>
        {link && (
          <button type="button" onClick={() => navigate(link.to)} className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1">
            {link.label}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="pt-2 flex-1">{children}</div>
    </section>
  );
};

const Empty: React.FC<{ text: string }> = ({ text }) => <p className="text-xs text-[#71849A] py-2">{text}</p>;

/**
 * FE-06: recent work orders and upcoming planned maintenance (GET /fm/dashboard), SLA alerts and work awaiting
 * approval (GET /fm/ops-centre). `null` data means still loading.
 */
export const OperationalOverview: React.FC<{ data: FmDashboardData | null; ops: OpsCentreData | null }> = ({ data, ops }) => {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
      <Panel icon={<ClipboardList className="w-4 h-4 text-[#00B5A4]" />} title="Recent Work Orders" link={{ label: 'All', to: '/app/fm/work-orders' }}>
        {!data && <Empty text="Loading…" />}
        {data && data.recentWorkOrders.length === 0 && <Empty text="No work orders yet." />}
        <ul className="divide-y divide-[#F0F5FA]">
          {data?.recentWorkOrders.map((w) => (
            <li key={w.id}>
              <button type="button" onClick={() => navigate(`/app/fm/work-orders/${w.id}`)} className="w-full text-left py-2 hover:bg-[#F8FAFC] rounded">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-[#102747]">{w.number}</span>
                  <span className={`px-1.5 rounded border text-[10px] font-bold ${PRIORITY[w.priority] ?? PRIORITY.P4}`}>{w.priority}</span>
                  <span className="ml-auto text-[10px] font-semibold text-[#71849A] capitalize">{statusText(w.status)}</span>
                </div>
                <p className="text-xs text-[#334B68] truncate">{w.description}</p>
                {w.propertyName && <p className="text-[10px] text-[#71849A] truncate">{w.propertyName}</p>}
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel icon={<CalendarClock className="w-4 h-4 text-[#00B5A4]" />} title="Upcoming Maintenance" link={{ label: 'Planner', to: '/app/fm/planner' }}>
        {!data && <Empty text="Loading…" />}
        {data && data.upcomingMaintenance.length === 0 && <Empty text="Nothing planned in the next 14 days." />}
        <ul className="divide-y divide-[#F0F5FA]">
          {data?.upcomingMaintenance.map((m) => (
            <li key={m.scheduleId} className="py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#102747] truncate">{m.planName}</span>
                {m.statutory && <span className="px-1.5 rounded border text-[10px] font-bold bg-violet-50 text-violet-700 border-violet-200">Statutory</span>}
              </div>
              <p className="text-[10px] text-[#71849A] truncate">
                {m.propertyName} · due {m.dueDate}
                {m.trade ? ` · ${m.trade}` : ''}
              </p>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel icon={<AlertTriangle className="w-4 h-4 text-rose-600" />} title="SLA Alerts" link={{ label: 'Ops Centre', to: '/app/fm/ops-centre' }}>
        {!ops && <Empty text="Loading…" />}
        {ops && (
          <p className="text-[11px] text-[#334B68] pb-1">
            <strong className="text-rose-700">{ops.sla.breachedCount}</strong> breached · <strong className="text-amber-700">{ops.sla.atRiskCount}</strong> at risk
          </p>
        )}
        {ops && ops.sla.alerts.length === 0 && <Empty text="No open work order is at risk of missing its SLA." />}
        <ul className="divide-y divide-[#F0F5FA]">
          {ops?.sla.alerts.slice(0, 5).map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => navigate(`/app/fm/work-orders/${a.id}`)} className="w-full text-left py-2 hover:bg-[#F8FAFC] rounded">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-[#102747]">{a.number}</span>
                  <span className={`text-[10px] font-bold ${a.slaState === 'breached' ? 'text-rose-700' : 'text-amber-700'}`}>{a.slaState === 'breached' ? 'Breached' : 'At risk'}</span>
                </div>
                <p className="text-xs text-[#334B68] truncate">{a.description}</p>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel icon={<FileCheck className="w-4 h-4 text-[#00B5A4]" />} title="Needs Attention" link={{ label: 'Work orders', to: '/app/fm/work-orders' }}>
        {!ops && <Empty text="Loading…" />}
        {ops && (
          <dl className="space-y-2.5 text-xs">
            {[
              ['Awaiting approval', ops.awaitingApprovalCount],
              ['Not yet assigned', ops.unassignedCount],
              ['Planned jobs today', `${ops.todayPlanned.done} of ${ops.todayPlanned.total} done`],
              ...(ops.complianceAlerts ? ([['Non-compliant suppliers', ops.complianceAlerts.nonCompliantCount]] as Array<[string, number]>) : []),
            ].map(([label, value]) => (
              <div key={String(label)} className="flex items-center justify-between gap-3">
                <dt className="text-[#334B68] font-semibold">{label}</dt>
                <dd className="font-bold text-[#102747] font-mono">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Panel>
    </div>
  );
};
