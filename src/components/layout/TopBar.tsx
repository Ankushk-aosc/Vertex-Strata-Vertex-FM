import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Bell,
  ChevronDown,
  User,
  Shield,
  Settings,
  LogOut,
} from 'lucide-react';
import { Breadcrumbs } from './Breadcrumbs';
import { cn } from '../../lib/utils';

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
  const navigate = useNavigate();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Close account menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [userMenuOpen]);

  return (
    <header className="h-12 bg-white/95 backdrop-blur-md border border-[#E5EEF5] rounded-md px-3 sm:px-4 mb-2.5 flex items-center justify-between shadow-[0_1px_2px_rgba(8,41,74,0.02)] sticky top-0 z-30 transition-all">
      {/* Left: Mobile hamburger & Breadcrumb Navigation (remains unchanged) */}
      <div className="flex items-center gap-3 min-w-0 mr-3">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-1 rounded-md text-[#334B68] hover:bg-[#F4F8FC] transition shrink-0 cursor-pointer"
          title="Toggle Navigation Menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="min-w-0">
          <Breadcrumbs />
        </div>
      </div>

      {/* Right: Search Bar, Notification Icon & Clickable Account Icon */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
        {/* Search Bar - opens Global Search without Ctrl K badge */}
        <div
          onClick={onOpenSearch}
          className="flex items-center gap-2 px-2.5 py-1 bg-[#F4F8FC] hover:bg-[#EDF6FC] border border-[#D5E5F2] hover:border-[#008F87]/60 rounded-md text-xs text-[#334B68] transition cursor-pointer group shadow-2xs w-44 sm:w-60 md:w-68 h-8"
          title="Search properties, assets, work orders..."
        >
          <Search className="w-3.5 h-3.5 text-[#71849A] group-hover:text-[#008F87] transition shrink-0" />
          <span className="truncate text-[#71849A] group-hover:text-[#102747] text-[11.5px] font-medium">
            Search properties, assets, work orders...
          </span>
        </div>

        {/* Notification Bell Icon */}
        <button
          onClick={onOpenNotifications}
          className="relative p-1.5 text-[#334B68] hover:text-[#008F87] rounded-md hover:bg-[#F4F8FC] transition cursor-pointer"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#008F87] ring-2 ring-white" />
        </button>

        {/* Vertical subtle divider */}
        <div className="h-5 w-px bg-[#E5EEF5]" />

        {/* Clickable Account Profile Button */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className={cn(
              'flex items-center gap-2 p-1 pl-1.5 pr-2 rounded-lg transition cursor-pointer border select-none group',
              userMenuOpen
                ? 'bg-[#F0F7FC] border-[#008F87]/60 shadow-2xs'
                : 'border-transparent hover:bg-[#F4F8FC] hover:border-[#D5E5F2]'
            )}
            title="Click to manage account settings and profile"
          >
            <div className="relative w-7 h-7 rounded-full overflow-hidden shrink-0 ring-1.5 ring-[#008F87] bg-[#08294A]">
              <img
                src="/assets/ishika-avatar.png"
                alt="Ishika Bhatia"
                className="w-full h-full object-cover object-top"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
              <div className="w-full h-full bg-[#008F87] text-white text-[10px] font-bold flex items-center justify-center">
                IB
              </div>
            </div>
            <div className="hidden sm:flex flex-col text-left leading-tight">
              <span className="text-[12px] font-bold text-[#102747] truncate group-hover:text-[#008F87] transition max-w-[100px] md:max-w-[120px]">
                Ishika Bhatia
              </span>
              <span className="text-[10px] text-[#71849A] font-medium truncate max-w-[100px] md:max-w-[120px]">
                FM Administrator
              </span>
            </div>
            <ChevronDown
              className={cn(
                'w-3.5 h-3.5 text-[#71849A] group-hover:text-[#102747] shrink-0 transition-transform duration-200',
                userMenuOpen && 'rotate-180 text-[#008F87]'
              )}
            />
          </button>

          {/* Account Interactive Dropdown Menu */}
          {userMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-56 bg-white border border-[#E5EEF5] rounded-xl shadow-[0_12px_28px_rgba(8,41,74,0.12)] p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
              {/* Profile Header */}
              <div className="flex items-center gap-2.5 p-2 pb-2.5 mb-1 border-b border-[#F0F5FA]">
                <div className="relative w-8 h-8 rounded-full overflow-hidden shrink-0 ring-2 ring-[#008F87] bg-[#08294A]">
                  <img
                    src="/assets/ishika-avatar.png"
                    alt="Ishika Bhatia"
                    className="w-full h-full object-cover object-top"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                  <div className="w-full h-full bg-[#008F87] text-white text-xs font-bold flex items-center justify-center">
                    IB
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#102747] truncate">Ishika Bhatia</div>
                  <div className="text-[10px] text-[#008F87] font-semibold truncate">FM Administrator</div>
                  <div className="text-[9.5px] text-[#71849A] truncate">i.bhatia@vertexfm.com.au</div>
                </div>
              </div>

              {/* Action Links */}
              <div className="space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate('/app/settings/users');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#334B68] hover:text-[#102747] hover:bg-[#F4F8FC] transition text-left cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#008F87]" />
                  <span>My Profile & ID</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate('/app/settings/users');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#334B68] hover:text-[#102747] hover:bg-[#F4F8FC] transition text-left cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-[#008F87]" />
                  <span>Role & Permissions</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate('/app/settings/users');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#334B68] hover:text-[#102747] hover:bg-[#F4F8FC] transition text-left cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#008F87]" />
                  <span>Account Settings</span>
                </button>

                <div className="pt-1 mt-1 border-t border-[#F0F5FA]" />

                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate('/app/settings/users');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 transition text-left cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
