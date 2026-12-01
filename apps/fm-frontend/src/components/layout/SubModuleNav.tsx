import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { getActivePrimaryModule } from '../../config/navigation';
import { cn } from '../../lib/utils';

export const SubModuleNav: React.FC = () => {
  const location = useLocation();
  const activeModule = getActivePrimaryModule(location.pathname);

  // If module has no sub-modules (e.g., Dashboard or Maintenance Planning), do not show horizontal tabs
  if (!activeModule || !activeModule.subModules || activeModule.subModules.length <= 1) {
    return null;
  }

  const activeSub = activeModule.subModules.find(
    (sub) =>
      location.pathname === sub.to ||
      (sub.to !== '/app' && location.pathname.startsWith(`${sub.to}/`))
  );
  const isCurrentSubDemo = activeSub ? !!activeSub.isDemo : !!activeModule.isDemo;

  return (
    <div className="mb-3.5 bg-white rounded-xl border border-[#E5EEF5] p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)] select-none transition-all">
      {/* Top Row: Module Name & Description */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-[#F0F5FA]">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-3.5 bg-[#00B5A4] rounded-full inline-block shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.4)]" />
            <h1 className="text-base sm:text-lg font-black text-[#102747] tracking-tight font-sans flex items-center gap-2">
              {activeModule.name}
              {activeModule.isDemo && (
                <span className="px-2 py-0.5 text-[10px] font-black uppercase rounded-md bg-amber-100 text-amber-800 border border-amber-300">
                  DEMO
                </span>
              )}
            </h1>
          </div>
          <p className="text-xs text-[#71849A] font-medium mt-0.5 pl-3.5 font-sans leading-normal">
            {activeModule.description}
          </p>
        </div>

        {isCurrentSubDemo && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold shrink-0 self-start sm:self-center">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span>DEMO MODE (Mock Data)</span>
          </div>
        )}
      </div>

      {/* Bottom Row: Horizontal Sub-Module Tabs */}
      <div className="flex items-center gap-2 pt-2.5 overflow-x-auto scrollbar-none">
        {activeModule.subModules.map((sub) => {
          const Icon = sub.icon;
          const isSubActive =
            location.pathname === sub.to ||
            (sub.to !== '/app' && location.pathname.startsWith(`${sub.to}/`));

          return (
            <NavLink
              key={sub.to}
              to={sub.to}
              className={cn(
                'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer',
                isSubActive
                  ? 'bg-[#00B5A4] text-white shadow-[0_2px_8px_rgba(0,181,164,0.3)] border border-[#00B5A4]'
                  : 'bg-[#F4F8FC] text-[#334B68] hover:bg-[#EAF3F8] hover:text-[#102747] border border-[#E5EEF5] hover:border-[#CBD5E1]'
              )}
            >
              {Icon && (
                <Icon
                  className={cn(
                    'w-3.5 h-3.5 shrink-0 transition-colors',
                    isSubActive ? 'text-white' : 'text-[#00B5A4]'
                  )}
                />
              )}
              <span className="truncate">{sub.name}</span>
              {sub.isDemo && (
                <span
                  className={cn(
                    'px-1.5 py-0.2 text-[9px] font-black rounded uppercase shrink-0 tracking-wide',
                    isSubActive
                      ? 'bg-amber-300 text-amber-950 font-black'
                      : 'bg-amber-100 text-amber-800 border border-amber-300'
                  )}
                >
                  DEMO
                </span>
              )}
            </NavLink>
          );
        })}
      </div>
    </div>
  );
};
