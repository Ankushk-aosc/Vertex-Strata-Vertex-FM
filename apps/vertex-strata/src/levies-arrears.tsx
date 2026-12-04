/**
 * Strata Levies (Budgets, Levy Schedules, Levy Runs) & Arrears (Cases, Evaluate, Hold/Release, Refer) screens (VX-063).
 */
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  MoneyText,
  PageTitle,
  Skeleton,
  StatusBadge,
} from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient, useTenantCurrency } from '@vertex/web-platform';
import { useState } from 'react';
import { PermissionGate, SchemeSelector, problemOf, usePermissions, allPages } from './shared';

/** GET /strata/schemes/{id}/budgets item (finance.service.ts budgetDto). */
interface BudgetRow {
  id: string;
  fiscalYear: number;
  status: string;
  totals?: { admin?: { amountCents: number }; capital_works?: { amountCents: number } };
}

/** GET /strata/schemes/{id}/levy-schedules item (finance.service.ts schedules): one schedule, many instalments. */
interface LevySchedule {
  id: string;
  budgetId: string;
  type: string;
  status: string;
  instalments: Array<{ instalment: number; dueDate: string; fund: string; total: { amountCents: number } }>;
}

/** One table row: an instalment of a schedule. */
interface LevyScheduleRow {
  key: string;
  instalment: number;
  dueDate: string;
  fund: string;
  totalCents: number;
}

/** GET /strata/schemes/{id}/arrears-cases item (arrears.service.ts listCases). */
interface ArrearsCaseRow {
  id: string;
  lotId: string;
  lotNumber?: string;
  unitLabel?: string | null;
  level: number;
  status: string;
  holdReason?: string | null;
  balanceCents: number;
}

export function LeviesPage() {
  const currency = useTenantCurrency();
  const api = useApi();
  const qc = useQueryClient();
  const perms = usePermissions();
  const [schemeId, setSchemeId] = useState('');
  const [actionErr, setActionErr] = useState<string>();
  const [dueDate, setDueDate] = useState('2026-07-01');
  const [confirmRun, setConfirmRun] = useState(false);
  // Levy schedules are read under strata.ledger.read (finance.controller.ts); without it the panel says so.
  const canReadSchedules = usePermissions().has('strata.ledger.read');

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      return allPages<{ id: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
    },
  });

  const activeScheme = schemeId || schemes.data?.[0]?.id || '';

  const budgets = useQuery({
    queryKey: ['strata', 'budgets', activeScheme],
    enabled: Boolean(activeScheme && perms.has('strata.budget.edit')),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/budgets', { params: { path: { id: activeScheme } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: BudgetRow[] }).data ?? []) as BudgetRow[];
    },
  });

  const schedules = useQuery({
    queryKey: ['strata', 'levy-schedules', activeScheme],
    enabled: Boolean(activeScheme) && canReadSchedules,
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/levy-schedules', { params: { path: { id: activeScheme } } });
      if (error || !data) throw problemOf(error);
      const schedules = ((data as { data?: LevySchedule[] }).data ?? []) as LevySchedule[];
      return schedules.flatMap((s) =>
        (s.instalments ?? []).map(
          (i): LevyScheduleRow => ({ key: `${s.id}-${i.instalment}-${i.fund}`, instalment: i.instalment, dueDate: i.dueDate, fund: i.fund, totalCents: i.total.amountCents }),
        ),
      );
    },
  });

  // Budget lines post to expense accounts of the scheme's own chart (audit: the form posted 5000, which is not in the
  // chart, and 5100, which is Insurance, so every budget failed with UNKNOWN_ACCOUNT).
  const expenseAccounts = useQuery({
    queryKey: ['strata', 'gl-accounts', activeScheme],
    enabled: Boolean(activeScheme) && perms.has('strata.budget.edit'),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/gl-accounts', { params: { path: { id: activeScheme } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ code: string; name: string; type: string }> }).data ?? []).filter((a) => a.type === 'expense');
    },
  });

  const createBudget = useMutation({
    mutationFn: async (f: FormData) => {
      setActionErr(undefined);
      const adminCents = Math.round(Number(f.get('adminDollars') || 0) * 100);
      const capitalCents = Math.round(Number(f.get('capitalDollars') || 0) * 100);
      const { error } = await api.POST('/strata/schemes/{id}/budgets', {
        params: { path: { id: activeScheme } },
        body: {
          fiscalYear: Number(f.get('fiscalYear')),
          lines: [
            { fund: 'admin', accountCode: String(f.get('adminAccount')), amountCents: adminCents },
            { fund: 'capital_works', accountCode: String(f.get('capitalAccount')), amountCents: capitalCents },
          ],
        },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'budgets', activeScheme] });
    },
    onError: (e) => setActionErr(problemOf(e).detail ?? 'Could not create budget'),
  });

  const proposeBudget = useMutation({
    mutationFn: async (budgetId: string) => {
      setActionErr(undefined);
      const { error } = await api.POST('/strata/budgets/{id}/propose', { params: { path: { id: budgetId } } });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'budgets', activeScheme] });
    },
    onError: (e) => setActionErr(problemOf(e).detail ?? 'Could not propose budget'),
  });

  const approveBudget = useMutation({
    mutationFn: async (budgetId: string) => {
      setActionErr(undefined);
      const { error } = await api.POST('/strata/budgets/{id}/approve', {
        params: { path: { id: budgetId } },
        body: {},
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'budgets', activeScheme] });
      await qc.invalidateQueries({ queryKey: ['strata', 'levy-schedules', activeScheme] });
    },
    onError: (e) => setActionErr(problemOf(e).detail ?? 'Could not approve budget'),
  });

  const issueLevyRun = useMutation({
    mutationFn: async () => {
      setActionErr(undefined);
      // No Idempotency-Key: a run is unique per scheme and due date, so a repeat returns the existing run (200).
      const { error } = await api.POST('/strata/schemes/{id}/levy-runs', {
        params: { path: { id: activeScheme } },
        body: { periodDueDate: dueDate },
      });
      if (error) throw problemOf(error);
      setConfirmRun(false);
      await qc.invalidateQueries({ queryKey: ['strata', 'levy-schedules', activeScheme] });
    },
    onError: (e) => {
      setConfirmRun(false);
      setActionErr(problemOf(e).detail ?? 'Could not issue levy run');
    },
  });

  return (
    <PermissionGate anyOf={['strata.levy.issue', 'strata.budget.edit']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTitle>Budgets & levies</PageTitle>
          <SchemeSelector schemeId={activeScheme} onSelect={setSchemeId} />
        </div>

        {actionErr && (
          <p role="alert" className="vx-alert-error">
            {actionErr}
          </p>
        )}

        {!activeScheme ? (
          <EmptyState title="No schemes available" help="Create a scheme first to configure budgets and issue levies." />
        ) : (
          <>
            {perms.has('strata.budget.edit') && (
              <section className="space-y-3">
                <h2 className="text-lg font-semibold text-heading">Budgets</h2>
                {budgets.isPending ? (
                  <Skeleton label="Loading budgets" />
                ) : budgets.isError ? (
                  <ErrorState problem={problemOf(budgets.error)} onRetry={() => void budgets.refetch()} />
                ) : budgets.data.length === 0 ? (
                  <EmptyState title="No budgets for this scheme" help="Create a draft budget below." />
                ) : (
                  <div className="vx-table-wrap">
                    <table className="vx-table">
                      <thead>
                        <tr>
                          <th className="px-4 py-2">Fiscal Year</th>
                          <th className="px-4 py-2">Status</th>
                          <th className="px-4 py-2 text-right">Admin</th>
                          <th className="px-4 py-2 text-right">Capital Works</th>
                          <th className="px-4 py-2">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {budgets.data.map((b) => (
                          <tr key={b.id}>
                            <td className="px-4 py-2 font-medium">FY {b.fiscalYear}</td>
                            <td className="px-4 py-2"><StatusBadge status={b.status} /></td>
                            <td className="px-4 py-2 text-right"><MoneyText cents={b.totals?.admin?.amountCents ?? 0} currency={currency} /></td>
                            <td className="px-4 py-2 text-right"><MoneyText cents={b.totals?.capital_works?.amountCents ?? 0} currency={currency} /></td>
                            <td className="px-4 py-2 flex gap-2">
                              {b.status === 'draft' && (
                                <button
                                  type="button"
                                  onClick={() => proposeBudget.mutate(b.id)}
                                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                                >
                                  Propose
                                </button>
                              )}
                              {b.status === 'proposed' && perms.has('strata.budget.approve') && (
                                <button
                                  type="button"
                                  onClick={() => approveBudget.mutate(b.id)}
                                  className="rounded bg-slate-900 px-2 py-1 text-xs text-white"
                                >
                                  Approve
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <form onSubmit={(e) => { e.preventDefault(); createBudget.mutate(new FormData(e.currentTarget)); }} className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 bg-white p-4">
                  <div className="w-full text-sm font-medium">New draft budget</div>
                  <label className="text-sm">
                    Fiscal year
                    <input name="fiscalYear" type="number" defaultValue={2026} required className="vx-input mt-1 block w-28" />
                  </label>
                  {expenseAccounts.isError && (
                    <p role="alert" className="w-full text-sm text-error">
                      The scheme&apos;s chart of accounts could not be loaded: {problemOf(expenseAccounts.error).detail ?? 'you may not have access to it'}.
                    </p>
                  )}
                  <label className="text-sm">
                    Admin fund account
                    <select name="adminAccount" required className="vx-input mt-1 block w-52" disabled={!expenseAccounts.data?.length}>
                      {expenseAccounts.data?.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    Admin fund ($)
                    <input name="adminDollars" type="number" min={0} step="0.01" defaultValue={10000} required className="vx-input mt-1 block w-32" />
                  </label>
                  <label className="text-sm">
                    Capital works account
                    <select name="capitalAccount" required className="vx-input mt-1 block w-52" disabled={!expenseAccounts.data?.length}>
                      {expenseAccounts.data?.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    Capital works ($)
                    <input name="capitalDollars" type="number" min={0} step="0.01" defaultValue={5000} required className="vx-input mt-1 block w-32" />
                  </label>
                  <button type="submit" disabled={createBudget.isPending || !expenseAccounts.data?.length} className="vx-btn vx-btn-primary">
                    Create budget
                  </button>
                </form>
              </section>
            )}

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-heading">Levy schedule & runs</h2>
                {perms.has('strata.levy.issue') && (
                  <div className="flex items-center gap-2">
                    <label className="text-sm">
                      Due date{' '}
                      <input
                        aria-label="Levy due date"
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-sm"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setConfirmRun(true)}
                      className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                    >
                      Issue levy run
                    </button>
                  </div>
                )}
              </div>

              {!canReadSchedules ? (
                <p className="text-sm text-muted">You need ledger access to see levy schedules.</p>
              ) : schedules.isPending ? (
                <Skeleton label="Loading levy schedules" />
              ) : schedules.isError ? (
                <ErrorState problem={problemOf(schedules.error)} onRetry={() => void schedules.refetch()} />
              ) : schedules.data.length === 0 ? (
                <EmptyState title="No levy schedules yet" help="Approve a budget to generate levy instalments." />
              ) : (
                <div className="vx-table-wrap">
                  <table className="vx-table">
                    <thead>
                      <tr>
                        <th className="px-4 py-2">Instalment</th>
                        <th className="px-4 py-2">Due Date</th>
                        <th className="px-4 py-2">Fund</th>
                        <th className="px-4 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {schedules.data.map((s) => (
                        <tr key={s.key}>
                          <td className="px-4 py-2 font-medium">#{s.instalment}</td>
                          <td className="px-4 py-2">{s.dueDate}</td>
                          <td className="px-4 py-2">{s.fund === 'capital_works' ? 'Capital works' : s.fund === 'admin' ? 'Admin' : s.fund}</td>
                          <td className="px-4 py-2 text-right"><MoneyText cents={s.totalCents} currency={currency} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        <ConfirmDialog
          open={confirmRun}
          title="Issue levy run"
          description={`Issue levy notices and post receivable charges for due date ${dueDate}?`}
          confirmLabel="Issue levies"
          onConfirm={() => issueLevyRun.mutate()}
          onCancel={() => setConfirmRun(false)}
        />
      </div>
    </PermissionGate>
  );
}

export function ArrearsPage() {
  const currency = useTenantCurrency();
  const api = useApi();
  const qc = useQueryClient();
  const perms = usePermissions();
  const [schemeId, setSchemeId] = useState('');
  const [err, setErr] = useState<string>();
  const [referCaseId, setReferCaseId] = useState<string | null>(null);
  // One Idempotency-Key per referral dialog: a double-click or retry of the same referral refers the debt once.
  const [referKey, setReferKey] = useState(() => crypto.randomUUID());

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      return allPages<{ id: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
    },
  });

  const activeScheme = schemeId || schemes.data?.[0]?.id || '';

  const cases = useQuery({
    queryKey: ['strata', 'arrears-cases', activeScheme],
    enabled: Boolean(activeScheme),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/arrears-cases', { params: { path: { id: activeScheme } } });
      if (error || !data) throw problemOf(error);
      return ((data as { items?: ArrearsCaseRow[] }).items ?? []) as ArrearsCaseRow[];
    },
  });

  const evaluate = useMutation({
    mutationFn: async () => {
      setErr(undefined);
      const { error } = await api.POST('/strata/schemes/{id}/arrears/evaluate', { params: { path: { id: activeScheme } } });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'arrears-cases', activeScheme] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not evaluate arrears'),
  });

  const holdCase = useMutation({
    mutationFn: async (caseId: string) => {
      setErr(undefined);
      const { error } = await api.POST('/strata/arrears-cases/{id}/hold', {
        params: { path: { id: caseId } },
        body: { reason: 'Held by strata manager' },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'arrears-cases', activeScheme] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not hold case'),
  });

  const releaseCase = useMutation({
    mutationFn: async (caseId: string) => {
      setErr(undefined);
      const { error } = await api.POST('/strata/arrears-cases/{id}/release', { params: { path: { id: caseId } } });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'arrears-cases', activeScheme] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not release hold'),
  });

  const referCase = useMutation({
    mutationFn: async (caseId: string) => {
      setErr(undefined);
      const { error } = await api.POST('/strata/arrears-cases/{id}/refer', {
        // A retried referral must not refer the debt twice (BACKEND_AUDIT M1).
        params: { path: { id: caseId }, header: { 'Idempotency-Key': referKey } },
      });
      if (error) throw problemOf(error);
      setReferCaseId(null);
      await qc.invalidateQueries({ queryKey: ['strata', 'arrears-cases', activeScheme] });
    },
    onError: (e) => {
      setReferCaseId(null);
      setErr(problemOf(e).detail ?? 'Could not refer case');
    },
  });

  return (
    <PermissionGate anyOf={['strata.arrears.manage']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTitle>Arrears</PageTitle>
          <div className="flex items-center gap-3">
            <SchemeSelector schemeId={activeScheme} onSelect={setSchemeId} />
            {activeScheme && (
              <button
                type="button"
                disabled={evaluate.isPending}
                onClick={() => evaluate.mutate()}
                className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {evaluate.isPending ? 'Evaluating…' : 'Evaluate arrears'}
              </button>
            )}
          </div>
        </div>

        {err && (
          <p role="alert" className="vx-alert-error">
            {err}
          </p>
        )}

        {!activeScheme ? (
          <EmptyState title="No schemes available" />
        ) : cases.isPending ? (
          <Skeleton label="Loading arrears cases" />
        ) : cases.isError ? (
          <ErrorState problem={problemOf(cases.error)} onRetry={() => void cases.refetch()} />
        ) : cases.data.length === 0 ? (
          <EmptyState title="No arrears cases" help="All lots in this scheme are up to date." />
        ) : (
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead>
                <tr>
                  <th className="px-4 py-2">Lot</th>
                  <th className="px-4 py-2">Unit</th>
                  <th className="px-4 py-2">Level</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2 text-right">Balance</th>
                  <th className="px-4 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {cases.data.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-medium">{c.lotNumber ? `Lot ${c.lotNumber}` : c.lotId}</td>
                    <td className="px-4 py-2">{c.unitLabel ?? '—'}</td>
                    <td className="px-4 py-2">L{c.level}</td>
                    <td className="px-4 py-2">
                      <StatusBadge status={c.status} />
                      {c.holdReason && <span className="ml-2 text-xs text-muted">{c.holdReason}</span>}
                    </td>
                    <td className="px-4 py-2 text-right"><MoneyText cents={c.balanceCents} currency={currency} /></td>
                    <td className="px-4 py-2 flex gap-2">
                      {c.status === 'on_hold' ? (
                        <button type="button" onClick={() => releaseCase.mutate(c.id)} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          Release
                        </button>
                      ) : (
                        <button type="button" onClick={() => holdCase.mutate(c.id)} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          Hold
                        </button>
                      )}
                      {c.level >= 3 && perms.has('strata.arrears.refer') && (
                        <button type="button" onClick={() => { setReferKey(crypto.randomUUID()); setReferCaseId(c.id); }} className="rounded bg-red-700 px-2 py-1 text-xs text-white">
                          Refer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(referCaseId)}
          title="Refer to collections"
          description="Refer this L3 arrears case to the external collections provider?"
          confirmLabel="Refer case"
          destructive
          onConfirm={() => referCaseId && referCase.mutate(referCaseId)}
          onCancel={() => setReferCaseId(null)}
        />
      </div>
    </PermissionGate>
  );
}
