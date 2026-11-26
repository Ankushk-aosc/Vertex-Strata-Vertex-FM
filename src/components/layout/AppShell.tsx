import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { SubModuleNav } from './SubModuleNav';
import { GlobalSearchModal } from './GlobalSearchModal';
import { AssistantDrawer } from './AssistantDrawer';
import { NotificationCentre } from './NotificationCentre';

export const AppShell: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#F4F8FC] text-[#334B68] font-sans antialiased p-0 sm:p-2.5">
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
        <main className="flex-1 overflow-y-auto px-3 sm:px-5 pb-5 scrollbar-thin scrollbar-thumb-slate-300">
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
