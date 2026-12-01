import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart2,
  Settings,
  X,
  Sparkles,
  FileText,
  ListTodo,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { PRIMARY_MODULES, getActivePrimaryModule } from '../../config/navigation';
import { useAIAssistant } from '../../contexts/AIAssistantContext';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, className }) => {
  const location = useLocation();
  const activeModule = getActivePrimaryModule(location.pathname);
  const { isOpen: aiOpen, setIsOpen: setAiOpen } = useAIAssistant();

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-[#08294A]/70 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-[248px] min-w-[248px] max-w-[248px] bg-[#08294A] text-white flex flex-col justify-between transition-all duration-200 ease-out lg:static lg:translate-x-0 border-r border-[#0D4775]/40 shadow-xl lg:shadow-none select-none text-[12px] overflow-hidden',
          isOpen ? 'translate-x-0' : '-translate-x-full',
          className
        )}
      >
        {/* Brand Header - Pinned at top, outside scrollable area */}
        <div className="h-16 flex items-center justify-between px-4 pt-3 pb-2 shrink-0 border-b border-[#0D4775]/30">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
              <img
                src="/assets/vertex-logo.png"
                alt="VERTEX"
                className="w-7 h-7 object-contain drop-shadow"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-extrabold text-[15px] tracking-[0.12em] text-white">
                VERTEX
              </span>
              <span className="text-[10px] text-[#27C6B8] font-medium tracking-wide">
                Facilities Management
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

        {/* Scrollable Navigation Area with curved inset scrollbar */}
        <div className="flex flex-col flex-1 overflow-y-auto overflow-x-hidden sidebar-scrollbar px-3 pt-2 space-y-1">
          {/* Modules: Single-click direct access */}
          <div className="px-2 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40">
            Modules
          </div>

          {PRIMARY_MODULES.map((item) => {
            const Icon = item.icon;
            const isModuleActive = activeModule?.id === item.id;

            return (
              <NavLink
                key={item.id}
                to={item.defaultTo}
                title={item.name}
                onClick={() => window.innerWidth < 1024 && onClose()}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all group',
                  isModuleActive
                    ? 'border border-[#00B5A4] bg-gradient-to-r from-[#00B5A4]/30 via-[#00B5A4]/10 to-transparent text-white shadow-2xs font-bold'
                    : 'text-white/80 hover:text-white hover:bg-[#0D4775]/50 border border-transparent'
                )}
              >
                <Icon
                  className={cn(
                    'w-4 h-4 shrink-0 transition-colors',
                    isModuleActive
                      ? 'text-[#00E5D0] drop-shadow-[0_0_6px_rgba(0,229,208,0.6)]'
                      : 'text-white/75 group-hover:text-white'
                  )}
                />
                <span className="truncate">{item.sidebarLabel || item.name}</span>
                {item.isDemo && (
                  <span className="ml-auto text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 shrink-0">
                    DEMO
                  </span>
                )}
              </NavLink>
            );
          })}

          {/* Workspace & Governance Section */}
          <div className="pt-2 mt-2 border-t border-[#0D4775]/50 space-y-1">
            <div className="px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-white/40">
              Workspace & Reports
            </div>

            <NavLink
              to="/app/fm/analytics"
              onClick={() => window.innerWidth < 1024 && onClose()}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all group',
                  isActive
                    ? 'border border-[#00B5A4] bg-gradient-to-r from-[#00B5A4]/35 via-[#00B5A4]/15 to-transparent text-white font-bold'
                    : 'text-white/80 hover:text-white hover:bg-[#0D4775]/40 border border-transparent'
                )
              }
            >
              <BarChart2 className="w-4 h-4 shrink-0 text-white/80 group-hover:text-white transition" />
              <span className="truncate">FM Analytics & BI</span>
            </NavLink>

            <NavLink
              to="/app/documents"
              onClick={() => window.innerWidth < 1024 && onClose()}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all group',
                  isActive
                    ? 'border border-[#00B5A4] bg-gradient-to-r from-[#00B5A4]/35 via-[#00B5A4]/15 to-transparent text-white font-bold'
                    : 'text-white/80 hover:text-white hover:bg-[#0D4775]/40 border border-transparent'
                )
              }
            >
              <FileText className="w-4 h-4 shrink-0 text-white/80 group-hover:text-white transition" />
              <span className="truncate">Documents</span>
              <span className="ml-auto text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 shrink-0">
                DEMO
              </span>
            </NavLink>

            <NavLink
              to="/app/tasks"
              onClick={() => window.innerWidth < 1024 && onClose()}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all group',
                  isActive
                    ? 'border border-[#00B5A4] bg-gradient-to-r from-[#00B5A4]/35 via-[#00B5A4]/15 to-transparent text-white font-bold'
                    : 'text-white/80 hover:text-white hover:bg-[#0D4775]/40 border border-transparent'
                )
              }
            >
              <ListTodo className="w-4 h-4 shrink-0 text-white/80 group-hover:text-white transition" />
              <span className="truncate">My Tasks</span>
              <span className="ml-auto text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 shrink-0">
                DEMO
              </span>
            </NavLink>

            <button
              type="button"
              onClick={() => {
                setAiOpen(!aiOpen);
                if (window.innerWidth < 1024) onClose();
              }}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all group cursor-pointer',
                aiOpen
                  ? 'border border-purple-400 bg-gradient-to-r from-purple-500/35 via-purple-500/15 to-transparent text-white font-bold'
                  : 'text-white/85 hover:text-white hover:bg-purple-500/20 border border-transparent'
              )}
            >
              <Sparkles className="w-4 h-4 shrink-0 text-purple-300 group-hover:text-purple-200 transition" />
              <span className="truncate">AI Assistant</span>
              <span className="ml-auto inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200 border border-purple-400/40 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-300 animate-pulse" />
                ASK
              </span>
            </button>

            <NavLink
              to="/app/settings/users"
              onClick={() => window.innerWidth < 1024 && onClose()}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all group',
                  isActive
                    ? 'border border-[#00B5A4] bg-gradient-to-r from-[#00B5A4]/35 via-[#00B5A4]/15 to-transparent text-white font-bold'
                    : 'text-white/80 hover:text-white hover:bg-[#0D4775]/40 border border-transparent'
                )
              }
            >
              <Settings className="w-4 h-4 shrink-0 text-white/80 group-hover:text-white transition" />
              <span className="truncate">Settings</span>
              <span className="ml-auto text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 shrink-0">
                DEMO
              </span>
            </NavLink>
          </div>
        </div>
      </aside>
    </>
  );
};
