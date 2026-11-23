import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { SLAClock } from '../../components/ui/SLAClock';
import { FilterBar, FilterChip } from '../../components/ui/FilterBar';
import { mockWorkOrders } from '../../lib/mockData';
import { WorkOrder } from '../../types/fm';
import { Plus, Wrench } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const WorkOrdersList: React.FC = () => {
  const navigate = useNavigate();
  const [wos] = useState<WorkOrder[]>(mockWorkOrders);
  const [chips, setChips] = useState<FilterChip[]>([
    { id: 'p1', label: 'P1 Urgent (1)', active: false },
    { id: 'risk', label: 'At Risk (1)', active: false },
    { id: 'breached', label: 'Breached (1)', active: false },
    { id: 'tech', label: 'Internal Staff Tech', active: false },
  ]);

  const toggleChip = (id: string) => {
    setChips(chips.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Work Orders
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Corrective & planned maintenance jobs with active SLA timers and contractor compliance
          </p>
        </div>

        <button
          onClick={() => alert('New work order form')}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
        >
          <Plus className="w-4 h-4" />
          <span>Create Work Order</span>
        </button>
      </div>

      <FilterBar chips={chips} onToggleChip={toggleChip} searchPlaceholder="Search work orders by number, property, trade, or assignee..." />

      <DataTable
        data={wos}
        keyExtractor={(wo) => wo.id}
        onRowClick={(wo) => navigate(`/app/fm/work-orders/${wo.id}`)}
        bulkActions={[
          { label: 'Bulk Reassign', action: (ids) => alert(`Reassign ${ids.length} work orders`) },
          { label: 'Cancel', action: (ids) => alert(`Cancel ${ids.length} work orders`), isDestructive: true },
        ]}
        columns={[
          { key: 'number', header: 'WO Number' },
          { key: 'propertyName', header: 'Property' },
          {
            key: 'priority',
            header: 'Priority',
            render: (wo) => (
              <span
                className={
                  wo.priority === 'P1'
                    ? 'font-bold text-rose-600'
                    : wo.priority === 'P2'
                    ? 'font-bold text-amber-600'
                    : 'text-slate-600'
                }
              >
                {wo.priority}
              </span>
            ),
          },
          { key: 'category', header: 'Category' },
          {
            key: 'status',
            header: 'Status',
            render: (wo) => <StatusBadge status={wo.status} />,
          },
          { key: 'assigneeName', header: 'Assignee' },
          {
            key: 'slaClock',
            header: 'SLA Countdown',
            render: (wo) => (
              <SLAClock
                dueIsoString={wo.slaDue}
                slaPercentUsed={wo.slaPercentUsed}
                slaState={wo.slaState}
              />
            ),
          },
        ]}
      />
    </div>
  );
};
