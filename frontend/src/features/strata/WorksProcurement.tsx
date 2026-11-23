import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Wrench, Plus } from 'lucide-react';

export const WorksProcurement: React.FC = () => {
  const mockQuotes = [
    {
      id: 'qr-101',
      title: 'Passenger Lift A Governor Cable Replacement',
      scheme: 'The Pacific Heights (SP10492)',
      supplierA: 'KONE Elevators - $4,250.00 (Recommended)',
      supplierB: 'Schindler Lifts - $4,890.00',
      status: 'quotes_received',
      leadTime: '3 days',
    },
    {
      id: 'qr-102',
      title: 'Driveway Security Boom Gate Overhaul',
      scheme: 'The Pacific Heights (SP10492)',
      supplierA: 'Automatic Gates Direct - $1,800.00',
      supplierB: 'Perimeter Access Pro - $1,950.00',
      status: 'accepted',
      leadTime: '5 days',
    },
  ];

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Works & Quotes Comparison
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Procurement quote requests, contractor quote comparisons, and work order transitions
          </p>
        </div>

        <button
          onClick={() => alert('New Quote Request initiated')}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
        >
          <Plus className="w-4 h-4" />
          <span>New Quote Request</span>
        </button>
      </div>

      <DataTable
        data={mockQuotes}
        keyExtractor={(q) => q.id}
        columns={[
          { key: 'title', header: 'Scope of Works' },
          { key: 'scheme', header: 'Scheme' },
          { key: 'supplierA', header: 'Primary Quote' },
          { key: 'supplierB', header: 'Comparative Quote' },
          { key: 'leadTime', header: 'Lead Time' },
          {
            key: 'status',
            header: 'Status',
            render: (q) => <StatusBadge status={q.status} />,
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: () => (
              <button
                onClick={() => alert('Quote accepted. Work Order issued.')}
                className="px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 shadow-soft-sm transition"
              >
                Accept & Issue WO
              </button>
            ),
          },
        ]}
      />
    </div>
  );
};
