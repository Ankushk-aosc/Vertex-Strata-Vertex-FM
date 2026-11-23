import React, { useState, useEffect } from 'react';
import { KPITile } from '../../components/ui/KPITile';
import { SLAClock } from '../../components/ui/SLAClock';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { mockWorkOrders } from '../../lib/mockData';
import { Activity, AlertTriangle, Clock, RefreshCw, Truck, ArrowRight, ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const OpsCentre: React.FC = () => {
  const navigate = useNavigate();
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState(60);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsUntilRefresh((s) => (s <= 1 ? 60 : s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Ops Centre Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-soft">
        <div>
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
              Facilities Operations Centre
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time live operations, technician allocation, and critical SLA countdown monitor
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
          <span>Auto-refreshing in {secondsUntilRefresh}s</span>
          <button
            onClick={() => setSecondsUntilRefresh(60)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            title="Refresh now"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          </button>
        </div>
      </div>

      {/* Real-time KPI Metric Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPITile
          title="Active Work Orders"
          value="14 Active"
          subtitle="3 P1 Urgent"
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
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
        <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Live Priority Dispatch & SLA Monitor
            </h3>
          </div>
          <button
            onClick={() => navigate('/app/fm/work-orders')}
            className="text-xs text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 font-semibold"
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
              className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer transition-card hover:shadow-soft flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100 text-sm font-mono">{wo.number}</span>
                  <span
                    className={
                      wo.priority === 'P1'
                        ? 'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 font-bold px-2 py-0.5 rounded-full text-[10px]'
                        : 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 px-2 py-0.5 rounded-full text-[10px]'
                    }
                  >
                    {wo.priority}
                  </span>
                  <StatusBadge status={wo.status} />
                  <span className="text-slate-500 font-medium">{wo.propertyName}</span>
                </div>
                <div className="text-slate-700 dark:text-slate-300 font-medium">{wo.description}</div>
                <div className="text-[11px] text-slate-400">
                  Assignee: <strong className="text-slate-600 dark:text-slate-300">{wo.assigneeName}</strong> ({wo.assigneeType})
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
  );
};
