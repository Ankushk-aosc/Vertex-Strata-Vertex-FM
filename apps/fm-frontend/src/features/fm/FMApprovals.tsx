import React, { useEffect, useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { CheckCircle2, XCircle } from 'lucide-react';
import { problemText } from '../../lib/apiClient';
import { type ApiApproval, approvalBudgetCents, approvalRef, decideApproval, fetchApprovals } from '../../lib/fmWorkApi';

const FILTERS = [
  { value: 'pending', label: 'Awaiting decision' },
  { value: '', label: 'All' },
] as const;

export const FMApprovals: React.FC = () => {
  const [approvals, setApprovals] = useState<ApiApproval[]>([]);
  const [filter, setFilter] = useState<string>('pending');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchApprovals(filter || undefined)
      .then((list) => {
        if (!active) return;
        setApprovals(list);
        setLoadError(null);
      })
      .catch((e) => active && setLoadError(problemText(e, 'Approvals could not be loaded.')))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [filter]);

  const handleDecision = async (a: ApiApproval, decision: 'approve' | 'reject') => {
    setBusyId(a.id);
    setActionError(null);
    try {
      const updated = await decideApproval(a.id, decision);
      setApprovals((prev) => prev.map((x) => (x.id === a.id ? { ...x, ...updated } : x)));
    } catch (e) {
      setActionError(problemText(e, 'The decision could not be recorded.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">Client & Maintenance Approvals</h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">Work order variations exceeding NTE limits, invoices and other requests waiting for a decision</p>
        </div>
        <select
          aria-label="Show approvals"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="px-3 py-2 bg-white border border-[#E5EEF5] rounded-lg text-xs font-bold text-[#102747] focus:border-[#00B5A4] focus:outline-none self-start"
        >
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {(loadError || actionError) && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError || actionError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading approvals…
        </p>
      )}
      {!loading && !loadError && approvals.length === 0 && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          {filter === 'pending' ? 'Nothing is waiting for your decision.' : 'No approval requests yet.'}
        </p>
      )}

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
                <div className="font-sans font-normal text-[11px] text-[#71849A]">
                  Ref: {approvalRef(a)} • requested {a.createdAt.slice(0, 10)}
                  {a.context?.reason ? ` • ${a.context.reason}` : ''}
                </div>
              </div>
            ),
          },
          {
            key: 'amountCents',
            header: 'Requested Amount',
            render: (a) =>
              a.amount ? (
                <MoneyText cents={a.amount.amountCents} currency={a.amount.currency} className="font-sans font-bold text-[#102747] text-xs" />
              ) : (
                <span className="text-[11px] text-[#71849A]">—</span>
              ),
          },
          {
            key: 'budgetRemainingCents',
            header: 'NTE / Budget Remaining',
            className: 'whitespace-nowrap',
            render: (a) => {
              const cents = approvalBudgetCents(a);
              return cents === null ? (
                <span className="text-[11px] text-[#71849A]">—</span>
              ) : (
                <MoneyText cents={cents} currency={a.amount?.currency} className="font-sans font-bold text-[#102747] text-xs" />
              );
            },
          },
          {
            key: 'status',
            header: 'Status',
            render: (a) => (
              <div>
                <StatusBadge status={a.status} />
                {a.status === 'pending' && <div className="text-[10px] text-[#71849A] mt-0.5">Expires {a.expiresAt.slice(0, 10)}</div>}
              </div>
            ),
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
                    disabled={busyId === a.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDecision(a, 'approve');
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-2xs transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    disabled={busyId === a.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDecision(a, 'reject');
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-2xs transition"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-[#71849A]">{a.decidedAt ? `Decided ${a.decidedAt.slice(0, 10)}` : 'Closed'}</span>
              ),
          },
        ]}
      />
    </div>
  );
};
