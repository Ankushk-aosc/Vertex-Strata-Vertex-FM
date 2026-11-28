/**
 * Public pay page /pay/$token (BACKEND_AUDIT M6; EV-050, SEC-18) on the real pay-link API: no login, the signed token
 * names one lot and only its open charges can be paid. The owner picks charges and is sent to the payments provider's
 * checkout; the payment is recorded when the provider's payment.succeeded webhook arrives, so the page never claims a
 * payment it has not seen. The provider is the configured mock until D-08 picks a real one.
 */
import { EmptyState, ErrorState, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useParams, useQuery, useRouter } from '@vertex/web-platform';
import { useState } from 'react';
import { problemOf } from './shared';

/** Leaving for the provider's checkout (a seam so tests can watch the redirect instead of navigating jsdom). */
export const checkoutRedirect = { go: (url: string) => window.location.assign(url) };

interface PayLink {
  scheme: string;
  lotNumber: string;
  crn: string;
  charges: Array<{ id: string; description: string; dueDate: string; outstanding: { amountCents: number; currency: string } }>;
  total: { amountCents: number; currency: string };
}

export function PaidBanner() {
  return (
    <p role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
      Thank you. Your payment is being confirmed by the payment provider; the amounts below update once it is received.
    </p>
  );
}

function PayScreen() {
  const { token } = useParams({ strict: false }) as { token: string };
  const search = useRouter().state.location.search as Record<string, unknown>;
  const paid = search.paid !== undefined && String(search.paid) !== '0';
  const api = useApi();
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string>();
  const link = useQuery({
    queryKey: ['pay', token],
    retry: false,
    queryFn: async () => {
      const { data, error } = await api.GET('/pay/{token}', { params: { path: { token } } });
      if (error || !data) throw problemOf(error);
      return data satisfies PayLink;
    },
  });
  const pay = useMutation({
    mutationFn: async (chargeIds: string[] | undefined) => {
      const { data, error } = await api.POST('/pay/{token}/checkout', { params: { path: { token } }, body: chargeIds ? { chargeIds } : {} });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => checkoutRedirect.go(d.url),
    onError: (e) => {
      const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
      setErr(p.errors?.map((x) => x.message).join('; ') || p.detail || 'The payment could not be started. Please try again.');
    },
  });

  if (link.isPending) return <Skeleton label="Loading your levy" />;
  if (link.isError) {
    const status = (problemOf(link.error) as { status?: number }).status;
    if (status === 404) return <EmptyState title="This payment link is invalid or has expired" help="Use the link in your latest levy notice, or sign in to the owner portal to pay." />;
    return <ErrorState problem={problemOf(link.error)} onRetry={() => void link.refetch()} />;
  }
  const l = link.data;
  const chosen = l.charges.filter((c) => !unticked.has(c.id));
  const amount = chosen.reduce((s, c) => s + c.outstanding.amountCents, 0);
  const toggle = (id: string) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <section className="space-y-4" aria-label="Pay levy">
      <div>
        <p className="text-sm text-slate-600">{l.scheme}</p>
        <p className="text-lg font-semibold text-heading">
          Lot {l.lotNumber} <span className="text-sm font-normal text-slate-600">· reference {l.crn}</span>
        </p>
      </div>
      {paid ? <PaidBanner /> : null}
      {l.charges.length === 0 ? (
        <EmptyState title="Nothing to pay" help="This lot has no outstanding charges." />
      ) : (
        <form
          aria-label="Choose what to pay"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setErr(undefined);
            pay.mutate(chosen.length === l.charges.length ? undefined : chosen.map((c) => c.id));
          }}
        >
          <ul className="divide-y divide-slate-100 rounded border border-slate-200">
            {l.charges.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={!unticked.has(c.id)} onChange={() => toggle(c.id)} />
                  <span>
                    {c.description} <span className="text-slate-600">· due {c.dueDate}</span>
                  </span>
                </label>
                <span className="tabular-nums">{formatMoney(c.outstanding.amountCents, c.outstanding.currency)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm">
            Total outstanding: <span className="font-semibold tabular-nums">{formatMoney(l.total.amountCents, l.total.currency)}</span>
          </p>
          {err ? (
            <p role="alert" className="text-sm text-red-700">
              {err}
            </p>
          ) : null}
          <button type="submit" className="vx-btn-primary" disabled={amount <= 0 || pay.isPending}>
            Pay {formatMoney(amount, l.total.currency)}
          </button>
          <p className="text-xs text-slate-600">You will be taken to the payment provider to pay securely.</p>
        </form>
      )}
    </section>
  );
}

export function PayPage() {
  return (
    <main className="mx-auto max-w-xl space-y-6 p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-heading">Pay your levy</h1>
      <PayScreen />
    </main>
  );
}
