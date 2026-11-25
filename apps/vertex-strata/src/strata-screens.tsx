/**
 * Strata staff screens (VX-063) wired to real API endpoints:
 * Schemes & lots (SCR-102/103), Levies & budgets (SCR-106/107), Receipts (SCR-108),
 * Banking (SCR-109), Arrears (SCR-110), Invoices (SCR-111).
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';

interface SchemeItem {
  id: string;
  name: string;
  registrationNo: string;
  jurisdiction: string;
  levyFrequency: string;
}

const problemOf = (e: unknown) => (e && typeof e === 'object' ? (e as { detail?: string; title?: string; code?: string }) : { detail: String(e) });

function useSchemeOptions() {
  const api = useApi();
  return useQuery({
    queryKey: ['strata', 'schemes', 'list'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: SchemeItem[] }).data ?? []) as SchemeItem[];
    },
  });
}

function SchemePicker({ schemes, value, onChange }: { schemes: SchemeItem[]; value: string; onChange: (id: string) => void }) {
  return (
    <select aria-label="Select scheme" className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
      {schemes.map((s) => (
        <option key={s.id} value={s.id}>{s.name} ({s.registrationNo})</option>
      ))}
    </select>
  );
}

export function SchemesPage() {
  const api = useApi();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const activeId = selected || schemes.data?.[0]?.id || '';

  const lots = useQuery({
    queryKey: ['strata', 'lots', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/lots', { params: { path: { id: activeId } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; lotNumber: string; unitLabel?: string | null; entitlement: number; crn: string }> }).data ?? []);
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Schemes</PageTitle>
        {schemes.data?.length ? <SchemePicker schemes={schemes.data} value={activeId} onChange={setSelected} /> : null}
      </div>
      {!schemes.data?.length ? (
        <EmptyState title="No schemes yet" help="Create a scheme via the API or seed data." />
      ) : lots.isPending ? (
        <Skeleton label="Loading lots" />
      ) : lots.isError ? (
        <ErrorState problem={lots.error as never} onRetry={() => void lots.refetch()} />
      ) : (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Lots ({lots.data.length})</h2>
          {lots.data.length === 0 ? (
            <EmptyState title="No lots in scheme" />
          ) : (
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Lot</th><th className="py-2">Unit</th><th className="py-2">Entitlement</th><th className="py-2">CRN</th></tr></thead>
              <tbody>
                {lots.data.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100"><td className="py-2">{l.lotNumber}</td><td className="py-2">{l.unitLabel ?? '—'}</td><td className="py-2">{l.entitlement}</td><td className="py-2 font-mono text-xs">{l.crn}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export function LeviesPage() {
  const api = useApi();
  const qc = useQueryClient();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const [dueDate, setDueDate] = useState('2026-07-01');
  const activeId = selected || schemes.data?.[0]?.id || '';

  const budgets = useQuery({
    queryKey: ['strata', 'budgets', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/budgets', { params: { path: { id: activeId } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string; fiscalYear: number; status: string }> }).data ?? []);
    },
  });

  const runLevy = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/strata/schemes/{id}/levy-runs', {
        params: { path: { id: activeId }, header: { 'Idempotency-Key': crypto.randomUUID() } },
        body: { periodDueDate: dueDate },
      });
      if (error) throw problemOf(error);
      return data;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['strata', 'budgets', activeId] }),
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeId) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Levies & budgets</PageTitle>
        <SchemePicker schemes={schemes.data ?? []} value={activeId} onChange={setSelected} />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white p-4">
        <label className="text-sm text-slate-700">Period due date: <input type="date" className="ml-2 rounded border border-slate-300 px-2 py-1" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label>
        <button type="button" className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50" disabled={runLevy.isPending} onClick={() => runLevy.mutate()}>
          {runLevy.isPending ? 'Issuing...' : 'Issue levy run'}
        </button>
        {runLevy.isError && <span className="text-xs text-rose-700">{problemOf(runLevy.error).detail ?? 'Could not run levies'}</span>}
        {runLevy.isSuccess && <span className="text-xs text-emerald-700">Levy run completed.</span>}
      </div>
      {budgets.isPending ? <Skeleton label="Loading budgets" /> : budgets.isError ? <ErrorState problem={budgets.error as never} onRetry={() => void budgets.refetch()} /> : (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Budgets</h2>
          {budgets.data.length === 0 ? <EmptyState title="No budgets yet" /> : (
            <ul className="space-y-2 text-sm">
              {budgets.data.map((b) => <li key={b.id} className="flex justify-between border-b border-slate-100 pb-2"><span>FY {b.fiscalYear}</span><span className="font-medium">{b.status}</span></li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function ReceiptsPage() {
  const api = useApi();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const [lotId, setLotId] = useState('');
  const [amountCents, setAmountCents] = useState('10000');
  const activeId = selected || schemes.data?.[0]?.id || '';

  const receipt = useMutation({
    mutationFn: async (e: FormEvent) => {
      e.preventDefault();
      const { data, error } = await api.POST('/strata/payments', {
        params: { header: { 'Idempotency-Key': crypto.randomUUID() } },
        body: { schemeId: activeId, lotId, amount: { amountCents: Number(amountCents), currency: 'AUD' }, method: 'manual', receivedAt: new Date().toISOString().slice(0, 10) },
      });
      if (error) throw problemOf(error);
      return data;
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeId) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Manual receipts</PageTitle>
        <SchemePicker schemes={schemes.data ?? []} value={activeId} onChange={setSelected} />
      </div>
      <form onSubmit={(e) => receipt.mutate(e)} className="max-w-md space-y-4 rounded-md border border-slate-200 bg-white p-4">
        <label className="block text-sm">Lot ID <input required className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm" value={lotId} onChange={(e) => setLotId(e.target.value)} placeholder="Lot UUID" /></label>
        <label className="block text-sm">Amount (cents) <input required type="number" min={1} className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm" value={amountCents} onChange={(e) => setAmountCents(e.target.value)} /></label>
        <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white" disabled={receipt.isPending}>{receipt.isPending ? 'Saving...' : 'Record receipt'}</button>
        {receipt.isError && <p className="text-xs text-rose-700">{problemOf(receipt.error).detail ?? 'Failed to record receipt'}</p>}
        {receipt.isSuccess && <p className="text-xs text-emerald-700">Receipt recorded.</p>}
      </form>
    </div>
  );
}

export function BankingPage() {
  const api = useApi();
  const [accountId, setAccountId] = useState('');
  const [csv, setCsv] = useState('date,amount,description,reference\n2026-11-25,500.00,Levy Payment,1001');

  const importStmt = useMutation({
    mutationFn: async (e: FormEvent) => {
      e.preventDefault();
      const { data, error } = await api.POST('/strata/bank-accounts/{id}/statements', {
        params: { path: { id: accountId } },
        body: { format: 'csv_generic', content: csv },
      });
      if (error) throw problemOf(error);
      return data;
    },
  });

  return (
    <div className="space-y-6">
      <PageTitle>Banking & reconciliation</PageTitle>
      <form onSubmit={(e) => importStmt.mutate(e)} className="max-w-xl space-y-4 rounded-md border border-slate-200 bg-white p-4">
        <label className="block text-sm">Bank Account ID <input required className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm" value={accountId} onChange={(e) => setAccountId(e.target.value)} placeholder="Bank account UUID" /></label>
        <label className="block text-sm">CSV Statement <textarea rows={4} className="mt-1 w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs" value={csv} onChange={(e) => setCsv(e.target.value)} /></label>
        <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white" disabled={importStmt.isPending}>{importStmt.isPending ? 'Importing...' : 'Import CSV statement'}</button>
        {importStmt.isError && <p className="text-xs text-rose-700">{problemOf(importStmt.error).detail ?? 'Import failed'}</p>}
        {importStmt.isSuccess && <p className="text-xs text-emerald-700">Statement imported and auto-matched.</p>}
      </form>
    </div>
  );
}

export function ArrearsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const schemes = useSchemeOptions();
  const [selected, setSelected] = useState('');
  const activeId = selected || schemes.data?.[0]?.id || '';

  const cases = useQuery({
    queryKey: ['strata', 'arrears-cases', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/arrears-cases', { params: { path: { id: activeId } } });
      if (error || !data) throw problemOf(error);
      return ((data as { items?: Array<{ id: string; lotNumber: string; level: number; status: string; balanceCents: number }> }).items ?? []);
    },
  });

  const evaluate = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/strata/schemes/{id}/arrears/evaluate', { params: { path: { id: activeId } } });
      if (error) throw problemOf(error);
      return data;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['strata', 'arrears-cases', activeId] }),
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!activeId) return <EmptyState title="No schemes available" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Arrears console</PageTitle>
        <div className="flex items-center gap-2">
          <SchemePicker schemes={schemes.data ?? []} value={activeId} onChange={setSelected} />
          <button type="button" className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white" onClick={() => evaluate.mutate()} disabled={evaluate.isPending}>
            {evaluate.isPending ? 'Evaluating...' : 'Evaluate arrears'}
          </button>
        </div>
      </div>
      {cases.isPending ? <Skeleton label="Loading arrears cases" /> : cases.isError ? <ErrorState problem={cases.error as never} onRetry={() => void cases.refetch()} /> : (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          {cases.data.length === 0 ? <EmptyState title="No arrears cases" /> : (
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Lot</th><th className="py-2">Level</th><th className="py-2">Status</th><th className="py-2 text-right">Balance</th></tr></thead>
              <tbody>
                {cases.data.map((c) => <tr key={c.id} className="border-b border-slate-100"><td className="py-2">{c.lotNumber}</td><td className="py-2">L{c.level}</td><td className="py-2">{c.status}</td><td className="py-2 text-right">{formatMoney(c.balanceCents, 'AUD')}</td></tr>)}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export function InvoicesPage() {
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
        <div className="rounded-md border border-slate-200 bg-white p-4">
          {invoices.data.length === 0 ? <EmptyState title="No supplier invoices" /> : (
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Invoice #</th><th className="py-2">Date</th><th className="py-2">Status</th><th className="py-2 text-right">Amount</th></tr></thead>
              <tbody>
                {invoices.data.map((i) => <tr key={i.id} className="border-b border-slate-100"><td className="py-2">{i.invoiceNo}</td><td className="py-2">{i.invoiceDate}</td><td className="py-2">{i.status}</td><td className="py-2 text-right">{formatMoney(i.amountCents, 'AUD')}</td></tr>)}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
