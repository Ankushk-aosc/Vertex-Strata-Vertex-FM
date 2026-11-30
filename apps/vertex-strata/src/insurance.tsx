/**
 * Strata Insurance & compliance (BACKEND_AUDIT M5; WF-27, SCR-119, F-ST-14) on the real API: what needs attention
 * across schemes (expiring policies, overdue and due-soon obligations), then per scheme the policies (record, renew)
 * and compliance items (record, complete, schedule the next). Renewal and reminder tasks are created by the API
 * (BR-ST-22) and appear in the task list. Shown with strata.insurance.manage; the auditor's writes are refused by the
 * API and the error is shown.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient, useTenantCurrency } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PermissionGate, type SchemeOption, SchemeSelector, allPages, problemOf } from './shared';

// Screen types; each API result is checked against them with `satisfies`, so they cannot drift from OPENAPI.yaml.
type PolicyStatus = 'pending' | 'active' | 'expiring' | 'expired' | 'renewed';
type ItemStatus = 'open' | 'due_soon' | 'overdue' | 'completed';
interface Policy {
  id: string;
  schemeId: string;
  schemeName: string;
  insurer: string;
  policyNo: string;
  type: string;
  sumInsuredCents: number | null;
  premiumCents: number | null;
  startDate: string;
  endDate: string;
  status: PolicyStatus;
  daysToExpiry: number;
  renewalTaskId: string | null;
}
interface Item {
  id: string;
  schemeId: string;
  schemeName: string;
  type: string;
  dueDate: string;
  status: ItemStatus;
  daysToDue: number;
  completedAt: string | null;
}

const POLICY_CHIP: Record<PolicyStatus, string> = {
  pending: 'bg-slate-100 text-slate-700',
  active: 'bg-emerald-50 text-emerald-800',
  expiring: 'bg-amber-50 text-amber-800',
  expired: 'bg-red-50 text-red-800',
  renewed: 'bg-slate-100 text-slate-600',
};
const ITEM_CHIP: Record<ItemStatus, string> = { open: 'bg-slate-100 text-slate-700', due_soon: 'bg-amber-50 text-amber-800', overdue: 'bg-red-50 text-red-800', completed: 'bg-emerald-50 text-emerald-800' };
const ITEM_LABEL: Record<ItemStatus, string> = { open: 'open', due_soon: 'due soon', overdue: 'overdue', completed: 'completed' };

const errorText = (e: unknown, fallback: string) => {
  const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
  return p.errors?.map((x) => x.message).join('; ') || p.detail || fallback;
};
const toCents = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === '' ? undefined : Math.round(Number(v) * 100));
const days = (n: number) => (n === 1 || n === -1 ? `${Math.abs(n)} day` : `${Math.abs(n)} days`);
const policyNote = (p: Policy) => (p.status === 'expiring' ? `ends in ${days(p.daysToExpiry)}` : p.status === 'expired' ? `ended ${days(p.daysToExpiry)} ago` : null);
const itemNote = (i: Item) => (i.status === 'overdue' ? `${days(i.daysToDue)} overdue` : i.status === 'due_soon' ? `due in ${days(i.daysToDue)}` : null);

function Chip({ className, children }: { className: string; children: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

function useRegister() {
  const api = useApi();
  const expiring = useQuery({
    queryKey: ['strata', 'insurance', 'register', 'expiring'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/insurance-policies', { params: { query: { status: 'expiring' } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies Policy[];
    },
  });
  const items = useQuery({
    queryKey: ['strata', 'compliance', 'register'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/compliance-items');
      if (error || !data) throw problemOf(error);
      return (data.data satisfies Item[]).filter((i) => i.status === 'overdue' || i.status === 'due_soon');
    },
  });
  return { expiring, items };
}

function Attention() {
  const { expiring, items } = useRegister();
  if (expiring.isPending || items.isPending) return <Skeleton label="Loading the register" />;
  if (expiring.isError) return <ErrorState problem={problemOf(expiring.error)} onRetry={() => void expiring.refetch()} />;
  if (items.isError) return <ErrorState problem={problemOf(items.error)} onRetry={() => void items.refetch()} />;
  const none = expiring.data.length === 0 && items.data.length === 0;
  return (
    <section className="vx-card space-y-2 p-5" aria-label="Needs attention">
      <h2 className="text-lg font-semibold">Needs attention</h2>
      {none ? (
        <p className="text-sm text-slate-600">No policy is inside its renewal window and nothing is due soon.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {expiring.data.map((p) => (
            <li key={p.id}>
              <Chip className={POLICY_CHIP.expiring}>expiring</Chip> {p.schemeName}: {p.type} insurance ({p.insurer} {p.policyNo}) {policyNote(p)}
            </li>
          ))}
          {items.data.map((i) => (
            <li key={i.id}>
              <Chip className={ITEM_CHIP[i.status]}>{ITEM_LABEL[i.status]}</Chip> {i.schemeName}: {i.type} {itemNote(i)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PolicyForm({ schemeId, renewing, onDone }: { schemeId: string; renewing?: Policy; onDone: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const [err, setErr] = useState<string>();
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const s = (k: string) => (String(f.get(k) ?? '').trim() === '' ? undefined : String(f.get(k)).trim());
      const amounts = { sumInsuredCents: toCents(f.get('sumInsured')), premiumCents: toCents(f.get('premium')) };
      if (renewing) {
        const { error } = await api.POST('/strata/insurance-policies/{id}/renew', { params: { path: { id: renewing.id } }, body: { policyNo: s('policyNo')!, endDate: s('endDate')!, ...(s('startDate') ? { startDate: s('startDate') } : {}), ...(s('insurer') ? { insurer: s('insurer') } : {}), ...amounts } });
        if (error) throw problemOf(error);
        return;
      }
      const { error } = await api.POST('/strata/schemes/{id}/insurance-policies', { params: { path: { id: schemeId } }, body: { insurer: s('insurer')!, policyNo: s('policyNo')!, type: s('type')!, startDate: s('startDate')!, endDate: s('endDate')!, ...amounts } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['strata', 'insurance'] });
      onDone();
    },
    onError: (e) => setErr(errorText(e, 'Could not save the policy')),
  });
  const title = renewing ? `Renew ${renewing.type} policy ${renewing.policyNo}` : 'New policy';
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr(undefined);
    save.mutate(new FormData(e.currentTarget));
  };
  const field = (name: string, label: string, props: Record<string, unknown> = {}) => (
    <label className="block text-sm">
      {label}
      <input name={name} className="vx-input mt-1 w-full" {...props} />
    </label>
  );
  return (
    <form onSubmit={submit} aria-label={title} className="space-y-3 rounded border border-slate-200 p-4">
      <h3 className="font-semibold">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {field('insurer', renewing ? 'Insurer (blank keeps the current one)' : 'Insurer', renewing ? { maxLength: 200 } : { required: true, maxLength: 200 })}
        {field('policyNo', 'Policy number', { required: true, maxLength: 100 })}
        {renewing ? null : field('type', 'Type', { required: true, maxLength: 100, placeholder: 'e.g. Building' })}
        {field('sumInsured', 'Sum insured', { type: 'number', min: 0, step: '0.01' })}
        {field('premium', 'Premium', { type: 'number', min: 0, step: '0.01' })}
        {field('startDate', renewing ? 'Start (blank: when the current one ends)' : 'Start', renewing ? { type: 'date' } : { type: 'date', required: true })}
        {field('endDate', 'End', { type: 'date', required: true })}
      </div>
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className="vx-btn-primary" disabled={save.isPending}>
          {renewing ? 'Record renewal' : 'Add policy'}
        </button>
        <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Policies({ schemeId }: { schemeId: string }) {
  const api = useApi();
  const currency = useTenantCurrency();
  const [form, setForm] = useState<'new' | Policy | null>(null);
  const policies = useQuery({
    queryKey: ['strata', 'insurance', 'scheme', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/insurance-policies', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies Policy[];
    },
  });
  const money = (c: number | null) => (c === null ? '—' : formatMoney(c, currency));
  return (
    <section className="vx-card space-y-3 p-5" aria-label="Insurance policies">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Insurance policies</h2>
        <button type="button" className="vx-btn-primary" onClick={() => setForm('new')}>
          New policy
        </button>
      </div>
      <p className="text-xs text-slate-600">A renewal task is created 60 days before a policy ends.</p>
      {form ? <PolicyForm key={form === 'new' ? 'new' : form.id} schemeId={schemeId} renewing={form === 'new' ? undefined : form} onDone={() => setForm(null)} /> : null}
      {policies.isPending ? (
        <Skeleton label="Loading policies" />
      ) : policies.isError ? (
        <ErrorState problem={problemOf(policies.error)} onRetry={() => void policies.refetch()} />
      ) : policies.data.length === 0 ? (
        <EmptyState title="No policies recorded" />
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-600">
              <th className="py-1">Type</th>
              <th>Insurer</th>
              <th>Policy</th>
              <th className="text-right">Sum insured</th>
              <th className="text-right">Premium</th>
              <th>Period</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {policies.data.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="py-1.5">{p.type}</td>
                <td>{p.insurer}</td>
                <td>{p.policyNo}</td>
                <td className="text-right tabular-nums">{money(p.sumInsuredCents)}</td>
                <td className="text-right tabular-nums">{money(p.premiumCents)}</td>
                <td className="tabular-nums">
                  {p.startDate} to {p.endDate}
                </td>
                <td>
                  <Chip className={POLICY_CHIP[p.status]}>{p.status}</Chip> <span className="text-xs text-slate-600">{policyNote(p)}</span>
                </td>
                <td className="text-right">
                  {p.status === 'renewed' ? null : (
                    <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs" aria-label={`Renew ${p.type} policy ${p.policyNo}`} onClick={() => setForm(p)}>
                      Renew
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Compliance({ schemeId }: { schemeId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [completing, setCompleting] = useState<Item | null>(null);
  const [err, setErr] = useState<string>();
  const items = useQuery({
    queryKey: ['strata', 'compliance', 'scheme', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/compliance-items', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies Item[];
    },
  });
  const done = () => {
    setErr(undefined);
    setAdding(false);
    setCompleting(null);
    void qc.invalidateQueries({ queryKey: ['strata', 'compliance'] });
  };
  const add = useMutation({
    mutationFn: async (body: { type: string; dueDate: string }) => {
      const { error } = await api.POST('/strata/schemes/{id}/compliance-items', { params: { path: { id: schemeId } }, body });
      if (error) throw problemOf(error);
    },
    onSuccess: done,
    onError: (e) => setErr(errorText(e, 'Could not add the item')),
  });
  const complete = useMutation({
    mutationFn: async (v: { id: string; nextDueDate?: string }) => {
      const { error } = await api.POST('/strata/compliance-items/{id}/complete', { params: { path: { id: v.id } }, body: v.nextDueDate ? { nextDueDate: v.nextDueDate } : {} });
      if (error) throw problemOf(error);
    },
    onSuccess: done,
    onError: (e) => setErr(errorText(e, 'Could not complete the item')),
  });
  return (
    <section className="vx-card space-y-3 p-5" aria-label="Compliance">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Compliance</h2>
        <button type="button" className="vx-btn-primary" onClick={() => setAdding(true)}>
          New item
        </button>
      </div>
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
      {adding ? (
        <form
          aria-label="New compliance item"
          className="flex flex-wrap items-end gap-3 rounded border border-slate-200 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            add.mutate({ type: String(f.get('type')).trim(), dueDate: String(f.get('dueDate')) });
          }}
        >
          <label className="text-sm">
            Obligation
            <input name="type" required maxLength={200} placeholder="e.g. Annual fire safety statement" className="vx-input mt-1 block w-72" />
          </label>
          <label className="text-sm">
            Due
            <input name="dueDate" type="date" required className="vx-input mt-1 block" />
          </label>
          <button type="submit" className="vx-btn-primary" disabled={add.isPending}>
            Add item
          </button>
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </form>
      ) : null}
      {completing ? (
        <form
          aria-label={`Complete ${completing.type}`}
          className="flex flex-wrap items-end gap-3 rounded border border-slate-200 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const next = String(new FormData(e.currentTarget).get('nextDueDate') ?? '');
            complete.mutate({ id: completing.id, ...(next ? { nextDueDate: next } : {}) });
          }}
        >
          <p className="w-full text-sm font-medium">Complete {completing.type}</p>
          <label className="text-sm">
            Next due (optional)
            <input name="nextDueDate" type="date" className="vx-input mt-1 block" />
          </label>
          <button type="submit" className="vx-btn-primary" disabled={complete.isPending}>
            Mark complete
          </button>
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" onClick={() => setCompleting(null)}>
            Cancel
          </button>
        </form>
      ) : null}
      {items.isPending ? (
        <Skeleton label="Loading compliance items" />
      ) : items.isError ? (
        <ErrorState problem={problemOf(items.error)} onRetry={() => void items.refetch()} />
      ) : items.data.length === 0 ? (
        <EmptyState title="No compliance items recorded" />
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {items.data.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{i.type}</span> <span className="tabular-nums text-slate-600">due {i.dueDate}</span> <Chip className={ITEM_CHIP[i.status]}>{ITEM_LABEL[i.status]}</Chip>{' '}
                <span className="text-xs text-slate-600">{itemNote(i)}</span>
              </span>
              {i.status === 'completed' ? null : (
                <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs" aria-label={`Complete ${i.type}`} onClick={() => setCompleting(i)}>
                  Complete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function InsuranceScreen() {
  const [schemeId, setSchemeId] = useState('');
  const api = useApi();
  // The same query (and cache) as SchemeSelector; its first scheme is the default selection, as the selector shows it.
  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: () => allPages<SchemeOption>((query) => api.GET('/strata/schemes', { params: { query: query as never } })),
  });
  const first = { isPending: schemes.isPending, data: schemes.data?.[0]?.id };
  const active = schemeId || first.data || '';
  return (
    <div className="space-y-6">
      <PageTitle>Insurance & compliance</PageTitle>
      <Attention />
      <SchemeSelector schemeId={active} onSelect={setSchemeId} />
      {active ? (
        <>
          <Policies schemeId={active} />
          <Compliance schemeId={active} />
        </>
      ) : first.isPending ? null : (
        <EmptyState title="No schemes available" />
      )}
    </div>
  );
}

export const InsurancePage = () => (
  <PermissionGate anyOf={['strata.insurance.manage']}>
    <InsuranceScreen />
  </PermissionGate>
);
