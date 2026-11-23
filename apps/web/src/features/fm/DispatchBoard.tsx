import React, { useState } from 'react';
import { Truck, Calendar, User, Clock, Check } from 'lucide-react';
import { mockWorkOrders } from '../../lib/mockData';

export const DispatchBoard: React.FC = () => {
  const technicians = [
    { id: 'tech-01', name: 'Tom Bradley (Lead FM Tech)', trade: 'General / HVAC', status: 'busy' },
    { id: 'tech-02', name: 'Jake Wilson', trade: 'Electrical', status: 'available' },
    { id: 'tech-03', name: 'Marcus Liu', trade: 'Plumbing', status: 'busy' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dispatch Board & Resource Timeline (SCR-212)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Technician allocation, day planner, and contractor compliance gates
          </p>
        </div>
      </div>

      {/* Technicians Resource Timeline */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm overflow-x-auto">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Technicians Schedule (Today: 23 Nov 2026)
        </h3>

        <div className="space-y-3 min-w-[600px]">
          {technicians.map((tech) => (
            <div
              key={tech.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold">
                  {tech.name.charAt(0)}
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{tech.name}</div>
                  <div className="text-[11px] text-slate-400">{tech.trade}</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={
                    tech.status === 'busy'
                      ? 'px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800'
                      : 'px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800'
                  }
                >
                  {tech.status.toUpperCase()}
                </span>
                <button
                  onClick={() => alert(`Assigned work order to ${tech.name}`)}
                  className="px-2.5 py-1 bg-sky-600 text-white rounded text-xs hover:bg-sky-700"
                >
                  Assign Job
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
