import React from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { OfflineBanner } from '../ui/OfflineBanner';
import { ClipboardList, Calendar, Camera, ShieldCheck, ArrowLeft } from 'lucide-react';
import { cn } from '../../lib/utils';

export const FieldLayout: React.FC = () => {
  const navigate = useNavigate();

  const handleBack = () => {
    if (window.history.length > 2) {
      navigate(-1);
    } else {
      navigate('/app/fm/dashboard');
    }
  };

  const tabs = [
    { name: 'Today', to: '/field', icon: ClipboardList, end: true },
    { name: 'Upcoming', to: '/field/upcoming', icon: Calendar },
    { name: 'Capture Asset', to: '/field/capture', icon: Camera },
    { name: 'Compliance', to: '/field/compliance', icon: ShieldCheck },
  ];

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#F0F5FA] flex items-center justify-center p-2 sm:p-4 font-sans select-none">
      {/* Mobile App Phone Frame (Constrained container so scrolling stays inside the app) */}
      <div className="flex flex-col h-full max-h-[96vh] sm:max-h-[860px] bg-[#F4F8FC] text-[#102747] max-w-md w-full mx-auto shadow-[0_12px_36px_rgba(8,41,74,0.12)] border border-[#CBDDF2] rounded-2xl sm:rounded-3xl overflow-hidden relative">
        {/* Offline banner on top */}
        <div className="shrink-0">
          <OfflineBanner pendingQueue={[]} />
        </div>

        {/* Header matching Vertex Navy & Teal theme (Pinned at top) */}
        <header className="shrink-0 h-14 px-4 bg-[#08294A] border-b border-[#0D4775] flex items-center justify-between z-30 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#00B5A4] text-white font-black flex items-center justify-center text-xs shadow-xs">
              FM
            </div>
            <div>
              <div className="text-xs font-bold leading-tight text-white tracking-tight flex items-center gap-1.5">
                Field Tech App
                <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40">
                  DEMO
                </span>
              </div>
              <div className="text-[10px] text-[#68E0D6] font-medium leading-tight">Tom Bradley (On Duty)</div>
            </div>
          </div>

          {/* Single Back Button */}
          <button
            onClick={handleBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D3866] hover:bg-[#144782] active:bg-[#08294A] text-white text-xs font-semibold border border-[#1A4F8A] transition shadow-xs cursor-pointer"
            title="Back to FM Portal"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#27C6B8]" />
            <span>Back</span>
          </button>
        </header>

        {/* Scrollable Content: Scrollbar is INSIDE the app frame, NOT on the outer screen */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 bg-[#F4F8FC] [scrollbar-width:thin] [scrollbar-color:#B8E9F2_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-[#CBDDF2] hover:[&::-webkit-scrollbar-thumb]:bg-[#00B5A4] [&::-webkit-scrollbar-thumb]:rounded-full">
          <Outlet />
        </main>

        {/* Pinned Bottom Tab Bar (Pinned at bottom of app frame) */}
        <nav className="shrink-0 bg-white border-t border-[#E5EEF5] flex items-center justify-around py-2 px-1 z-30 shadow-[0_-2px_10px_rgba(8,41,74,0.04)]">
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
                      ? 'text-[#008F87] font-bold'
                      : 'text-[#71849A] hover:text-[#102747]'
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
    </div>
  );
};
