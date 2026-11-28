/**
 * Strata staff screens (VX-063) on the real API, ported from PR #16:
 * Receipts (SCR-108), Banking (SCR-109) and Supplier invoices (SCR-111).
 * Schemes, levies and arrears screens live in schemes.tsx and levies-arrears.tsx (PR #24).
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useTenantCurrency } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PaymentBatchesSection } from './payment-batches';
import { PermissionGate, allPages, usePermissions } from './shared';

interface SchemeItem {
  id: string;
  name: string;
  registrationNo: string;
}

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

/** The CSV header the bank import accepts (apps/api/src/strata/finance/bank.service.ts). */
export const STATEMENT_CSV_HEADER = 'Date,Description,Reference,Amount,Balance,Transaction Id';

function useSchemeOptions() {
  const api = useApi();
  return useQuery({
    queryKey: ['strata', 'schemes', 'list'],
    queryFn: async () => {
      return allPages<SchemeItem>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
    },
  });
}

function SchemePicker({ schemes, value, onChange }: { schemes: SchemeItem[]; value: string; onChange: (id: string) => void }) {
  return (
    <select aria-label="Select scheme" className="vx-input" value={value} onChange={(e) => onChange(e.target.value)}>
      {schemes.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name} ({s.registrationNo})
        </option>
      ))}
    </select>
  );
}

function ReceiptsScreen() {
  const currency = useTenantCurrency();
  const api = useApi();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const [lotId, setLotId] = useState('');
  const [amount, setAmount] = useState('100.00');
  const activeId = selected || schemes.data?.[0]?.id || '';

  const lots = useQuery({
    queryKey: ['strata', 'lots', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      return allPages<{ id: string; lotNumber: string; unitLabel?: string | null }>((query) => api.GET('/strata/schemes/{id}/lots', { params: { path: { id: activeId }, query: query as never } }));
    },
  });
  const activeLot = lotId || lots.data?.[0]?.id || '';

  // One Idempotency-Key per receipt being entered (BACKEND_AUDIT M1): a double-click or a retry of the same receipt
  // reuses it, so the API records it once. The user changing the scheme, lot or amount, or a successful save, starts a
  // new one. It changes only in those handlers, never on render, so a click right after loading keeps its key.
  const [receiptKey, setReceiptKey] = useState(() => crypto.randomUUID());
  const newReceipt = () => setReceiptKey(crypto.randomUUID());

  const receipt = useMutation({
    mutationFn: async (e: FormEvent) => {
      e.preventDefault();
      const amountCents = Math.round(Number(amount) * 100);
      const { data, error } = await api.POST('/strata/payments', {
        params: { header: { 'Idempotency-Key': receiptKey } },
        // Received today, in the user's local date (YYYY-MM-DD).
        body: { schemeId: activeId, lotId: activeLot, amount: { amountCents, currency }, method: 'manual', receivedAt: new Date().toLocaleDateString('en-CA') },
      });
      if (error) throw problemOf(error);
      return data;
    },
    onSuccess: newReceipt,
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeId) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Manual receipts</PageTitle>
        <SchemePicker schemes={schemes.data ?? []} value={activeId} onChange={(id) => { setSelected(id); setLotId(''); newReceipt(); }} />
      </div>
      {lots.isPending ? <Skeleton label="Loading lots" /> : lots.isError ? <ErrorState problem={lots.error as never} onRetry={() => void lots.refetch()} /> : lots.data.length === 0 ? (
        <EmptyState title="No lots in this scheme" />
      ) : (
        <form onSubmit={(e) => receipt.mutate(e)} className="max-w-md space-y-4 rounded-md border border-slate-200 bg-white p-4">
          <label className="block text-sm">
            Lot
            <select className="vx-input mt-1 w-full" value={activeLot} onChange={(e) => { setLotId(e.target.value); newReceipt(); }}>
              {lots.data.map((l) => (
                <option key={l.id} value={l.id}>
                  Lot {l.lotNumber}
                  {l.unitLabel ? ` (${l.unitLabel})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Amount ({currency})
            <input required type="number" min="0.01" step="0.01" className="vx-input mt-1 w-full" value={amount} onChange={(e) => { setAmount(e.target.value); newReceipt(); }} />
          </label>
          <button type="submit" className="vx-btn vx-btn-primary" disabled={receipt.isPending}>
            {receipt.isPending ? 'Saving...' : 'Record receipt'}
          </button>
          {receipt.isError && <p role="alert" className="text-xs text-rose-700">{problemOf(receipt.error).detail ?? 'Failed to record receipt'}</p>}
          {receipt.isSuccess && <p role="status" className="text-xs text-emerald-700">Receipt recorded.</p>}
        </form>
      )}
    </div>
  );
}

function BankingScreen() {
  const api = useApi();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const [accountId, setAccountId] = useState('');
  const [csv, setCsv] = useState(`${STATEMENT_CSV_HEADER}\n`);
  const activeId = selected || schemes.data?.[0]?.id || '';

  const accounts = useQuery({
    queryKey: ['strata', 'bank-accounts', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/bank-accounts', { params: { path: { id: activeId } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; bank: string; bsb: string; accountLast4: string }> }).data ?? []);
    },
  });
  const activeAccount = accountId || accounts.data?.[0]?.id || '';

  const importStmt = useMutation({
    mutationFn: async (e: FormEvent) => {
      e.preventDefault();
      const { data, error } = await api.POST('/strata/bank-accounts/{id}/statements', {
        params: { path: { id: activeAccount } },
        body: { format: 'csv', content: csv },
      });
      if (error) throw problemOf(error);
      // The spec does not describe this response body yet (GAP-03); the API returns these counts.
      return data satisfies { lines?: number; matched?: number; suggested?: number; unmatched?: number };
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeId) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Banking & reconciliation</PageTitle>
        <SchemePicker schemes={schemes.data ?? []} value={activeId} onChange={(id) => { setSelected(id); setAccountId(''); }} />
      </div>
      {accounts.isPending ? <Skeleton label="Loading bank accounts" /> : accounts.isError ? <ErrorState problem={accounts.error as never} onRetry={() => void accounts.refetch()} /> : accounts.data.length === 0 ? (
        <EmptyState title="No bank account for this scheme" />
      ) : (
        <form onSubmit={(e) => importStmt.mutate(e)} className="max-w-xl space-y-4 rounded-md border border-slate-200 bg-white p-4">
          <label className="block text-sm">
            Bank account
            <select className="vx-input mt-1 w-full" value={activeAccount} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} {a.bsb} ••••{a.accountLast4}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            CSV statement (header: {STATEMENT_CSV_HEADER})
            <textarea rows={6} className="vx-input mt-1 w-full font-mono text-xs" value={csv} onChange={(e) => setCsv(e.target.value)} />
          </label>
          <button type="submit" className="vx-btn vx-btn-primary" disabled={importStmt.isPending}>
            {importStmt.isPending ? 'Importing...' : 'Import CSV statement'}
          </button>
          {importStmt.isError && <p role="alert" className="text-xs text-rose-700">{problemOf(importStmt.error).detail ?? 'Import failed'}</p>}
          {importStmt.isSuccess && (
            <p role="status" className="text-xs text-emerald-700">
              Imported {importStmt.data.lines ?? 0} lines: {importStmt.data.matched ?? 0} matched, {importStmt.data.suggested ?? 0} suggested, {importStmt.data.unmatched ?? 0} unmatched.
            </p>
          )}
        </form>
      )}
    </div>
  );
}

function InvoicesScreen() {
  const currency = useTenantCurrency();
  const perms = usePermissions();
  const api = useApi();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const activeId = selected || schemes.data?.[0]?.id || '';

  const invoices = useQuery({
    queryKey: ['strata', 'invoices', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/invoices', { params: { path: { id: activeId } } });
      if (error || !data) throw problemOf(error);
      return ((data as { items?: Array<{ id: string; invoiceNo: string; invoiceDate: string; amountCents: number; status: string }> }).items ?? []);
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeId) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Supplier invoices</PageTitle>
        <SchemePicker schemes={schemes.data ?? []} value={activeId} onChange={setSelected} />
      </div>
      {invoices.isPending ? <Skeleton label="Loading invoices" /> : invoices.isError ? <ErrorState problem={invoices.error as never} onRetry={() => void invoices.refetch()} /> : (
        <div className="vx-card p-5">
          {invoices.data.length === 0 ? (
            <EmptyState title="No supplier invoices" />
          ) : (
            <table className="vx-table">
              <thead>
                <tr>
                  <th className="py-2">Invoice #</th>
                  <th className="py-2">Date</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {invoices.data.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2">{i.invoiceNo}</td>
                    <td className="py-2">{i.invoiceDate}</td>
                    <td className="py-2">{i.status}</td>
                    <td className="py-2 text-right">{formatMoney(i.amountCents, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {perms.has('strata.payment_batch.submit') && invoices.data ? <PaymentBatchesSection invoices={invoices.data} currency={currency} /> : null}
    </div>
  );
}

// Each screen is shown only with its menu permission (the API enforces the same permissions server-side).
export const ReceiptsPage = () => (
  <PermissionGate anyOf={['strata.payment.create']}>
    <ReceiptsScreen />
  </PermissionGate>
);
export const BankingPage = () => (
  <PermissionGate anyOf={['strata.bank.reconcile']}>
    <BankingScreen />
  </PermissionGate>
);
export const InvoicesPage = () => (
  <PermissionGate anyOf={['strata.invoice.code']}>
    <InvoicesScreen />
  </PermissionGate>
);