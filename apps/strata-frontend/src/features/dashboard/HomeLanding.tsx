import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CheckSquare, Bell, ArrowRight, Receipt, FileText, Landmark, ShieldCheck, Sparkles, Users, Clock, ChevronRight } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, fetchStrataDashboard, type ApiDashboardData } from '../../services/api/vertexApi';
import { fetchMeSummary, fetchMyOpenTasks, fetchRecentNotifications, roleNames, type HomeNotification, type HomeTask, type MeSummary } from '../../services/api/homeApi';

/** Navigation only: each shortcut opens a screen, shown when the user holds the permission that screen needs. */
const QUICK_SHORTCUTS = [
  { label: 'Strata Dashboard', desc: 'Portfolio KPIs and trust cash', to: '/app/fm/dashboard', icon: Building2, color: 'bg-[#DDF5F4] text-[#008F87]', permission: 'strata.report.run' },
  { label: 'Levy Runs', desc: 'Levy schedules and notices', to: '/app/finance/levies', icon: Receipt, color: 'bg-sky-50 text-sky-700', permission: null },
  { label: 'Term Deposits', desc: 'Scheme funds invested at a bank', to: '/app/finance/term-deposits', icon: Landmark, color: 'bg-emerald-50 text-emerald-700', permission: null },
  { label: 'My Tasks', desc: 'Your task board', to: '/app/tasks', icon: CheckSquare, color: 'bg-amber-50 text-amber-700', permission: 'task.manage' },
  { label: 'Documents Library', desc: 'By-laws, minutes and insurance', to: '/app/documents', icon: FileText, color: 'bg-indigo-50 text-indigo-700', permission: null },
  { label: 'AI Draft Review', desc: 'Drafts waiting for review', to: '/app/ai/drafts', icon: Sparkles, color: 'bg-purple-50 text-purple-700', permission: null },
] as const;

const card = 'bg-white rounded-xl border border-slate-200 p-5 space-y-4';
const muted = 'text-xs text-slate-500';
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : 'No due date');

/**
 * Home: who is signed in and where (GET /me), portfolio KPIs (GET /strata/dashboard, strata.report.run), the user's
 * open tasks (GET /tasks, task.manage) and latest notifications (GET /notifications). No sample data.
 */
export const HomeLanding: React.FC = () => {
  const navigate = useNavigate();
  const { can, loaded } = useCan();
  const [me, setMe] = useState<MeSummary | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [dash, setDash] = useState<ApiDashboardData | null>(null);
  const [dashError, setDashError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [notes, setNotes] = useState<{ data: HomeNotification[]; unread: number } | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const canDash = can('strata.report.run');
  const canTasks = can('task.manage');

  useEffect(() => {
    fetchMeSummary()
      .then(setMe)
      .catch((e) => setMeError(apiErrorMessage(e, 'Your profile could not be loaded.')));
    fetchRecentNotifications()
      .then(setNotes)
      .catch((e) => setNotesError(apiErrorMessage(e, 'Notifications could not be loaded.')));
  }, []);
  useEffect(() => {
    if (!canDash) return;
    fetchStrataDashboard()
      .then(setDash)
      .catch((e) => setDashError(apiErrorMessage(e, 'The portfolio figures could not be loaded.')));
  }, [canDash]);
  useEffect(() => {
    if (!canTasks) return;
    fetchMyOpenTasks()
      .then(setTasks)
      .catch((e) => setTasksError(apiErrorMessage(e, 'Your tasks could not be loaded.')));
  }, [canTasks]);

  const roles = roleNames(me?.roles);
  const otherOrgs = (me?.tenants?.length ?? 0) - 1;
  const shortcuts = QUICK_SHORTCUTS.filter((s) => s.permission === null || can(s.permission));

  return (
    <div className="space-y-6 font-sans">
      <div className="bg-gradient-to-r from-[#08294A] to-[#0D4775] rounded-2xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          {roles.length ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 text-[#68E0D6] text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              {roles.join(' · ')}
            </div>
          ) : null}
          <h1 className="text-2xl font-extrabold tracking-tight">{me?.user?.name ? `Welcome back, ${me.user.name}` : 'Welcome back'}</h1>
          {meError ? <p className="text-xs text-rose-200">{meError}</p> : null}
          {me?.tenant?.name ? (
            <p className="text-xs text-slate-300">
              Active organisation: <strong className="text-white">{me.tenant.name}</strong>
              {dash ? ` · ${dash.kpis.totalSchemes} schemes` : ''}
              {otherOrgs > 0 ? ` · you also belong to ${otherOrgs} other organisation${otherOrgs === 1 ? '' : 's'}` : ''}
            </p>
          ) : null}
        </div>
        {canDash ? (
          <button
            type="button"
            onClick={() => navigate('/app/fm/dashboard')}
            className="px-4 py-2.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
          >
            Open Portfolio Dashboard
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {canDash ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {dashError ? <p className="col-span-full text-xs text-red-700">{dashError}</p> : null}
          {!dash && !dashError ? <p className={`col-span-full ${muted}`}>Loading portfolio figures…</p> : null}
          {dash ? (
            <>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className={muted}>Trust cash</div>
                <MoneyText cents={dash.kpis.trustCashCents} currency={dash.currency} className="text-lg font-extrabold text-[#102747]" />
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className={muted}>Arrears</div>
                <MoneyText cents={dash.kpis.arrearsTotalCents} currency={dash.currency} className="text-lg font-extrabold text-[#102747]" />
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className={muted}>Lots paid in full</div>
                <div className="text-lg font-extrabold text-[#102747]">
                  {dash.kpis.paidInFullPct}% <span className={muted}>({dash.kpis.paidLots} of {dash.kpis.totalLots})</span>
                </div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className={muted}>Invoices pending</div>
                <div className="text-lg font-extrabold text-[#102747]">{dash.kpis.pendingInvoicesCount}</div>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      <div>
        <h2 className="text-sm font-extrabold text-[#102747] mb-3">Quick Shortcuts</h2>
        {!loaded ? <p className={muted}>Loading…</p> : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {loaded &&
            shortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="bg-white p-4 rounded-xl border border-slate-200 hover:border-[#00B5A4] hover:shadow-sm transition text-left flex items-center justify-between group cursor-pointer"
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold text-[#102747] group-hover:text-[#008F87]">{item.label}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#00B5A4]" />
                </button>
              );
            })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {canTasks ? (
          <div className={card}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#00B5A4]" />
                <h3 className="text-sm font-extrabold text-[#102747]">My Open Tasks</h3>
              </div>
              <button type="button" onClick={() => navigate('/app/tasks')} className="text-xs font-bold text-[#008F87] hover:underline cursor-pointer">
                View Board →
              </button>
            </div>
            {tasksError ? <p className="text-xs text-red-700">{tasksError}</p> : null}
            {!tasks && !tasksError ? <p className={muted}>Loading tasks…</p> : null}
            {tasks && tasks.length === 0 ? <p className={muted}>You have no open tasks.</p> : null}
            <div className="divide-y divide-slate-100">
              {tasks?.slice(0, 6).map((task) => (
                <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#102747]">{task.title}</div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1">
                      <Clock className="w-3 h-3" />
                      <span>{when(task.dueAt)}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                      task.priority === 'urgent' ? 'bg-rose-50 text-rose-700 border border-rose-200' : task.priority === 'high' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {task.priority}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className={card}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#00B5A4]" />
              <h3 className="text-sm font-extrabold text-[#102747]">Recent Notifications{notes?.unread ? ` (${notes.unread} unread)` : ''}</h3>
            </div>
            {can('platform.user.manage') ? (
              <button type="button" onClick={() => navigate('/app/users')} className="text-xs font-bold text-[#008F87] hover:underline flex items-center gap-1 cursor-pointer">
                <Users className="w-3.5 h-3.5" />
                Team Access
              </button>
            ) : null}
          </div>
          {notesError ? <p className="text-xs text-red-700">{notesError}</p> : null}
          {!notes && !notesError ? <p className={muted}>Loading notifications…</p> : null}
          {notes && notes.data.length === 0 ? <p className={muted}>No notifications yet.</p> : null}
          <div className="space-y-3">
            {notes?.data.map((n) => (
              <div key={n.id} className={`p-3 rounded-xl border ${n.read ? 'border-slate-100 bg-[#F8FAFC]' : 'border-[#00B5A4]/40 bg-white'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#102747]">{n.title ?? 'Notification'}</span>
                  <span className="text-[10px] text-slate-400 font-medium">{when(n.createdAt)}</span>
                </div>
                {n.body ? <p className="text-[11px] text-slate-600 mt-1">{n.body}</p> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HomeLanding;
