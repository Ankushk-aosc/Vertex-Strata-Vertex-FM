/**
 * Strata ledger screen (VX-063, SCR-11x): the scheme trial balance (RPT-ST-04) and a lot's ledger with running
 * balance, read from the real API (apps/api/src/strata/ledger). UI only: posting journals is not built here yet.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useQuery, useTenantCurrency } from '@vertex/web-platform';
import { useState } from 'react';
import { PermissionGate, SchemeSelector, problemOf, allPages, useRoleNames } from './shared';

/**
 * Roles whose strata.ledger.read is not staff access: the committee's "scheme summary" and the owner's own lots
 * (RBAC.md, BR-ST-20). The API returns 404 for another lot's ledger to them (QA-D13), so the lot ledger panel is for
 * users holding any other role; owners read their own lot in the owner portal.
 */
const NO_LOT_LEDGER_ROLES = new Set(['committee_member', 'owner', 'occupier']);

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
  const currency = useTenantCurrency();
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
    <section aria-labelledby="tb-heading" className="vx-card space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tb-heading" className="text-base font-semibold text-heading">
          Trial balance
        </h2>
        <label className="inline-flex items-center gap-2 text-sm">
          As at
          <input type="date" className="vx-input" value={asAt} onChange={(e) => setAsAt(e.target.value)} />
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
          <table className="vx-table">
            <thead>
              <tr>
                <th className={cell}>Code</th>
                <th className={cell}>Account</th>
                <th className={cell}>Type</th>
                <th className={num}>Debit</th>
                <th className={num}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {tb.data.accounts.map((a) => (
                <tr key={a.code}>
                  <td className={cell}>{a.code}</td>
                  <td className={cell}>{a.name}</td>
                  <td className={cell}>{a.type}</td>
                  <td className={num}>{a.debitCents ? formatMoney(a.debitCents, currency) : ''}</td>
                  <td className={num}>{a.creditCents ? formatMoney(a.creditCents, currency) : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td className={cell} colSpan={3}>
                  Total
                </td>
                <td className={num}>{formatMoney(tb.data.totalDebitCents, currency)}</td>
                <td className={num}>{formatMoney(tb.data.totalCreditCents, currency)}</td>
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
      return allPages<{ id: string; lotNumber: string; unitLabel?: string | null }>((query) => api.GET('/strata/schemes/{id}/lots', { params: { path: { id: schemeId }, query: query as never } }));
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
    <section aria-labelledby="lot-ledger-heading" className="vx-card space-y-3 p-5">
      <h2 id="lot-ledger-heading" className="text-base font-semibold text-heading">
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
              <select className="vx-input" value={activeLot} onChange={(e) => setLotId(e.target.value)}>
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
              <input type="date" className="vx-input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="inline-flex items-center gap-2">
              To
              <input type="date" className="vx-input" value={to} onChange={(e) => setTo(e.target.value)} />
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
                <table className="vx-table">
                  <thead>
                    <tr>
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
                      <tr key={`${l.date}-${i}`}>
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
  const roles = useRoleNames();
  const lotLedgers = [...roles].some((r) => !NO_LOT_LEDGER_ROLES.has(r));
  const [schemeId, setSchemeId] = useState('');
  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      return allPages<{ id: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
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
      {lotLedgers ? (
        <LotLedgerPanel key={`lot-${activeScheme}`} schemeId={activeScheme} />
      ) : (
        <p className="vx-card p-5 text-sm">Individual lot ledgers are kept by the strata manager. The committee sees the scheme&apos;s financial summary; owners see their own lot in the owner portal.</p>
      )}
    </div>
  );
}

// Both views need strata.ledger.read (the API enforces it). Journal posting (strata.journal.post) has no UI yet.
export const LedgerPage = () => (
  <PermissionGate anyOf={['strata.ledger.read']}>
    <LedgerScreen />
  </PermissionGate>
);
