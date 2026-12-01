import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Building2, CreditCard, Loader2 } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { fetchPayLink, payLinkErrorMessage, startPayLinkCheckout, type PayLinkView } from '../../services/api/payLinkApi';

/** The API accepts at most 50 charge ids per checkout; with more, paying "everything" sends none (all open charges). */
const MAX_CHARGE_IDS = 50;

/** Only an http(s) checkout address is followed (never javascript: or data:). */
export function safeCheckoutUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const u = new URL(url, window.location.href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function dueText(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Owner pay link from a levy notice (/pay/:token, FIX-10). Shows the lot's real open charges from GET /pay/{token} and
 * starts the payment provider's checkout. Nothing here is sample data: when the API cannot answer, no balance is shown.
 */
export const PayLinkPage: React.FC = () => {
  const { token = '' } = useParams();
  const [search] = useSearchParams();
  const returnedPaid = search.get('paid') === '1';
  const [view, setView] = useState<PayLinkView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setView(null);
    setError(null);
    fetchPayLink(token)
      .then((v) => {
        if (!active) return;
        setView(v);
        setSelected(new Set(v.charges.map((c) => c.id)));
      })
      .catch((e) => active && setError(payLinkErrorMessage(e, 'This payment link could not be opened.')));
    return () => {
      active = false;
    };
  }, [token]);

  const currency = view?.total.currency;
  const selectedCents = useMemo(() => (view ? view.charges.filter((c) => selected.has(c.id)).reduce((s, c) => s + c.outstanding.amountCents, 0) : 0), [view, selected]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const pay = async () => {
    if (!view || selectedCents <= 0) return;
    setPaying(true);
    setPayError(null);
    try {
      const all = selected.size === view.charges.length;
      const ids = all && selected.size > MAX_CHARGE_IDS ? undefined : [...selected];
      const session = await startPayLinkCheckout(token, ids);
      const url = safeCheckoutUrl(session.url);
      if (!url) throw new Error('bad checkout url');
      window.location.assign(url);
    } catch (e) {
      setPayError(payLinkErrorMessage(e, 'The payment could not be started.'));
      setPaying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FC] text-[#334B68] font-sans">
      <header className="bg-[#08294A] text-white px-4 py-3 shadow-md">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <Building2 className="w-5 h-5 text-[#00B5A4]" aria-hidden />
          <span className="font-bold text-sm">Vertex Strata · Pay your levy</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        {returnedPaid && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-4 py-3">
            Thank you. Your payment was sent to the payment provider. It can take a few minutes to show against your lot; the amounts below update once it is recorded.
          </p>
        )}

        {!view && !error && (
          <p role="status" className="flex items-center gap-2 text-sm text-[#334B68]">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Loading your levy details…
          </p>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-white px-4 py-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {view && (
          <section className="bg-white rounded-xl border border-[#E5EEF5] shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
            <div className="px-5 py-4 border-b border-[#F0F5FA]">
              <h1 className="text-lg font-bold text-[#102747]">{view.scheme}</h1>
              <p className="text-xs text-[#71849A] mt-0.5">
                Lot {view.lotNumber}
                {view.crn ? ` · Customer reference ${view.crn}` : ''}
              </p>
            </div>

            {view.charges.length === 0 ? (
              <p role="status" className="px-5 py-6 text-sm text-[#102747]">
                Nothing is owing on this lot. Thank you.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5] text-left text-[11px] uppercase tracking-wider text-[#102747]">
                        <th className="py-2 px-3 w-10">
                          <span className="sr-only">Pay</span>
                        </th>
                        <th className="py-2 px-3">Charge</th>
                        <th className="py-2 px-3">Due</th>
                        <th className="py-2 px-3 text-right">Owing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F5FA]">
                      {view.charges.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2 px-3">
                            <input type="checkbox" aria-label={`Pay ${c.description}`} checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                          </td>
                          <td className="py-2 px-3">{c.description}</td>
                          <td className="py-2 px-3 whitespace-nowrap">{dueText(c.dueDate)}</td>
                          <td className="py-2 px-3 text-right">
                            <MoneyText cents={c.outstanding.amountCents} currency={c.outstanding.currency} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-[#E5EEF5] font-bold text-[#102747]">
                        <td />
                        <td className="py-2 px-3" colSpan={2}>
                          Total owing
                        </td>
                        <td className="py-2 px-3 text-right">
                          <MoneyText cents={view.total.amountCents} currency={view.total.currency} />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="px-5 py-4 border-t border-[#F0F5FA] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-sm text-[#102747]">
                    Paying now: <strong><MoneyText cents={selectedCents} currency={currency} /></strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => void pay()}
                    disabled={paying || selectedCents <= 0}
                    className="bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-sm px-4 py-2 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {paying ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CreditCard className="w-4 h-4" aria-hidden />}
                    <span>{paying ? 'Opening the payment page…' : 'Pay now'}</span>
                  </button>
                </div>
                {payError && (
                  <p role="alert" className="px-5 pb-4 text-sm text-rose-700">
                    {payError}
                  </p>
                )}
              </>
            )}
          </section>
        )}

        <p className="text-[11px] text-[#71849A]">
          This page shows only this lot’s charges. If anything looks wrong, contact your strata manager before paying.
        </p>
      </main>
    </div>
  );
};
