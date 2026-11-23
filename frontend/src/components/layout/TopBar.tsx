import React from 'react';
import { Menu, Search, Bell, ChevronDown } from 'lucide-react';

interface TopBarProps {
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onToggleSidebar,
  onOpenSearch,
  onOpenNotifications,
}) => {
  return (
    <header className="h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between px-4 sm:px-6 sticky top-0 z-30 transition-colors">
      {/* Left: Mobile hamburger & Search input */}
      <div className="flex items-center gap-3 flex-1 max-w-2xl">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition shrink-0"
          title="Toggle Navigation Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Command Search Bar matching screenshot */}
        <div className="w-full max-w-lg">
          <div
            onClick={onOpenSearch}
            className="w-full flex items-center gap-2.5 px-3.5 py-1.5 bg-slate-50 hover:bg-white border border-slate-200/90 rounded-full text-xs text-slate-500 hover:border-slate-300 transition shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] cursor-pointer group"
          >
            <Search className="w-4 h-4 text-slate-400 group-hover:text-slate-600 transition shrink-0" />
            <span className="truncate text-slate-400 group-hover:text-slate-600 select-none">
              Search buildings, owners, or work orders...
            </span>
          </div>
        </div>
      </div>

      {/* Right: Notification Bell & User Avatar Pill */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Notification Bell with red dot */}
        <button
          onClick={onOpenNotifications}
          className="relative p-2 text-slate-500 hover:text-slate-800 rounded-full hover:bg-slate-100 transition"
          title="Notifications"
        >
          <Bell className="w-4 h-4 text-slate-600" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
        </button>

        {/* User Circular Avatar "IB" + Chevron Down */}
        <div className="flex items-center gap-1.5 pl-1.5 cursor-pointer group select-none">
          <div className="w-8 h-8 rounded-full bg-[#0b1b36] hover:bg-[#122b54] text-white font-bold text-xs flex items-center justify-center ring-2 ring-slate-100 shadow-sm transition">
            IB
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition" />
        </div>
      </div>
    </header>
  );
};
