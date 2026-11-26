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
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { useState } from 'react';
import { PermissionGate, SchemeSelector, problemOf, usePermissions } from './shared';

interface BudgetRow {
  id: string;
  fiscalYear: number;
  status: string;
  totalAdminCents?: number;
  totalCapitalCents?: number;
}

interface LevyScheduleRow {
  id: string;
  budgetId: string;
  instalment: number;
  dueDate: string;
  fund: string;
  totalCents: number;
}

interface ArrearsCaseRow {
  id: string;
  lotId: string;
  lotNumber?: string;
  ownerName?: string;
  level: number;
  status: string;
  principalCents: number;
  interestCents?: number;
  feesCents?: number;
  totalCents?: number;
  onHold?: boolean;
}

export function LeviesPage() {
  const api = useApi();
  const qc = useQueryClient();
  const perms = usePermissions();
  const [schemeId, setSchemeId] = useState('');
  const [actionErr, setActionErr] = useState<string>();
  const [dueDate, setDueDate] = useState('2026-07-01');
  const [confirmRun, setConfirmRun] = useState(false);

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string }> }).data ?? []) as Array<{ id: string }>;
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
    enabled: Boolean(activeScheme),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/levy-schedules', { params: { path: { id: activeScheme } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: LevyScheduleRow[] }).data ?? []) as LevyScheduleRow[];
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
            { fund: 'admin', accountCode: '5000', amountCents: adminCents },
            { fund: 'capital_works', accountCode: '5100', amountCents: capitalCents },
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
      const { error } = await api.POST('/strata/schemes/{id}/levy-runs', {
        params: { path: { id: activeScheme }, header: { 'Idempotency-Key': crypto.randomUUID() } },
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
          <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            {actionErr}
          </p>
        )}

        {!activeScheme ? (
          <EmptyState title="No schemes available" help="Create a scheme first to configure budgets and issue levies." />
        ) : (
          <>
            {perms.has('strata.budget.edit') && (
              <section className="space-y-3">
                <h2 className="text-lg font-medium">Budgets</h2>
                {budgets.isPending ? (
                  <Skeleton label="Loading budgets" />
                ) : budgets.isError ? (
                  <ErrorState problem={problemOf(budgets.error)} onRetry={() => void budgets.refetch()} />
                ) : budgets.data.length === 0 ? (
                  <EmptyState title="No budgets for this scheme" help="Create a draft budget below." />
                ) : (
                  <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-medium uppercase text-slate-600">
                        <tr>
                          <th className="px-4 py-2">Fiscal Year</th>
                          <th className="px-4 py-2">Status</th>
                          <th className="px-4 py-2 text-right">Admin</th>
                          <th className="px-4 py-2 text-right">Capital Works</th>
                          <th className="px-4 py-2">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {budgets.data.map((b) => (
                          <tr key={b.id}>
                            <td className="px-4 py-2 font-medium">FY {b.fiscalYear}</td>
                            <td className="px-4 py-2"><StatusBadge status={b.status} /></td>
                            <td className="px-4 py-2 text-right"><MoneyText cents={b.totalAdminCents ?? 0} /></td>
                            <td className="px-4 py-2 text-right"><MoneyText cents={b.totalCapitalCents ?? 0} /></td>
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
                    <input name="fiscalYear" type="number" defaultValue={2026} required className="mt-1 block w-28 rounded border border-slate-300 px-2.5 py-1.5" />
                  </label>
                  <label className="text-sm">
                    Admin fund ($)
                    <input name="adminDollars" type="number" min={0} step="0.01" defaultValue={10000} required className="mt-1 block w-32 rounded border border-slate-300 px-2.5 py-1.5" />
                  </label>
                  <label className="text-sm">
                    Capital works ($)
                    <input name="capitalDollars" type="number" min={0} step="0.01" defaultValue={5000} required className="mt-1 block w-32 rounded border border-slate-300 px-2.5 py-1.5" />
                  </label>
                  <button type="submit" disabled={createBudget.isPending} className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
                    Create budget
                  </button>
                </form>
              </section>
            )}

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-medium">Levy schedule & runs</h2>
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

              {schedules.isPending ? (
                <Skeleton label="Loading levy schedules" />
              ) : schedules.isError ? (
                <ErrorState problem={problemOf(schedules.error)} onRetry={() => void schedules.refetch()} />
              ) : schedules.data.length === 0 ? (
                <EmptyState title="No levy schedules yet" help="Approve a budget to generate levy instalments." />
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-medium uppercase text-slate-600">
                      <tr>
                        <th className="px-4 py-2">Instalment</th>
                        <th className="px-4 py-2">Due Date</th>
                        <th className="px-4 py-2">Fund</th>
                        <th className="px-4 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schedules.data.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-2 font-medium">#{s.instalment}</td>
                          <td className="px-4 py-2">{s.dueDate}</td>
                          <td className="px-4 py-2">{s.fund}</td>
                          <td className="px-4 py-2 text-right"><MoneyText cents={s.totalCents} /></td>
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
  const api = useApi();
  const qc = useQueryClient();
  const perms = usePermissions();
  const [schemeId, setSchemeId] = useState('');
  const [err, setErr] = useState<string>();
  const [referCaseId, setReferCaseId] = useState<string | null>(null);

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: Array<{ id: string }> }).data ?? []) as Array<{ id: string }>;
    },
  });

  const activeScheme = schemeId || schemes.data?.[0]?.id || '';

  const cases = useQuery({
    queryKey: ['strata', 'arrears-cases', activeScheme],
    enabled: Boolean(activeScheme),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/arrears-cases', { params: { path: { id: activeScheme } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: ArrearsCaseRow[] }).data ?? []) as ArrearsCaseRow[];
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
      const { error } = await api.POST('/strata/arrears-cases/{id}/refer', { params: { path: { id: caseId } } });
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
          <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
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
          <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-2">Lot</th>
                  <th className="px-4 py-2">Owner</th>
                  <th className="px-4 py-2">Level</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2 text-right">Principal</th>
                  <th className="px-4 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cases.data.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-medium">{c.lotNumber ? `Lot ${c.lotNumber}` : c.lotId}</td>
                    <td className="px-4 py-2">{c.ownerName ?? '—'}</td>
                    <td className="px-4 py-2">L{c.level}</td>
                    <td className="px-4 py-2"><StatusBadge status={c.onHold ? 'on_hold' : c.status} /></td>
                    <td className="px-4 py-2 text-right"><MoneyText cents={c.principalCents ?? 0} /></td>
                    <td className="px-4 py-2 flex gap-2">
                      {c.onHold || c.status === 'on_hold' ? (
                        <button type="button" onClick={() => releaseCase.mutate(c.id)} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          Release
                        </button>
                      ) : (
                        <button type="button" onClick={() => holdCase.mutate(c.id)} className="rounded border border-slate-300 px-2 py-1 text-xs">
                          Hold
                        </button>
                      )}
                      {c.level >= 3 && perms.has('strata.arrears.refer') && (
                        <button type="button" onClick={() => setReferCaseId(c.id)} className="rounded bg-red-700 px-2 py-1 text-xs text-white">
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
