import React from 'react';
import { useLocation, Link } from 'react-router-dom';
import { ChevronRight, LayoutDashboard, Folder } from 'lucide-react';
import { getActivePrimaryModule } from '../../config/navigation';

export const Breadcrumbs: React.FC = () => {
  const location = useLocation();
  const activeModule = getActivePrimaryModule(location.pathname);

  // If on root dashboard
  if (
    location.pathname === '/app/fm/dashboard' ||
    location.pathname === '/app' ||
    location.pathname === '/app/' ||
    (!activeModule && location.pathname.includes('dashboard'))
  ) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-[#71849A] font-medium select-none">
        <LayoutDashboard className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
        <span className="font-bold text-[#102747]">Dashboard</span>
      </div>
    );
  }

  // Find active sub-module if any
  const activeSubModule = activeModule?.subModules?.find(
    (sub) => location.pathname === sub.to || location.pathname.startsWith(`${sub.to}/`)
  );

  // Check if viewing a specific detail item (e.g. /app/fm/work-orders/wo-8801)
  const pathParts = location.pathname.split('/').filter(Boolean);
  const isDetailPage = activeSubModule && location.pathname.length > activeSubModule.to.length;
  const detailId = isDetailPage ? pathParts[pathParts.length - 1] : undefined;

  // Fallback title for any unmapped route
  const fallbackTitle =
    !activeModule && pathParts.length > 0
      ? pathParts[pathParts.length - 1]
          .replace(/[-_]/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : undefined;

  // If active primary or workspace module is found
  if (activeModule) {
    const ModuleIcon = activeModule.icon || Folder;
    const hasChildren = Boolean(activeSubModule || detailId);

    return (
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs text-[#71849A] font-medium select-none truncate"
      >
        {/* Module Level */}
        {hasChildren ? (
          <Link
            to={activeModule.defaultTo}
            className="hover:text-[#00B5A4] transition-colors flex items-center gap-1.5 text-[#71849A] hover:underline shrink-0"
          >
            <ModuleIcon className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
            <span className="truncate">{activeModule.name}</span>
          </Link>
        ) : (
          <div className="flex items-center gap-1.5 text-[#102747] font-bold truncate">
            <ModuleIcon className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
            <span className="truncate">{activeModule.name}</span>
          </div>
        )}

        {/* Sub-Module Level */}
        {activeSubModule && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-[#A0AEC0] shrink-0" />
            {detailId ? (
              <Link
                to={activeSubModule.to}
                className="hover:text-[#00B5A4] transition-colors text-[#71849A] hover:underline shrink-0"
              >
                {activeSubModule.name}
              </Link>
            ) : (
              <span className="text-[#102747] font-bold truncate">
                {activeSubModule.name}
              </span>
            )}
          </>
        )}

        {/* Entity / Detail Level */}
        {detailId && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-[#A0AEC0] shrink-0" />
            <span className="text-[#102747] font-bold font-mono uppercase truncate">
              {detailId}
            </span>
          </>
        )}
      </nav>
    );
  }

  // Fallback for unmapped routes
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-1.5 text-xs text-[#71849A] font-medium select-none truncate"
    >
      <Folder className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
      <span className="text-[#102747] font-bold truncate">
        {fallbackTitle || 'Overview'}
      </span>
    </nav>
  );
};
