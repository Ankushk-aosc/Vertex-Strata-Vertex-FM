import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Building,
  UsersRound,
  CircleDollarSign,
  CalendarDays,
  Wrench,
  BriefcaseBusiness,
  Truck,
  ClipboardCheck,
  ShieldCheck,
  ChartNoAxesCombined,
  Bell,
  Settings,
  ChevronDown,
  X,
  MapPin,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, className }) => {
  const [strataExpanded, setStrataExpanded] = React.useState(true);
  const [fmExpanded, setFmExpanded] = React.useState(true);

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-[196px] min-w-[196px] max-w-[196px] bg-[#0b1328] text-slate-300 flex flex-col justify-between transition-all duration-200 ease-out lg:static lg:translate-x-0 border-r border-[#152342] shadow-2xl lg:shadow-none select-none text-[12px]',
          isOpen ? 'translate-x-0' : '-translate-x-full',
          className
        )}
      >
        {/* Top Part: Brand, Scheme Selector, Navigation */}
        <div className="flex flex-col flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-slate-800">
          {/* Brand Header */}
          <div className="h-16 flex items-center justify-between px-3.5 pt-2 pb-1 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
                <img
                  src="/assets/vertex-logo.png"
                  alt="VERTEX"
                  className="w-7 h-7 object-contain drop-shadow"
                  onError={(e) => {
                    // Fallback geometric teal SVG
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="font-extrabold text-sm tracking-[0.14em] text-white">
                  VERTEX
                </span>
                <span className="text-[10px] text-teal-400 font-semibold tracking-wide">
                  Strata · FM
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="lg:hidden text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scheme Selector */}
          <div className="px-3 pt-1 pb-2">
            <div className="w-full bg-[#121d3a] hover:bg-[#162447] text-slate-200 border border-[#1e2f59] rounded-lg px-2.5 py-1.5 flex items-center justify-between cursor-pointer transition text-[11px] group">
              <div className="flex items-center gap-1.5 truncate">
                <MapPin className="w-3 h-3 text-teal-400 shrink-0" />
                <span className="font-medium truncate text-slate-200">All Schemes · NSW</span>
              </div>
              <ChevronDown className="w-3 h-3 text-slate-400 group-hover:text-slate-200 shrink-0 transition" />
            </div>
          </div>

          {/* Navigation Menu */}
          <div className="px-2.5 py-1 space-y-3.5">
            {/* SECTIONS: Dashboard */}
            <div>
              <NavLink
                to="/app/strata/dashboard"
                onClick={() => window.innerWidth < 1024 && onClose()}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all group',
                    isActive
                      ? 'bg-[#152a4e] text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-[#121e3a]'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-teal-400 rounded-r" />
                    )}
                    <LayoutDashboard
                      className={cn(
                        'w-4 h-4 shrink-0 transition-colors',
                        isActive ? 'text-teal-400' : 'text-slate-400 group-hover:text-slate-200'
                      )}
                    />
                    <span>Dashboard</span>
                  </>
                )}
              </NavLink>
            </div>

            {/* STRATA Section */}
            <div>
              <div
                onClick={() => setStrataExpanded(!strataExpanded)}
                className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between cursor-pointer hover:text-slate-200 transition"
              >
                <div className="flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-teal-400/80" />
                  <span>Vertex Strata</span>
                </div>
                <ChevronDown
                  className={cn(
                    'w-3 h-3 text-slate-400 transition-transform duration-200',
                    !strataExpanded && '-rotate-90'
                  )}
                />
              </div>

              {strataExpanded && (
                <nav className="mt-0.5 space-y-0.5 pl-1.5">
                  {[
                    { name: 'Schemes', to: '/app/strata/schemes', icon: Building2 },
                    { name: 'Buildings & Lots', to: '/app/strata/schemes', icon: Building },
                    { name: 'Owners', to: '/app/strata/roll', icon: UsersRound },
                    { name: 'Levies & Arrears', to: '/app/strata/levies', icon: CircleDollarSign },
                    { name: 'Meetings', to: '/app/strata/meetings', icon: CalendarDays },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.name}
                        to={item.to}
                        onClick={() => window.innerWidth < 1024 && onClose()}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                            isActive
                              ? 'bg-[#152a4e] text-white font-medium'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-[#121e3a]'
                          )
                        }
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0 opacity-80 group-hover:opacity-100 transition" />
                        <span className="truncate">{item.name}</span>
                      </NavLink>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* FM Section */}
            <div>
              <div
                onClick={() => setFmExpanded(!fmExpanded)}
                className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between cursor-pointer hover:text-slate-200 transition"
              >
                <div className="flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-teal-400/80" />
                  <span>Vertex FM</span>
                </div>
                <ChevronDown
                  className={cn(
                    'w-3 h-3 text-slate-400 transition-transform duration-200',
                    !fmExpanded && '-rotate-90'
                  )}
                />
              </div>

              {fmExpanded && (
                <nav className="mt-0.5 space-y-0.5 pl-1.5">
                  {[
                    { name: 'Work Orders', to: '/app/fm/work-orders', icon: Wrench },
                    { name: 'Jobs', to: '/app/field/jobs', icon: BriefcaseBusiness },
                    { name: 'Suppliers', to: '/app/common/suppliers', icon: Truck },
                    { name: 'Inspections', to: '/app/fm/ppm', icon: ClipboardCheck },
                    { name: 'Compliance', to: '/app/common/suppliers', icon: ShieldCheck },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.name}
                        to={item.to}
                        onClick={() => window.innerWidth < 1024 && onClose()}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                            isActive
                              ? 'bg-[#152a4e] text-white font-medium'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-[#121e3a]'
                          )
                        }
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0 opacity-80 group-hover:opacity-100 transition" />
                        <span className="truncate">{item.name}</span>
                      </NavLink>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* WORKSPACE Section */}
            <div>
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Workspace
              </div>
              <nav className="mt-0.5 space-y-0.5 pl-1.5">
                <NavLink
                  to="/app/strata/reports"
                  onClick={() => window.innerWidth < 1024 && onClose()}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                      isActive
                        ? 'bg-[#152a4e] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#121e3a]'
                    )
                  }
                >
                  <ChartNoAxesCombined className="w-3.5 h-3.5 shrink-0 opacity-80 group-hover:opacity-100 transition" />
                  <span className="truncate">Reports & Analytics</span>
                </NavLink>

                <button
                  type="button"
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11.5px] text-slate-400 hover:text-slate-200 hover:bg-[#121e3a] transition-all group text-left"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Bell className="w-3.5 h-3.5 shrink-0 opacity-80 group-hover:opacity-100 transition" />
                    <span className="truncate">Notifications</span>
                  </div>
                  <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                </button>

                <NavLink
                  to="/app/settings/users"
                  onClick={() => window.innerWidth < 1024 && onClose()}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                      isActive
                        ? 'bg-[#152a4e] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#121e3a]'
                    )
                  }
                >
                  <Settings className="w-3.5 h-3.5 shrink-0 opacity-80 group-hover:opacity-100 transition" />
                  <span className="truncate">Settings</span>
                </NavLink>
              </nav>
            </div>
          </div>
        </div>

        {/* User Footer: Ishika Bhatia */}
        <div className="p-3 bg-[#080f21] border-t border-[#152342] shrink-0">
          <div className="flex items-center justify-between gap-2 px-1 py-1 rounded-lg hover:bg-[#121e3a] transition cursor-pointer group">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-8 h-8 rounded-full overflow-hidden shrink-0 ring-1.5 ring-teal-400/50 bg-slate-700">
                <img
                  src="/assets/ishika-avatar.png"
                  alt="Ishika Bhatia"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
                <div className="w-full h-full bg-gradient-to-tr from-teal-600 to-sky-700 text-white text-xs font-bold flex items-center justify-center">
                  IB
                </div>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-white tracking-tight truncate group-hover:text-teal-300 transition">
                  Ishika Bhatia
                </span>
                <span className="text-[10px] text-slate-400 truncate">
                  Administrator
                </span>
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-200 shrink-0 transition" />
          </div>
        </div>
      </aside>
    </>
  );
};
