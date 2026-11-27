/**
 * Shared Approvals inbox screen (/app/common/approvals, VX-010 / VX-063).
 */
import { EmptyState, ErrorState, MoneyText, PageTitle, Skeleton, StatusBadge } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { useState } from 'react';
import { PermissionGate, problemOf } from './shared';

interface ApprovalRow {
  id: string;
  subjectType?: string;
  subjectId?: string;
  status: string;
  /** approvals.service.ts approvalDto: money as { amountCents, currency }. */
  amount?: { amountCents: number; currency?: string } | null;
  title?: string;
  requiredRole?: string;
  expiresAt?: string;
}

const SUBJECT_LABEL: Record<string, string> = { supplier_invoice: 'Supplier invoice', quote: 'Quote', budget: 'Budget', variation: 'Work order variation' };

export function ApprovalsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [err, setErr] = useState<string>();

  const approvals = useQuery({
    queryKey: ['common', 'approvals', statusFilter],
    queryFn: async () => {
      const { data, error } = await api.GET('/approvals', { params: { query: { status: statusFilter } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: ApprovalRow[] }).data ?? []) as ApprovalRow[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) => {
      setErr(undefined);
      const { error } = await api.POST('/approvals/{id}/decision', {
        params: { path: { id } },
        body: { decision },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['common', 'approvals'] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not record decision'),
  });

  return (
    <PermissionGate anyOf={['strata.invoice.approve', 'fm.approval.decide']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTitle>Approvals</PageTitle>
          <label className="text-sm">
            Status{' '}
            <select
              aria-label="Approval status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'pending' | 'approved' | 'rejected')}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        </div>

        {err && (
          <p role="alert" className="vx-alert-error">
            {err}
          </p>
        )}

        {approvals.isPending ? (
          <Skeleton label="Loading approvals" />
        ) : approvals.isError ? (
          <ErrorState problem={problemOf(approvals.error)} onRetry={() => void approvals.refetch()} />
        ) : approvals.data.length === 0 ? (
          <EmptyState title={`No ${statusFilter} approvals`} help="Approval requests awaiting your decision appear here." />
        ) : (
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead>
                <tr>
                  <th className="px-4 py-2">Request</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2 text-right">Amount</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Decision</th>
                </tr>
              </thead>
              <tbody>
                {approvals.data.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2 font-medium">{a.title ?? a.id}</td>
                    <td className="px-4 py-2">{SUBJECT_LABEL[a.subjectType ?? ''] ?? a.subjectType ?? '—'}</td>
                    <td className="px-4 py-2 text-right">{a.amount?.amountCents != null ? <MoneyText cents={a.amount.amountCents} /> : '—'}</td>
                    <td className="px-4 py-2"><StatusBadge status={a.status} /></td>
                    <td className="px-4 py-2 flex gap-2">
                      {a.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={decide.isPending}
                            onClick={() => decide.mutate({ id: a.id, decision: 'approve' })}
                            className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={decide.isPending}
                            onClick={() => decide.mutate({ id: a.id, decision: 'reject' })}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PermissionGate>
  );
}
