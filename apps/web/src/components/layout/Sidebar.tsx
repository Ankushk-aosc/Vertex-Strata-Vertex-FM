import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Layers,
  Building2,
  Users,
  Wallet,
  CalendarDays,
  Wrench,
  ClipboardList,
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
          className="fixed inset-0 z-40 bg-[#08294A]/60 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-[196px] min-w-[196px] max-w-[196px] bg-[#08294A] text-white flex flex-col justify-between transition-all duration-200 ease-out lg:static lg:translate-x-0 border-r border-[#0D4775]/50 shadow-xl lg:shadow-none select-none text-[12px]',
          isOpen ? 'translate-x-0' : '-translate-x-full',
          className
        )}
      >
        {/* Top Part: Brand, Scheme Selector, Navigation */}
        <div className="flex flex-col flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-[#0D4775]">
          {/* Brand Header */}
          <div className="h-14 flex items-center justify-between px-3.5 pt-2 pb-1 shrink-0 border-b border-[#0D4775]/40">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[#0D4775]/60 p-1">
                <img
                  src="/assets/vertex-logo.png"
                  alt="VERTEX"
                  className="w-5 h-5 object-contain drop-shadow"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="font-extrabold text-[13px] tracking-[0.14em] text-white">
                  VERTEX
                </span>
                <span className="text-[10px] text-[#00B5A4] font-medium tracking-wide">
                  Strata · FM
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="lg:hidden text-white/70 hover:text-white p-1 rounded hover:bg-[#0D4775]/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scheme Selector */}
          <div className="px-3 pt-2.5 pb-2">
            <div className="w-full bg-[#0D4775]/40 hover:bg-[#0D4775]/70 text-white/90 border border-[#0D4775]/60 rounded-md px-2.5 py-1.5 flex items-center justify-between cursor-pointer transition text-[11px] group">
              <div className="flex items-center gap-1.5 truncate">
                <MapPin className="w-3 h-3 text-[#00B5A4] shrink-0" />
                <span className="font-medium truncate text-white/90">All Schemes · NSW</span>
              </div>
              <ChevronDown className="w-3 h-3 text-white/60 group-hover:text-white shrink-0 transition" />
            </div>
          </div>

          {/* Navigation Menu */}
          <div className="px-2 py-1 space-y-3">
            {/* SECTIONS: Dashboard */}
            <div>
              <NavLink
                to="/app/strata/dashboard"
                onClick={() => window.innerWidth < 1024 && onClose()}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all group',
                    isActive
                      ? 'bg-[#0D4775] text-white font-semibold shadow-sm'
                      : 'text-white/80 hover:text-white hover:bg-[#0D4775]/50'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 bg-[#00B5A4] rounded-r" />
                    )}
                    <LayoutDashboard
                      className={cn(
                        'w-4 h-4 shrink-0 transition-colors',
                        isActive ? 'text-[#00B5A4]' : 'text-white/70 group-hover:text-white'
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
                className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60 flex items-center justify-between cursor-pointer hover:text-white/90 transition"
              >
                <div className="flex items-center gap-1.5">
                  <span>Strata</span>
                </div>
                <ChevronDown
                  className={cn(
                    'w-3 h-3 text-white/50 transition-transform duration-200',
                    !strataExpanded && '-rotate-90'
                  )}
                />
              </div>

              {strataExpanded && (
                <nav className="mt-0.5 space-y-0.5 pl-1">
                  {[
                    { name: 'Schemes', to: '/app/strata/schemes', icon: Layers },
                    { name: 'Buildings & Lots', to: '/app/strata/schemes', icon: Building2 },
                    { name: 'Owners', to: '/app/strata/roll', icon: Users },
                    { name: 'Levies & Arrears', to: '/app/strata/levies', icon: Wallet },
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
                            'relative flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                            isActive
                              ? 'bg-[#0D4775] text-white font-semibold'
                              : 'text-white/75 hover:text-white hover:bg-[#0D4775]/40'
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-3.5 bg-[#00B5A4] rounded-r" />
                            )}
                            <Icon className={cn('w-3.5 h-3.5 shrink-0 transition', isActive ? 'text-[#00B5A4]' : 'text-white/70 group-hover:text-white')} />
                            <span className="truncate">{item.name}</span>
                          </>
                        )}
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
                className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60 flex items-center justify-between cursor-pointer hover:text-white/90 transition"
              >
                <div className="flex items-center gap-1.5">
                  <span>FM</span>
                </div>
                <ChevronDown
                  className={cn(
                    'w-3 h-3 text-white/50 transition-transform duration-200',
                    !fmExpanded && '-rotate-90'
                  )}
                />
              </div>

              {fmExpanded && (
                <nav className="mt-0.5 space-y-0.5 pl-1">
                  {[
                    { name: 'Work Orders', to: '/app/fm/work-orders', icon: Wrench },
                    { name: 'Jobs', to: '/app/field/jobs', icon: ClipboardList },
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
                            'relative flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                            isActive
                              ? 'bg-[#0D4775] text-white font-semibold'
                              : 'text-white/75 hover:text-white hover:bg-[#0D4775]/40'
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-3.5 bg-[#00B5A4] rounded-r" />
                            )}
                            <Icon className={cn('w-3.5 h-3.5 shrink-0 transition', isActive ? 'text-[#00B5A4]' : 'text-white/70 group-hover:text-white')} />
                            <span className="truncate">{item.name}</span>
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* WORKSPACE Section */}
            <div>
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
                Workspace
              </div>
              <nav className="mt-0.5 space-y-0.5 pl-1">
                <NavLink
                  to="/app/strata/reports"
                  onClick={() => window.innerWidth < 1024 && onClose()}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                      isActive
                        ? 'bg-[#0D4775] text-white font-semibold'
                        : 'text-white/75 hover:text-white hover:bg-[#0D4775]/40'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-3.5 bg-[#00B5A4] rounded-r" />
                      )}
                      <ChartNoAxesCombined className={cn('w-3.5 h-3.5 shrink-0 transition', isActive ? 'text-[#00B5A4]' : 'text-white/70 group-hover:text-white')} />
                      <span className="truncate">Reports & Analytics</span>
                    </>
                  )}
                </NavLink>

                <button
                  type="button"
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11.5px] text-white/75 hover:text-white hover:bg-[#0D4775]/40 transition-all group text-left"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Bell className="w-3.5 h-3.5 shrink-0 text-white/70 group-hover:text-white transition" />
                    <span className="truncate">Notifications</span>
                  </div>
                  <span className="w-4 h-4 rounded-full bg-[#E665B1] text-white text-[10px] font-bold flex items-center justify-center shrink-0 shadow-sm">
                    3
                  </span>
                </button>

                <NavLink
                  to="/app/settings/users"
                  onClick={() => window.innerWidth < 1024 && onClose()}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[11.5px] transition-all group',
                      isActive
                        ? 'bg-[#0D4775] text-white font-semibold'
                        : 'text-white/75 hover:text-white hover:bg-[#0D4775]/40'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-3.5 bg-[#00B5A4] rounded-r" />
                      )}
                      <Settings className={cn('w-3.5 h-3.5 shrink-0 transition', isActive ? 'text-[#00B5A4]' : 'text-white/70 group-hover:text-white')} />
                      <span className="truncate">Settings</span>
                    </>
                  )}
                </NavLink>
              </nav>
            </div>
          </div>
        </div>

        {/* User Footer: Ishika Bhatia */}
        <div className="p-2.5 bg-[#061e38] border-t border-[#0D4775]/50 shrink-0">
          <div className="flex items-center justify-between gap-2 px-1 py-1 rounded-md hover:bg-[#0D4775]/50 transition cursor-pointer group">
            <div className="flex items-center gap-2 min-w-0">
              <div className="relative w-7 h-7 rounded-full overflow-hidden shrink-0 ring-1 ring-[#00B5A4]/60 bg-[#0D4775]">
                <img
                  src="/assets/ishika-avatar.png"
                  alt="Ishika Bhatia"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
                <div className="w-full h-full bg-[#00B5A4] text-[#08294A] text-[11px] font-bold flex items-center justify-center">
                  IB
                </div>
              </div>
              <div className="flex flex-col min-w-0 leading-tight">
                <span className="text-[11.5px] font-medium text-white truncate group-hover:text-[#27C6B8] transition">
                  Ishika Bhatia
                </span>
                <span className="text-[9.5px] text-white/60 truncate">
                  Administrator
                </span>
              </div>
            </div>
            <ChevronDown className="w-3 h-3 text-white/60 group-hover:text-white shrink-0 transition" />
          </div>
        </div>
      </aside>
    </>
  );
};
