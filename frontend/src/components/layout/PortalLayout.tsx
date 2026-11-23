import React from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { Home, Receipt, Wrench, FileText, MessageSquare, Calendar, MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTenant } from '../../context/TenantContext';

export const PortalLayout: React.FC = () => {
  const { tenant } = useTenant();

  const tabs = [
    { name: 'Home', to: '/portal', icon: Home, end: true },
    { name: 'Ledger/Pay', to: '/portal/ledger', icon: Receipt },
    { name: 'Requests', to: '/portal/requests', icon: Wrench },
    { name: 'Documents', to: '/portal/documents', icon: FileText },
    { name: 'Community', to: '/portal/community', icon: MessageSquare },
    { name: 'Voting', to: '/portal/voting', icon: Calendar },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 max-w-lg mx-auto shadow-2xl border-x border-slate-200 dark:border-slate-800">
      {/* Top Header */}
      <header className="h-14 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2">
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center font-bold text-white text-xs"
            style={{ backgroundColor: tenant.brandColor }}
          >
            S
          </div>
          <div>
            <div className="text-xs font-bold leading-tight">The Pacific Heights</div>
            <div className="text-[10px] text-slate-400">Unit 102 (Elena Rostova)</div>
          </div>
        </div>
      </header>

      {/* Main Page Area */}
      <main className="flex-1 pb-20 p-4">
        <Outlet />
      </main>

      {/* Bottom PWA Tab Bar */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex items-center justify-around py-2 px-1 z-30">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 text-[10px] font-medium transition-colors px-2 py-1',
                  isActive
                    ? 'text-sky-600 dark:text-sky-400 font-bold'
                    : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                )
              }
            >
              <Icon className="w-4 h-4" />
              <span>{t.name}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
