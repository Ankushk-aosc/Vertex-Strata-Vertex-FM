import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { mockApprovals } from '../../lib/mockData';
import { type Approval } from '../../types/common';
import { CheckCircle2, XCircle } from 'lucide-react';

export const FMApprovals: React.FC = () => {
  const [approvals, setApprovals] = useState<Approval[]>(mockApprovals);

  const handleDecision = (id: string, decision: 'approved' | 'rejected') => {
    setApprovals((prev) =>
      prev.map((app) => (app.id === id ? { ...app, status: decision } : app))
    );
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Client & Maintenance Approvals
          </h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            Work order variations exceeding NTE limits, quote comparisons, and contractor approvals
          </p>
        </div>
      </div>

      <DataTable
        data={approvals}
        keyExtractor={(a) => a.id}
        columns={[
          {
            key: 'title',
            header: 'Approval Request',
            render: (a) => (
              <div>
                <div className="font-sans font-bold text-[#102747] text-xs">{a.title}</div>
                <div className="font-sans font-normal text-[11px] text-[#71849A]">Ref: {a.entityId} • {a.requesterName}</div>
              </div>
            ),
          },
          {
            key: 'amountCents',
            header: 'Requested Amount',
            render: (a) => <MoneyText cents={a.amountCents} className="font-sans font-bold text-[#102747] text-xs" />,
          },
          {
            key: 'budgetRemainingCents',
            header: 'NTE Remaining Budget',
            className: 'whitespace-nowrap',
            render: (a) => <MoneyText cents={a.budgetRemainingCents} className="font-sans font-bold text-[#102747] text-xs" />,
          },
          {
            key: 'status',
            header: 'Status',
            render: (a) => <StatusBadge status={a.status} />,
          },
          {
            key: 'actions',
            header: 'Decision',
            align: 'left',
            className: 'whitespace-nowrap min-w-[170px]',
            render: (a) =>
              a.status === 'pending' ? (
                <div className="flex items-center justify-start gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDecision(a.id, 'approved');
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-2xs transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDecision(a.id, 'rejected');
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-2xs transition"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : (
                <StatusBadge status="Decided" family="draft" />
              ),
          },
        ]}
      />
    </div>
  );
};
