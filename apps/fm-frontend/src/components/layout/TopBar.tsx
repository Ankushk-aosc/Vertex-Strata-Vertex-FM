import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { signOut } from '../../lib/oidc';
import { useSignedInUser } from '../../lib/useSignedInUser';
import {
  Menu,
  Search,
  Bell,
  ChevronDown,
  User,
  Shield,
  Settings,
  LogOut,
  HelpCircle,
  Building2,
  X,
  Keyboard,
  Sparkles,
} from 'lucide-react';
import { Breadcrumbs } from './Breadcrumbs';
import { useTenant } from '../../contexts/TenantContext';
import { useAIAssistant } from '../../contexts/AIAssistantContext';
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
  const me = useSignedInUser();
  const { tenant, tenants, switchTenant } = useTenant();
  const { isOpen: aiOpen, setIsOpen: setAiOpen } = useAIAssistant();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [tenantMenuOpen, setTenantMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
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
          aria-label="Toggle Navigation Menu"
          className="lg:hidden p-1 rounded-md text-[#334B68] hover:bg-[#F4F8FC] transition shrink-0 cursor-pointer"
          title="Toggle Navigation Menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="min-w-0">
          <Breadcrumbs />
        </div>
      </div>

      {/* Right: Tenant Switcher, Search Bar, Help, Notification Icon & Clickable Account Icon */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 ml-auto">
        {/* Tenant Switcher (SCR-002) */}
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => setTenantMenuOpen(!tenantMenuOpen)}
            aria-label="Switch Tenant"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F4F8FC] hover:bg-[#EDF6FC] border border-[#D5E5F2] text-[11px] font-bold text-[#102747] cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-[#008F87]" />
            <span className="max-w-[110px] truncate">{tenant.name}</span>
            <ChevronDown className="w-3 h-3 text-[#71849A]" />
          </button>
          {tenantMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-52 bg-white border border-[#E5EEF5] rounded-xl shadow-xl p-1.5 z-40 text-xs">
              <div className="px-2 py-1 text-[10px] font-bold uppercase text-[#71849A]">Active Tenant</div>
              {tenants.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    switchTenant(t.id);
                    setTenantMenuOpen(false);
                  }}
                  className={cn(
                    'w-full text-left px-2.5 py-1.5 rounded-lg font-semibold flex items-center justify-between cursor-pointer',
                    tenant.id === t.id ? 'bg-[#E6F8F6] text-[#008F87]' : 'text-[#334B68] hover:bg-[#F4F8FC]'
                  )}
                >
                  <span>{t.name}</span>
                  {tenant.id === t.id && <span className="w-2 h-2 rounded-full bg-[#00B5A4]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Search Bar */}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Global Search (Ctrl+K)"
          className="flex items-center gap-2 px-2.5 py-1 bg-[#F4F8FC] hover:bg-[#EDF6FC] border border-[#D5E5F2] hover:border-[#008F87]/60 rounded-md text-xs text-[#334B68] transition cursor-pointer group shadow-2xs w-40 sm:w-52 md:w-60 h-8"
          title="Search properties, assets, work orders (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 text-[#71849A] group-hover:text-[#008F87] transition shrink-0" />
          <span className="truncate text-[#71849A] group-hover:text-[#102747] text-[11.5px] font-medium">
            Search properties, assets...
          </span>
        </button>

        {/* AI Assistant Logo Button */}
        <button
          type="button"
          onClick={() => setAiOpen(!aiOpen)}
          aria-label="Open AI Assistant (Ctrl+J)"
          className={cn(
            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer border',
            aiOpen
              ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
              : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
          )}
          title="Open Vertex FM AI Assistant (Ctrl+J)"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">AI</span>
        </button>

        {/* Contextual Help & Shortcuts (?) */}
        <button
          type="button"
          onClick={() => setHelpOpen(!helpOpen)}
          aria-label="Contextual Help and Keyboard Shortcuts"
          className="relative p-1.5 text-[#334B68] hover:text-[#008F87] rounded-md hover:bg-[#F4F8FC] transition cursor-pointer"
          title="Help & Keyboard Shortcuts"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* Notification Bell Icon */}
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Notifications"
          className="relative p-1.5 text-[#334B68] hover:text-[#008F87] rounded-md hover:bg-[#F4F8FC] transition cursor-pointer"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#008F87] ring-2 ring-white" />
        </button>

        {helpOpen &&
          createPortal(
            <div
              onClick={() => setHelpOpen(false)}
              className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-xl border border-[#E5EEF5] shadow-2xl w-full max-w-md p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-[#F0F5FA]">
                  <h3 className="text-sm font-bold text-[#102747] flex items-center gap-2">
                    <Keyboard className="w-4 h-4 text-[#008F87]" />
                    <span>Vertex FM Help & Quick Shortcuts</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setHelpOpen(false)}
                    aria-label="Close help"
                    className="p-1 rounded-md text-[#71849A] hover:text-[#102747] hover:bg-[#F4F8FC] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[11px] text-[#71849A]">
                  Click any item below to jump straight there, or use the keyboard shortcut anywhere in the app.
                </p>
                <div className="space-y-1.5">
                  {[
                    {
                      keys: 'Ctrl + K',
                      desc: 'Open Global Search',
                      action: () => {
                        setHelpOpen(false);
                        onOpenSearch();
                      },
                    },
                    {
                      keys: 'Ctrl + J',
                      desc: 'Toggle AI Assistant Drawer',
                      action: () => {
                        setHelpOpen(false);
                        setAiOpen(!aiOpen);
                      },
                    },
                    {
                      keys: 'g then d',
                      desc: 'Go to FM Dashboard',
                      action: () => {
                        setHelpOpen(false);
                        navigate('/app/fm/dashboard');
                      },
                    },
                    {
                      keys: 'g then o',
                      desc: 'Go to Ops Centre',
                      action: () => {
                        setHelpOpen(false);
                        navigate('/app/fm/ops-centre');
                      },
                    },
                    {
                      keys: 'g then w',
                      desc: 'Go to Work Orders',
                      action: () => {
                        setHelpOpen(false);
                        navigate('/app/fm/work-orders');
                      },
                    },
                  ].map((item) => (
                    <button
                      key={item.keys}
                      type="button"
                      onClick={item.action}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg border border-transparent hover:border-[#00B5A4]/40 hover:bg-[#F4F8FC] transition cursor-pointer text-left"
                    >
                      <span className="text-[#102747] font-semibold">{item.desc}</span>
                      <kbd className="px-2 py-0.5 rounded bg-[#F4F8FC] border border-[#D5E5F2] font-mono text-[11px] font-bold text-[#008F87]">
                        {item.keys}
                      </kbd>
                    </button>
                  ))}
                </div>
              </div>
            </div>,
            document.body
          )}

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
              
              <div className="w-full h-full bg-[#008F87] text-white text-[10px] font-bold flex items-center justify-center">
                {me?.initials ?? ''}
              </div>
            </div>
            <div className="hidden sm:flex flex-col text-left leading-tight">
              <span className="text-[12px] font-bold text-[#102747] truncate group-hover:text-[#008F87] transition max-w-[100px] md:max-w-[120px]">
                {me?.name ?? ''}
              </span>
              <span className="text-[10px] text-[#71849A] font-medium truncate max-w-[100px] md:max-w-[120px]">
                {me?.roleLabel ?? ''}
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
                  
                  <div className="w-full h-full bg-[#008F87] text-white text-xs font-bold flex items-center justify-center">
                    {me?.initials ?? ''}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#102747] truncate">{me?.name}</div>
                  <div className="text-[10px] text-[#008F87] font-semibold truncate">{me?.roleLabel}</div>
                  <div className="text-[9.5px] text-[#71849A] truncate">{me?.email}</div>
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
                    void signOut();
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
