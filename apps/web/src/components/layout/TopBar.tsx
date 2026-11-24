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
    <header className="h-14 bg-white border-b border-[#E2E8F0] flex items-center justify-between px-4 sm:px-6 sticky top-0 z-30 transition-colors shadow-soft-sm">
      {/* Left: Mobile hamburger & Search input */}
      <div className="flex items-center gap-3 flex-1 max-w-2xl">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-1.5 rounded-lg text-[#334B68] hover:bg-[#EAF3F8] transition shrink-0"
          title="Toggle Navigation Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Command Search Bar matching screenshot */}
        <div className="w-full max-w-md">
          <div
            onClick={onOpenSearch}
            className="w-full flex items-center gap-2.5 px-3.5 py-1.5 bg-[#F4F8FC] hover:bg-[#EAF3F8]/50 border border-[#E2E8F0] rounded-full text-xs text-[#334B68] hover:border-[#00B5A4]/40 transition shadow-inner cursor-pointer group"
          >
            <Search className="w-3.5 h-3.5 text-[#71849A] group-hover:text-[#0D4775] transition shrink-0" />
            <span className="truncate text-[#71849A] group-hover:text-[#334B68] select-none text-[12px]">
              Search buildings, owners, or work orders...
            </span>
          </div>
        </div>
      </div>

      {/* Right: Notification Bell & User Avatar Pill */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Notification Bell with error dot */}
        <button
          onClick={onOpenNotifications}
          className="relative p-2 text-[#334B68] hover:text-[#102747] rounded-full hover:bg-[#EAF3F8] transition"
          title="Notifications"
        >
          <Bell className="w-4 h-4 text-[#334B68]" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E665B1] ring-2 ring-white" />
        </button>

        {/* User Circular Avatar "IB" + Chevron Down */}
        <div className="flex items-center gap-1.5 pl-1.5 cursor-pointer group select-none">
          <div className="w-8 h-8 rounded-full bg-[#08294A] hover:bg-[#0D4775] text-white font-bold text-xs flex items-center justify-center ring-2 ring-[#B8E9F2]/50 shadow-sm transition">
            IB
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-[#71849A] group-hover:text-[#102747] transition" />
        </div>
      </div>
    </header>
  );
};
