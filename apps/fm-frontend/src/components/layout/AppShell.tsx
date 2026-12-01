import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { SubModuleNav } from './SubModuleNav';
import { GlobalSearchModal } from './GlobalSearchModal';
import { AssistantDrawer } from './AssistantDrawer';
import { NotificationCentre } from './NotificationCentre';

export const AppShell: React.FC = () => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Global keyboard shortcuts (Cmd/Ctrl+K Search, / Focus filter, g+d/o/w Navigation)
  useEffect(() => {
    let lastKey = '';
    let lastKeyTimer: ReturnType<typeof setTimeout> | null = null;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (isInput) return;

      if (e.key === '/') {
        const filterInput = document.querySelector<HTMLInputElement>('input[data-filter-input="true"]');
        if (filterInput) {
          e.preventDefault();
          filterInput.focus();
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (lastKey === 'g') {
        if (key === 'd') navigate('/app/fm/dashboard');
        else if (key === 'o') navigate('/app/fm/ops-centre');
        else if (key === 'w') navigate('/app/fm/work-orders');
        lastKey = '';
        if (lastKeyTimer) clearTimeout(lastKeyTimer);
        return;
      }

      if (key === 'g') {
        lastKey = 'g';
        if (lastKeyTimer) clearTimeout(lastKeyTimer);
        lastKeyTimer = setTimeout(() => {
          lastKey = '';
        }, 800);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (lastKeyTimer) clearTimeout(lastKeyTimer);
    };
  }, [navigate]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#F4F8FC] text-[#334B68] font-sans antialiased p-0 sm:p-2.5">
      {/* A11y Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#08294A] focus:text-white focus:rounded-lg focus:text-xs focus:font-bold"
      >
        Skip to main content
      </a>

      {/* Primary Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} className="rounded-none sm:rounded-2xl" />

      {/* Main Body */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F4F8FC]">
        <div className="px-3 sm:px-5 pt-1.5">
          <TopBar
            onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenNotifications={() => setNotificationsOpen(!notificationsOpen)}
          />
        </div>

        {/* Content Outlet with Enterprise Horizontal SubModule Navigation */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 overflow-y-auto px-3 sm:px-5 pb-5 scrollbar-thin scrollbar-thumb-slate-300 focus:outline-none"
        >
          <div className="max-w-[1440px] mx-auto">
            <SubModuleNav />
            <Outlet />
          </div>
        </main>
      </div>

      {/* Overlays */}
      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      <AssistantDrawer />
      <NotificationCentre isOpen={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
    </div>
  );
};
