/**
 * Payment batches (BACKEND_AUDIT M7; SM-11, WF-09, BR-ST-16) on the real API, inside the Invoices screen for holders
 * of strata.payment_batch.submit: draft a batch from approved invoices, then another accountant approves it, which is
 * when it goes to the bank (unless the tenant allows the drafter to approve: default used, not signed off). A draft can
 * be cancelled; each sent item shows the bank's result. FIX-09: when the bank does not answer, the batch is
 * "unconfirmed" (its invoices stay scheduled, nothing can pay them twice) and "Ask the bank again" re-sends with the
 * same keys, so the bank returns the payment it made instead of making another.
 */
import { EmptyState, ErrorState, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { useState } from 'react';
import { problemOf } from './shared';

type BatchStatus = 'draft' | 'submitted' | 'unconfirmed' | 'processed' | 'partially_failed' | 'failed' | 'cancelled';
interface Batch {
  id: string;
  status: BatchStatus;
  totalCents: number;
  currency: string;
  count: number;
  createdAt: string;
  createdByMe: boolean;
  submittedAt: string | null;
  requiresSecondApprover: boolean;
  canApprove: boolean;
  items: Array<{ invoiceId: string; invoiceNo: string; supplierName: string; schemeName: string; amountCents: number; status: string; failureReason: string | null }>;
}
export interface BatchableInvoice {
  id: string;
  invoiceNo: string;
  amountCents: number;
  status: string;
}

const LABEL: Record<BatchStatus, string> = { draft: 'Draft', submitted: 'Sending', unconfirmed: 'Bank answer pending', processed: 'Paid', partially_failed: 'Partly failed', failed: 'Failed', cancelled: 'Cancelled' };
const errorText = (e: unknown, fallback: string) => {
  const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
  return p.errors?.map((x) => x.message).join('; ') || p.detail || fallback;
};

export function PaymentBatchesSection({ invoices, currency }: { invoices: BatchableInvoice[]; currency: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string>();
  // One Idempotency-Key per attempt: a double-click reuses it; each new attempt gets a new one.
  const [draftKey, setDraftKey] = useState(() => crypto.randomUUID());
  const [approveKeys, setApproveKeys] = useState<Record<string, string>>({});

  const batches = useQuery({
    queryKey: ['strata', 'payment-batches'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/payment-batches');
      if (error || !data) throw problemOf(error);
      return data.data satisfies Batch[];
    },
  });
  const refresh = () => {
    setErr(undefined);
    void qc.invalidateQueries({ queryKey: ['strata', 'payment-batches'] });
    void qc.invalidateQueries({ queryKey: ['strata', 'invoices'] });
  };
  const draft = useMutation({
    mutationFn: async (invoiceIds: string[]) => {
      const { data, error } = await api.POST('/strata/payment-batches', { params: { header: { 'Idempotency-Key': draftKey } }, body: { invoiceIds } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: () => {
      setPicked(new Set());
      setDraftKey(crypto.randomUUID());
      refresh();
    },
    onError: (e) => {
      setDraftKey(crypto.randomUUID());
      setErr(errorText(e, 'The batch could not be created'));
    },
  });
  const approve = useMutation({
    mutationFn: async (id: string) => {
      // The same key until this batch's approval fails (a retry after a lost response replays, never sends twice).
      const key = approveKeys[id] ?? crypto.randomUUID();
      if (!approveKeys[id]) setApproveKeys((k) => ({ ...k, [id]: key }));
      const { data, error } = await api.POST('/strata/payment-batches/{id}/approve', { params: { path: { id }, header: { 'Idempotency-Key': key } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: refresh,
    onError: (e, id) => {
      setApproveKeys((k) => ({ ...k, [id]: crypto.randomUUID() }));
      setErr(errorText(e, 'The batch could not be sent'));
    },
  });
  const [confirmKeys, setConfirmKeys] = useState<Record<string, string>>({});
  const confirm = useMutation({
    mutationFn: async (id: string) => {
      const key = confirmKeys[id] ?? crypto.randomUUID();
      if (!confirmKeys[id]) setConfirmKeys((k) => ({ ...k, [id]: key }));
      const { data, error } = await api.POST('/strata/payment-batches/{id}/confirm', { params: { path: { id }, header: { 'Idempotency-Key': key } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (_d, id) => {
      setConfirmKeys((k) => ({ ...k, [id]: crypto.randomUUID() })); // a later check is a new attempt
      refresh();
    },
    onError: (e, id) => {
      setConfirmKeys((k) => ({ ...k, [id]: crypto.randomUUID() }));
      setErr(errorText(e, 'The bank could not be asked'));
    },
  });
  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.POST('/strata/payment-batches/{id}/cancel', { params: { path: { id } } });
      if (error) throw problemOf(error);
    },
    onSuccess: refresh,
    onError: (e) => setErr(errorText(e, 'The batch could not be cancelled')),
  });

  const approved = invoices.filter((i) => i.status === 'approved');
  const pickedTotal = approved.filter((i) => picked.has(i.id)).reduce((s, i) => s + i.amountCents, 0);
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section className="vx-card space-y-4 p-5" aria-label="Payment batches">
      <h2 className="text-lg font-semibold">Payment batches</h2>
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Approved invoices ready to pay</h3>
        {approved.length === 0 ? (
          <p className="text-sm text-slate-600">No approved invoices in this scheme.</p>
        ) : (
          <form
            aria-label="New payment batch"
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              draft.mutate([...picked]);
            }}
          >
            <ul className="space-y-1 text-sm">
              {approved.map((i) => (
                <li key={i.id}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
                    Invoice {i.invoiceNo} · {formatMoney(i.amountCents, currency)}
                  </label>
                </li>
              ))}
            </ul>
            <button type="submit" className="vx-btn-primary" disabled={picked.size === 0 || draft.isPending}>
              Create draft batch ({formatMoney(pickedTotal, currency)})
            </button>
            <p className="text-xs text-slate-600">A draft sends nothing. It is sent to the bank when it is approved.</p>
          </form>
        )}
      </div>
      {batches.isPending ? (
        <Skeleton label="Loading payment batches" />
      ) : batches.isError ? (
        <ErrorState problem={problemOf(batches.error)} onRetry={() => void batches.refetch()} />
      ) : batches.data.length === 0 ? (
        <EmptyState title="No payment batches yet" />
      ) : (
        <ul className="space-y-3">
          {batches.data.map((b) => (
            <li key={b.id} className="rounded border border-slate-200 p-3" aria-label={`Batch of ${b.count} for ${formatMoney(b.totalCents, b.currency)}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {LABEL[b.status]} · {b.count} invoice{b.count === 1 ? '' : 's'} · {formatMoney(b.totalCents, b.currency)}
                  <span className="ml-2 text-xs font-normal text-slate-600">drafted {new Date(b.createdAt).toLocaleString()}{b.createdByMe ? ' by you' : ''}</span>
                </p>
                {b.status === 'draft' ? (
                  <div className="flex gap-2">
                    {b.canApprove ? (
                      <button type="button" className="vx-btn-primary" disabled={approve.isPending} onClick={() => approve.mutate(b.id)}>
                        Approve and send
                      </button>
                    ) : null}
                    <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" disabled={cancel.isPending} onClick={() => cancel.mutate(b.id)}>
                      Cancel batch
                    </button>
                  </div>
                ) : b.status === 'unconfirmed' ? (
                  <button type="button" className="vx-btn-primary" disabled={confirm.isPending} onClick={() => confirm.mutate(b.id)}>
                    Ask the bank again
                  </button>
                ) : null}
              </div>
              {b.status === 'unconfirmed' ? <p className="text-xs text-amber-800">The bank did not answer for some payments. Their invoices stay scheduled and cannot be paid twice; asking again uses the same payment keys.</p> : null}
              {b.status === 'draft' && !b.canApprove && b.requiresSecondApprover ? <p className="text-xs text-amber-800">Waiting for another accountant to approve. You drafted this batch.</p> : null}
              <ul className="mt-2 space-y-0.5 text-xs text-slate-700">
                {b.items.map((it) => (
                  <li key={it.invoiceId}>
                    {it.supplierName} · {it.schemeName} · invoice {it.invoiceNo} · {formatMoney(it.amountCents, b.currency)} · {it.status}
                    {it.failureReason ? <span className="text-red-700"> ({it.failureReason})</span> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
