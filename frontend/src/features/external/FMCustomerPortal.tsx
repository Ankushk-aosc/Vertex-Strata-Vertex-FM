import React from 'react';
import { KPITile } from '../../components/ui/KPITile';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { mockWorkOrders } from '../../lib/mockData';
import { Building, ShieldCheck, FileText } from 'lucide-react';

export const FMCustomerPortal: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 max-w-6xl mx-auto space-y-6">
      <header className="flex justify-between items-center border-b pb-4 border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Facilities Oversight Portal
          </h1>
          <p className="text-xs text-slate-500">Corporate Facilities Oversight: The Pacific Heights</p>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KPITile title="SLA Compliance Rate" value="98.2%" trend={{ percentage: 1.2, direction: 'up' }} />
        <KPITile title="Open Work Orders" value="3 Active" subtitle="All within SLA threshold" />
        <KPITile title="Monthly Spend (Nov 2026)" value="$6,140.00" subtitle="Under monthly budget" />
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Live Work Orders Status</h3>
        <DataTable
          data={mockWorkOrders}
          keyExtractor={(w) => w.id}
          columns={[
            { key: 'number', header: 'WO Number' },
            { key: 'category', header: 'Category' },
            { key: 'description', header: 'Scope' },
            {
              key: 'status',
              header: 'Status',
              render: (w) => <StatusBadge status={w.status} />,
            },
            { key: 'assigneeName', header: 'Assigned Supplier' },
          ]}
        />
      </div>
    </div>
  );
};
