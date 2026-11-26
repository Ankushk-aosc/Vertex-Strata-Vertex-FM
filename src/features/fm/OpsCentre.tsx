import React, { useState, useEffect } from 'react';
import { KPITile } from '../../components/ui/KPITile';
import { SLAClock } from '../../components/ui/SLAClock';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { mockWorkOrders } from '../../lib/mockData';
import { RefreshCw, ArrowRight, ShieldAlert, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../../lib/utils';

export const OpsCentre: React.FC = () => {
  const navigate = useNavigate();
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState(60);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setSecondsUntilRefresh(60);

    setTimeout(() => {
      setIsRefreshing(false);
      setRefreshKey((k) => k + 1);
    }, 850);
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsUntilRefresh((s) => {
        if (s <= 1) {
          handleRefresh();
          return 60;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isRefreshing]);

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-6 max-w-7xl mx-auto relative overflow-hidden">
      {/* Visual Indeterminate Refresh Progress Line across top */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-transparent overflow-hidden">
        {isRefreshing && (
          <div className="h-full w-full bg-gradient-to-r from-transparent via-[#00B5A4] to-transparent animate-pulse" />
        )}
      </div>

      {/* Ops Centre Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
              Facilities Operations Centre
            </h1>
          </div>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            Real-time live operations, technician allocation, and critical SLA countdown monitor
          </p>
        </div>

        <div className="flex items-center gap-2 font-sans font-normal text-[11px] text-[#71849A]">
          <span>
            {isRefreshing ? 'Refreshing live feed...' : `Auto-refreshing in ${secondsUntilRefresh}s`}
          </span>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-1.5 rounded-lg border border-[#E5EEF5] bg-white hover:bg-[#F4F8FC] hover:border-[#CBD5E1] transition shadow-2xs cursor-pointer active:scale-95 disabled:opacity-60"
            title="Refresh now"
          >
            <RefreshCw
              className={cn(
                'w-3.5 h-3.5 text-[#008F87] transition-all duration-700',
                isRefreshing && 'animate-spin text-[#00B5A4]'
              )}
            />
          </button>
        </div>
      </div>

      {/* Main Content Area with realistic refresh transition */}
      <div
        key={refreshKey}
        className={cn(
          'space-y-6 transition-all duration-300',
          isRefreshing && 'opacity-40 scale-[0.998] blur-[0.4px] pointer-events-none'
        )}
      >
        {/* Real-time KPI Metric Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KPITile
            title="Active Work Orders"
            value="14 Active"
            subtitle="3 P1 Emergency"
            drillDownLink={() => navigate('/app/fm/work-orders')}
          />
          <KPITile
            title="SLA Compliance Rate"
            value="96.2%"
            trend={{ percentage: 0.8, direction: 'up', label: 'today' }}
          />
          <KPITile
            title="Jobs at Risk (>80%)"
            value="2 At Risk"
            subtitle="Lift A & Booster Pump"
            trend={{ percentage: 50, direction: 'down', label: 'urgent' }}
          />
          <KPITile
            title="On-Duty Technicians"
            value="6 Techs"
            subtitle="4 Assigned • 2 Available"
            drillDownLink={() => navigate('/app/fm/dispatch')}
          />
        </div>

        {/* Live SLA Priority Work Orders Feed */}
        <div className="mt-8 bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between border-b pb-3 border-[#F0F5FA]">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-bold text-[#102747]">
                Live Priority Dispatch & SLA Monitor
              </h3>
            </div>
            <button
              onClick={() => navigate('/app/fm/work-orders')}
              className="text-xs text-[#008F87] hover:underline flex items-center gap-1 font-bold"
            >
              <span>All Work Orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {mockWorkOrders.map((wo) => (
              <div
                key={wo.id}
                onClick={() => navigate(`/app/fm/work-orders/${wo.id}`)}
                className="p-4 rounded-xl border border-[#E5EEF5] bg-[#F9FBFE] hover:border-[#00B5A4] cursor-pointer transition flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs shadow-2xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-sans font-bold text-[#102747] text-xs">{wo.number}</span>
                    <PriorityBadge priority={wo.priority} />
                    <StatusBadge status={wo.status} />
                    <span className="text-[#334B68] font-medium">{wo.propertyName}</span>
                  </div>
                  <div className="text-[#102747] font-semibold">{wo.description}</div>
                  <div className="text-[11px] text-[#71849A]">
                    Assignee: <strong className="text-[#334B68]">{wo.assigneeName}</strong> ({wo.assigneeType})
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <SLAClock
                    dueIsoString={wo.slaDue}
                    slaPercentUsed={wo.slaPercentUsed}
                    slaState={wo.slaState}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
