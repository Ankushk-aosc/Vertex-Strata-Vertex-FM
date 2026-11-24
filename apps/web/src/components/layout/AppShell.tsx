import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { GlobalSearchModal } from './GlobalSearchModal';
import { AssistantDrawer } from './AssistantDrawer';
import { NotificationCentre } from './NotificationCentre';

export const AppShell: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F4F8FC] text-[#334B68] font-sans antialiased">
      {/* Collapsible Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Body */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F4F8FC]">
        <TopBar
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(!notificationsOpen)}
        />

        {/* Content Outlet */}
        <main className="flex-1 overflow-y-auto bg-[#F4F8FC] p-4 sm:p-5 lg:p-6 scrollbar-thin scrollbar-thumb-slate-300">
          <Outlet />
        </main>
      </div>

      {/* Overlays */}
      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      <AssistantDrawer />
      <NotificationCentre isOpen={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
    </div>
  );
};
