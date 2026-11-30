import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckSquare,
  Bell,
  ArrowRight,
  Receipt,
  FileText,
  Landmark,
  ShieldCheck,
  Sparkles,
  Users,
  Clock,
  ChevronRight,
} from 'lucide-react';
import { mockCurrentUser, mockNotifications } from '../../constants/mockData';

const TENANTS = [
  { id: 'tenant-001', name: 'Vertex Strata Management (NSW/VIC)', schemes: 42, role: 'Tenant Admin' },
  { id: 'tenant-002', name: 'Harbourside Body Corporate QLD', schemes: 18, role: 'Strata Manager' },
  { id: 'tenant-003', name: 'Pacific Commercial Strata Trust', schemes: 9, role: 'Trust Accountant' },
];

const QUICK_SHORTCUTS = [
  { label: 'Strata Dashboard', desc: 'Portfolio KPIs & trust cash', to: '/app/fm/dashboard', icon: Building2, color: 'bg-[#DDF5F4] text-[#008F87]' },
  { label: 'Levy Runs', desc: 'Issue Q4 levy notices', to: '/app/finance/levies', icon: Receipt, color: 'bg-sky-50 text-sky-700' },
  { label: 'Term Deposits', desc: 'NAB & Macquarie maturities', to: '/app/finance/term-deposits', icon: Landmark, color: 'bg-emerald-50 text-emerald-700' },
  { label: 'My Tasks', desc: '6 pending actions today', to: '/app/tasks', icon: CheckSquare, color: 'bg-amber-50 text-amber-700' },
  { label: 'Documents Library', desc: 'By-laws, AGM & insurance', to: '/app/documents', icon: FileText, color: 'bg-indigo-50 text-indigo-700' },
  { label: 'AI Draft Review', desc: '3 owner reply drafts ready', to: '/app/ai/drafts', icon: Sparkles, color: 'bg-purple-50 text-purple-700' },
];

const MY_TASKS = [
  { id: 'TSK-104', title: 'Approve Q4 Levy Run — SP-52891 Pacific Heights', due: 'Today, 4:00 PM', priority: 'Urgent', to: '/app/finance/levies' },
  { id: 'TSK-108', title: 'Review AI-extracted invoice INV-8841 ($3,850.00)', due: 'Today, 5:30 PM', priority: 'High', to: '/app/ai/extractions' },
  { id: 'TSK-112', title: 'Confirm NAB Term Deposit rollover ($250,000)', due: 'Tomorrow', priority: 'Normal', to: '/app/finance/term-deposits' },
  { id: 'TSK-115', title: 'Send AGM Notice of Meeting — CTS-41920', due: '28 Nov 2026', priority: 'Normal', to: '/app/operations/meetings' },
];

export const HomeLanding: React.FC = () => {
  const navigate = useNavigate();
  const [selectedTenant, setSelectedTenant] = useState(TENANTS[0].id);
  const activeTenant = TENANTS.find((t) => t.id === selectedTenant) || TENANTS[0];

  return (
    <div className="space-y-6 font-sans">
      {/* Welcome Banner & Tenant Switcher */}
      <div className="bg-gradient-to-r from-[#08294A] to-[#0D4775] rounded-2xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 text-[#68E0D6] text-[11px] font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            {activeTenant.role} Workspace
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Welcome back, {mockCurrentUser.name}
          </h1>
          <p className="text-xs text-slate-300">
            Active Organisation: <strong className="text-white">{activeTenant.name}</strong> ·{' '}
            {activeTenant.schemes} Active Schemes
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="bg-white/10 border border-white/15 rounded-xl px-3 py-2">
            <label className="block text-[10px] uppercase tracking-wider text-slate-300 font-bold mb-1">
              Switch Tenant / Portfolio
            </label>
            <select
              value={selectedTenant}
              onChange={(e) => setSelectedTenant(e.target.value)}
              className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer pr-4"
            >
              {TENANTS.map((t) => (
                <option key={t.id} value={t.id} className="text-[#102747]">
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => navigate('/app/fm/dashboard')}
            className="px-4 py-2.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
          >
            Open Portfolio Dashboard
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Role-based Quick Shortcuts */}
      <div>
        <h2 className="text-sm font-extrabold text-[#102747] mb-3">Quick Shortcuts</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {QUICK_SHORTCUTS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                onClick={() => navigate(item.to)}
                className="bg-white p-4 rounded-xl border border-slate-200 hover:border-[#00B5A4] hover:shadow-sm transition text-left flex items-center justify-between group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-[#102747] group-hover:text-[#008F87]">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#00B5A4]" />
              </button>
            );
          })}
        </div>
      </div>

      {/* My Work Tasks & Notifications Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Pending Tasks */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#00B5A4]" />
              <h3 className="text-sm font-extrabold text-[#102747]">My Priority Tasks</h3>
            </div>
            <button
              onClick={() => navigate('/app/tasks')}
              className="text-xs font-bold text-[#008F87] hover:underline cursor-pointer"
            >
              View Board →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {MY_TASKS.map((task) => (
              <div
                key={task.id}
                onClick={() => navigate(task.to)}
                className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 -mx-2 rounded-lg cursor-pointer transition"
              >
                <div>
                  <div className="text-xs font-bold text-[#102747]">{task.title}</div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1">
                    <Clock className="w-3 h-3" />
                    <span>{task.due}</span>
                    <span className="font-mono text-slate-300">·</span>
                    <span className="font-mono">{task.id}</span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    task.priority === 'Urgent'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : task.priority === 'High'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {task.priority}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Notifications */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#00B5A4]" />
              <h3 className="text-sm font-extrabold text-[#102747]">Recent Alerts &amp; Activity</h3>
            </div>
            <button
              onClick={() => navigate('/app/users')}
              className="text-xs font-bold text-[#008F87] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Team Access
            </button>
          </div>
          <div className="space-y-3">
            {mockNotifications.map((notif) => (
              <div
                key={notif.id}
                onClick={() => notif.link && navigate(notif.link)}
                className="p-3 rounded-xl border border-slate-100 bg-[#F8FAFC] hover:border-[#00B5A4]/50 transition cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#102747]">{notif.title}</span>
                  <span className="text-[10px] text-slate-400 font-medium">{notif.time}</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">{notif.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HomeLanding;
