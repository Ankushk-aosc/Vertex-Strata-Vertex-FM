/**
 * Strata ledger screen (VX-063, SCR-11x): the scheme trial balance (RPT-ST-04) and a lot's ledger with running
 * balance, read from the real API (apps/api/src/strata/ledger). UI only: posting journals is not built here yet.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useQuery } from '@vertex/web-platform';
import { useState } from 'react';
import { PermissionGate, SchemeSelector, problemOf } from './shared';

interface TrialBalance {
  accounts: Array<{ code: string; name: string; type: string; debitCents: number; creditCents: number }>;
  totalDebitCents: number;
  totalCreditCents: number;
  balanced: boolean;
}
interface Money {
  amountCents: number;
  currency: string;
}
interface LotLedger {
  openingBalance: Money;
  closingBalance: Money;
  lines: Array<{ date: string; type: string; fund: string | null; description: string; debit: Money; credit: Money; runningBalance: Money }>;
}

const money = (m: Money) => formatMoney(m.amountCents, m.currency);
const cell = 'py-2 pr-3';
const num = 'py-2 text-right tabular-nums';

function TrialBalancePanel({ schemeId }: { schemeId: string }) {
  const api = useApi();
  const [asAt, setAsAt] = useState('');
  const tb = useQuery({
    queryKey: ['strata', 'trial-balance', schemeId, asAt],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/trial-balance', { params: { path: { id: schemeId }, query: asAt ? { asAt } : {} } });
      if (error || !data) throw problemOf(error);
      return data as TrialBalance;
    },
  });

  return (
    <section aria-labelledby="tb-heading" className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tb-heading" className="text-base font-semibold">
          Trial balance
        </h2>
        <label className="inline-flex items-center gap-2 text-sm">
          As at
          <input type="date" className="rounded border border-slate-300 px-2 py-1 text-sm" value={asAt} onChange={(e) => setAsAt(e.target.value)} />
        </label>
      </div>
      {tb.isPending ? (
        <Skeleton label="Loading trial balance" />
      ) : tb.isError ? (
        <ErrorState problem={problemOf(tb.error)} onRetry={() => void tb.refetch()} />
      ) : tb.data.accounts.length === 0 ? (
        <EmptyState title="No accounts in this scheme" />
      ) : (
        <>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className={cell}>Code</th>
                <th className={cell}>Account</th>
                <th className={cell}>Type</th>
                <th className={num}>Debit</th>
                <th className={num}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {tb.data.accounts.map((a) => (
                <tr key={a.code} className="border-b border-slate-100">
                  <td className={cell}>{a.code}</td>
                  <td className={cell}>{a.name}</td>
                  <td className={cell}>{a.type}</td>
                  <td className={num}>{a.debitCents ? formatMoney(a.debitCents, 'AUD') : ''}</td>
                  <td className={num}>{a.creditCents ? formatMoney(a.creditCents, 'AUD') : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td className={cell} colSpan={3}>
                  Total
                </td>
                <td className={num}>{formatMoney(tb.data.totalDebitCents, 'AUD')}</td>
                <td className={num}>{formatMoney(tb.data.totalCreditCents, 'AUD')}</td>
              </tr>
            </tfoot>
          </table>
          <p className={tb.data.balanced ? 'text-xs text-emerald-700' : 'text-xs font-medium text-rose-700'}>{tb.data.balanced ? 'Balanced: debits equal credits.' : 'Out of balance: debits and credits differ.'}</p>
        </>
      )}
    </section>
  );
}

function LotLedgerPanel({ schemeId }: { schemeId: string }) {
  const api = useApi();
  const [lotId, setLotId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const lots = useQuery({
    queryKey: ['strata', 'lots', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/lots', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return (data as { data?: Array<{ id: string; lotNumber: string; unitLabel?: string | null }> }).data ?? [];
    },
  });
  const activeLot = lotId || lots.data?.[0]?.id || '';
  const ledger = useQuery({
    queryKey: ['strata', 'lot-ledger', activeLot, from, to],
    enabled: Boolean(activeLot),
    queryFn: async () => {
      const query: { from?: string; to?: string } = {};
      if (from) query.from = from;
      if (to) query.to = to;
      const { data, error } = await api.GET('/strata/lots/{id}/ledger', { params: { path: { id: activeLot }, query } });
      if (error || !data) throw problemOf(error);
      return data as LotLedger;
    },
  });

  return (
    <section aria-labelledby="lot-ledger-heading" className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
      <h2 id="lot-ledger-heading" className="text-base font-semibold">
        Lot ledger
      </h2>
      {lots.isPending ? (
        <Skeleton label="Loading lots" />
      ) : lots.isError ? (
        <ErrorState problem={problemOf(lots.error)} onRetry={() => void lots.refetch()} />
      ) : lots.data.length === 0 ? (
        <EmptyState title="No lots in this scheme" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex items-center gap-2">
              Lot
              <select className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={activeLot} onChange={(e) => setLotId(e.target.value)}>
                {lots.data.map((l) => (
                  <option key={l.id} value={l.id}>
                    Lot {l.lotNumber}
                    {l.unitLabel ? ` (${l.unitLabel})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-2">
              From
              <input type="date" className="rounded border border-slate-300 px-2 py-1 text-sm" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="inline-flex items-center gap-2">
              To
              <input type="date" className="rounded border border-slate-300 px-2 py-1 text-sm" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          {ledger.isPending ? (
            <Skeleton label="Loading lot ledger" />
          ) : ledger.isError ? (
            <ErrorState problem={problemOf(ledger.error)} onRetry={() => void ledger.refetch()} />
          ) : (
            <>
              <p className="text-sm">Opening balance: {money(ledger.data.openingBalance)}</p>
              {ledger.data.lines.length === 0 ? (
                <EmptyState title="No ledger lines in this period" />
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className={cell}>Date</th>
                      <th className={cell}>Type</th>
                      <th className={cell}>Fund</th>
                      <th className={cell}>Description</th>
                      <th className={num}>Debit</th>
                      <th className={num}>Credit</th>
                      <th className={num}>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.data.lines.map((l, i) => (
                      <tr key={`${l.date}-${i}`} className="border-b border-slate-100">
                        <td className={cell}>{l.date}</td>
                        <td className={cell}>{l.type}</td>
                        <td className={cell}>{l.fund ?? ''}</td>
                        <td className={cell}>{l.description}</td>
                        <td className={num}>{l.debit.amountCents ? money(l.debit) : ''}</td>
                        <td className={num}>{l.credit.amountCents ? money(l.credit) : ''}</td>
                        <td className={num}>{money(l.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-sm font-medium">Closing balance: {money(ledger.data.closingBalance)}</p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function LedgerScreen() {
  const api = useApi();
  const [schemeId, setSchemeId] = useState('');
  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string }> }).data ?? []) as Array<{ id: string }>;
    },
  });
  const activeScheme = schemeId || schemes.data?.[0]?.id || '';

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={problemOf(schemes.error)} onRetry={() => void schemes.refetch()} />;
  if (!activeScheme) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Ledger</PageTitle>
        <SchemeSelector schemeId={activeScheme} onSelect={setSchemeId} />
      </div>
      <TrialBalancePanel key={`tb-${activeScheme}`} schemeId={activeScheme} />
      <LotLedgerPanel key={`lot-${activeScheme}`} schemeId={activeScheme} />
    </div>
  );
}

// Both views need strata.ledger.read (the API enforces it). Journal posting (strata.journal.post) has no UI yet.
export const LedgerPage = () => (
  <PermissionGate anyOf={['strata.ledger.read']}>
    <LedgerScreen />
  </PermissionGate>
);
