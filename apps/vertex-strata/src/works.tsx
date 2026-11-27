/**
 * Strata Works (BACKEND_AUDIT M2; WF-10, FR-ST-18) on the real API: quote requests, the quote comparison
 * (amount ex GST, GST, total, validity, supplier compliance), acceptance (BR-ST-17 two-quote rule; committee approval
 * above the scheme threshold) and works orders with their states. Shown with strata.workorder.manage.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton, formatMoney, parseMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient, useTenantCurrency } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PermissionGate, allPages, problemOf } from './shared';

// Screen types; each API result is checked against them with `satisfies`, so they cannot drift from OPENAPI.yaml.
interface Money {
  amountCents: number;
  currency: string;
}
type WorkOrderStatus = 'draft' | 'issued' | 'accepted' | 'completed' | 'invoiced' | 'closed' | 'cancelled';
interface QuoteRequest {
  id: string;
  title: string;
  scope: string;
  estimate: Money | null;
  dueDate: string | null;
  status: 'open' | 'awarded' | 'cancelled';
  quotesReceived: number;
  suppliersInvited: number;
}
interface Quote {
  id: string;
  supplierId: string;
  supplierName: string | null;
  supplierComplianceStatus: string | null;
  amount: Money | null;
  gst: Money | null;
  total: Money | null;
  validUntil: string | null;
  status: 'invited' | 'received' | 'pending_approval' | 'accepted' | 'declined' | 'withdrawn';
}
interface QuoteRequestDetail extends Omit<QuoteRequest, 'quotesReceived' | 'suppliersInvited'> {
  quotes: Quote[];
  rules: { multipleQuotesAbove: Money; committeeThreshold: Money; quotesReceived: number; quotesRequired: number };
}
interface WorkOrder {
  id: string;
  number: string;
  supplierName: string | null;
  scope: string;
  approvedAmount: Money | null;
  status: WorkOrderStatus;
}

/** Staff moves per state (the API enforces the same, works.rules.ts STAFF_TRANSITIONS). */
const NEXT: Record<WorkOrderStatus, Array<{ to: WorkOrderStatus; label: string }>> = {
  draft: [{ to: 'issued', label: 'Issue' }, { to: 'cancelled', label: 'Cancel' }],
  issued: [{ to: 'accepted', label: 'Mark accepted' }, { to: 'cancelled', label: 'Cancel' }],
  accepted: [{ to: 'completed', label: 'Mark completed' }, { to: 'cancelled', label: 'Cancel' }],
  completed: [{ to: 'invoiced', label: 'Mark invoiced' }, { to: 'closed', label: 'Close' }],
  invoiced: [{ to: 'closed', label: 'Close' }],
  closed: [],
  cancelled: [],
};

const money = (m: { amountCents: number; currency: string } | null | undefined) => (m ? formatMoney(m.amountCents, m.currency) : '—');

function useSchemes() {
  const api = useApi();
  return useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: () => allPages<{ id: string; name: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } })),
  });
}

function useSuppliers() {
  const api = useApi();
  return useQuery({
    queryKey: ['common', 'suppliers', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/suppliers', { params: { query: { limit: 100 } as never } });
      if (error || !data) throw problemOf(error);
      return (data as { data: Array<{ id: string; name: string; status: string; complianceStatus: string }> }).data;
    },
  });
}

function NewRequestForm({ schemeId, onCreated }: { schemeId: string; onCreated: (id: string) => void }) {
  const api = useApi();
  const currency = useTenantCurrency();
  const suppliers = useSuppliers();
  const [chosen, setChosen] = useState<string[]>([]);
  const [err, setErr] = useState<string>();
  const create = useMutation({
    mutationFn: async (body: { title: string; scope: string; estimateCents?: number; dueDate?: string; supplierIds: string[] }) => {
      const { data, error } = await api.POST('/strata/schemes/{id}/quote-requests', { params: { path: { id: schemeId } }, body });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => {
      setChosen([]);
      setErr(undefined);
      onCreated(d.id);
    },
    onError: (e) => {
      const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
      setErr(p.errors?.map((x) => x.message).join('; ') || p.detail || 'Could not raise the quote request');
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const estimate = String(f.get('estimate') ?? '').trim();
    const estimateCents = estimate ? parseMoney(estimate) : null;
    if (estimate && (estimateCents == null || estimateCents <= 0)) return setErr('Enter the estimate as an amount, e.g. 4500.00');
    if (!chosen.length) return setErr('Invite at least one supplier');
    const dueDate = String(f.get('dueDate') ?? '');
    create.mutate({ title: String(f.get('title')), scope: String(f.get('scope')), ...(estimateCents ? { estimateCents } : {}), ...(dueDate ? { dueDate } : {}), supplierIds: chosen });
  };
  // Only active suppliers that are not non-compliant can be invited (BR-SUP-01).
  const eligible = (suppliers.data ?? []).filter((s) => s.status === 'active' && s.complianceStatus !== 'non_compliant');
  return (
    <form onSubmit={submit} className="vx-card space-y-3 p-5" aria-label="New quote request">
      <h2 className="text-lg font-semibold">New quote request</h2>
      <label className="block text-sm">
        Title
        <input name="title" required maxLength={200} className="vx-input mt-1 w-full" />
      </label>
      <label className="block text-sm">
        Scope of works
        <textarea name="scope" required maxLength={4000} rows={3} className="vx-input mt-1 w-full" />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="block text-sm">
          Estimate ({currency}, optional)
          <input name="estimate" inputMode="decimal" className="vx-input mt-1 w-40" />
        </label>
        <label className="block text-sm">
          Quotes due
          <input name="dueDate" type="date" className="vx-input mt-1" />
        </label>
      </div>
      <fieldset className="text-sm">
        <legend className="font-medium">Invite suppliers</legend>
        {suppliers.isPending ? (
          <Skeleton label="Loading suppliers" />
        ) : suppliers.isError ? (
          <ErrorState problem={suppliers.error as never} onRetry={() => void suppliers.refetch()} />
        ) : eligible.length === 0 ? (
          <p className="text-slate-600">No compliant suppliers yet.</p>
        ) : (
          <ul className="mt-1 grid gap-1 sm:grid-cols-2">
            {eligible.map((s) => (
              <li key={s.id}>
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={chosen.includes(s.id)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, s.id] : c.filter((x) => x !== s.id)))} />
                  {s.name}
                  {s.complianceStatus === 'expiring' ? <span className="text-xs text-amber-700">(compliance expiring)</span> : null}
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      {err ? <p role="alert" className="text-sm text-red-700">{err}</p> : null}
      <button type="submit" disabled={create.isPending} className="rounded bg-teal-dark px-3 py-2 text-sm text-white">
        Raise quote request
      </button>
    </form>
  );
}

function RecordQuoteForm({ request, onDone }: { request: QuoteRequestDetail; onDone: () => void }) {
  const api = useApi();
  const currency = useTenantCurrency();
  const [err, setErr] = useState<string>();
  const record = useMutation({
    mutationFn: async (body: { supplierId: string; amountCents: number; gstCents: number; validUntil?: string }) => {
      const { data, error } = await api.POST('/strata/quote-requests/{id}/quotes', { params: { path: { id: request.id } }, body });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: () => {
      setErr(undefined);
      onDone();
    },
    onError: (e) => {
      const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
      setErr(p.errors?.map((x) => x.message).join('; ') || p.detail || 'Could not record the quote');
    },
  });
  const open = request.quotes.filter((q) => q.status === 'invited' || q.status === 'received');
  if (!open.length) return null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amountCents = parseMoney(String(f.get('amount') ?? ''));
    const gstCents = parseMoney(String(f.get('gst') ?? '0') || '0');
    if (amountCents == null || amountCents <= 0) return setErr('Enter the amount ex GST, e.g. 4500.00');
    if (gstCents == null || gstCents < 0) return setErr('Enter the GST as an amount, e.g. 450.00');
    const validUntil = String(f.get('validUntil') ?? '');
    record.mutate({ supplierId: String(f.get('supplierId')), amountCents, gstCents, ...(validUntil ? { validUntil } : {}) });
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3" aria-label="Record a quote">
      <label className="block text-sm">
        Supplier
        <select name="supplierId" className="vx-input mt-1">
          {open.map((q) => (
            <option key={q.id} value={q.supplierId}>
              {q.supplierName}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Amount ex GST ({currency})
        <input name="amount" required inputMode="decimal" className="vx-input mt-1 w-36" />
      </label>
      <label className="block text-sm">
        GST ({currency})
        <input name="gst" inputMode="decimal" className="vx-input mt-1 w-28" />
      </label>
      <label className="block text-sm">
        Valid until
        <input name="validUntil" type="date" className="vx-input mt-1" />
      </label>
      <button type="submit" disabled={record.isPending} className="rounded border border-slate-300 px-3 py-2 text-sm">
        Record quote
      </button>
      {err ? <p role="alert" className="w-full text-sm text-red-700">{err}</p> : null}
    </form>
  );
}

function RequestDetail({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [message, setMessage] = useState<{ tone: 'status' | 'alert'; text: string }>();
  const detail = useQuery({
    queryKey: ['strata', 'quote-request', id],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/quote-requests/{id}', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data satisfies QuoteRequestDetail;
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['strata'] });
  const accept = useMutation({
    mutationFn: async (quoteId: string) => {
      const { data, error } = await api.POST('/strata/quotes/{id}/accept', { params: { path: { id: quoteId } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (r) => {
      setMessage(r.status === 'awarded' ? { tone: 'status', text: `Awarded: works order ${r.workOrder?.number} created.` } : { tone: 'status', text: 'Sent to the committee for approval.' });
      refresh();
    },
    onError: (e) => {
      const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
      setMessage({ tone: 'alert', text: p.errors?.map((x) => x.message).join('; ') || p.detail || 'Could not accept the quote' });
    },
  });
  if (detail.isPending) return <Skeleton label="Loading quote request" />;
  if (detail.isError) return <ErrorState problem={detail.error as never} onRetry={() => void detail.refetch()} />;
  const r = detail.data;
  return (
    <section className="vx-card space-y-4 p-5" aria-label={`Quote request ${r.title}`}>
      <div>
        <h2 className="text-lg font-semibold">
          {r.title} <span className="text-sm font-normal text-slate-600">({r.status})</span>
        </h2>
        <p className="text-sm text-slate-700">{r.scope}</p>
        <p className="mt-1 text-sm text-slate-600">
          Estimate {money(r.estimate)}
          {r.dueDate ? ` · quotes due ${r.dueDate}` : ''} · {r.rules.quotesReceived} of {r.rules.quotesRequired} required quote{r.rules.quotesRequired === 1 ? '' : 's'} received
          {r.rules.quotesRequired > 1 ? ` (two are needed above ${money(r.rules.multipleQuotesAbove)})` : ''} · committee approval above {money(r.rules.committeeThreshold)}
        </p>
      </div>
      <table className="vx-table">
        <caption className="sr-only">Quotes compared</caption>
        <thead>
          <tr>
            <th className="py-2">Supplier</th>
            <th className="py-2">Compliance</th>
            <th className="py-2 text-right">Ex GST</th>
            <th className="py-2 text-right">GST</th>
            <th className="py-2 text-right">Total</th>
            <th className="py-2">Valid until</th>
            <th className="py-2">Status</th>
            <th className="py-2"><span className="sr-only">Action</span></th>
          </tr>
        </thead>
        <tbody>
          {r.quotes.map((q: Quote) => (
            <tr key={q.id}>
              <td className="py-2">{q.supplierName}</td>
              <td className="py-2">{q.supplierComplianceStatus?.replace('_', ' ')}</td>
              <td className="py-2 text-right">{money(q.amount)}</td>
              <td className="py-2 text-right">{money(q.gst)}</td>
              <td className="py-2 text-right">{money(q.total)}</td>
              <td className="py-2">{q.validUntil ?? '—'}</td>
              <td className="py-2">{q.status.replace('_', ' ')}</td>
              <td className="py-2 text-right">
                {r.status === 'open' && q.status === 'received' ? (
                  <button type="button" disabled={accept.isPending} onClick={() => accept.mutate(q.id)} className="rounded bg-teal-dark px-2 py-1 text-xs text-white">
                    Accept {q.supplierName}
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {message ? <p role={message.tone} className={`text-sm ${message.tone === 'alert' ? 'text-red-700' : 'text-teal-dark'}`}>{message.text}</p> : null}
      {r.status === 'open' ? <RecordQuoteForm request={r} onDone={refresh} /> : null}
    </section>
  );
}

function WorkOrdersTable({ schemeId }: { schemeId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [err, setErr] = useState<string>();
  const orders = useQuery({
    queryKey: ['strata', 'works-orders', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/work-orders', { params: { query: { schemeId } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies WorkOrder[];
    },
  });
  const move = useMutation({
    mutationFn: async ({ id, to }: { id: string; to: WorkOrderStatus }) => {
      const { data, error } = await api.POST('/strata/work-orders/{id}/transitions', { params: { path: { id } }, body: { to } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: () => {
      setErr(undefined);
      void qc.invalidateQueries({ queryKey: ['strata', 'works-orders', schemeId] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not update the works order'),
  });
  if (orders.isPending) return <Skeleton label="Loading works orders" />;
  if (orders.isError) return <ErrorState problem={orders.error as never} onRetry={() => void orders.refetch()} />;
  return (
    <section className="vx-card space-y-3 p-5" aria-label="Works orders">
      <h2 className="text-lg font-semibold">Works orders</h2>
      {orders.data.length === 0 ? (
        <EmptyState title="No works orders yet" help="Accept a quote to create one." />
      ) : (
        <table className="vx-table">
          <thead>
            <tr>
              <th className="py-2">Number</th>
              <th className="py-2">Supplier</th>
              <th className="py-2">Scope</th>
              <th className="py-2 text-right">Approved</th>
              <th className="py-2">Status</th>
              <th className="py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {orders.data.map((w) => (
              <tr key={w.id}>
                <td className="py-2">{w.number}</td>
                <td className="py-2">{w.supplierName}</td>
                <td className="py-2">{w.scope}</td>
                <td className="py-2 text-right">{money(w.approvedAmount)}</td>
                <td className="py-2">{w.status}</td>
                <td className="space-x-2 py-2 text-right">
                  {NEXT[w.status].map((n) => (
                    <button key={n.to} type="button" disabled={move.isPending} onClick={() => move.mutate({ id: w.id, to: n.to })} className="rounded border border-slate-300 px-2 py-1 text-xs" aria-label={`${n.label} ${w.number}`}>
                      {n.label}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {err ? <p role="alert" className="text-sm text-red-700">{err}</p> : null}
    </section>
  );
}

function WorksScreen() {
  const api = useApi();
  const schemes = useSchemes();
  const [selected, setSelected] = useState('');
  const [openRequest, setOpenRequest] = useState<string>();
  const [creating, setCreating] = useState(false);
  const schemeId = selected || schemes.data?.[0]?.id || '';
  const requests = useQuery({
    queryKey: ['strata', 'quote-requests', schemeId],
    enabled: Boolean(schemeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/quote-requests', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies QuoteRequest[];
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!schemeId) return <EmptyState title="No schemes available" />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Works</PageTitle>
        <label className="text-sm">
          Scheme{' '}
          <select
            className="vx-input"
            value={schemeId}
            onChange={(e) => {
              setSelected(e.target.value);
              setOpenRequest(undefined);
            }}
          >
            {(schemes.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="vx-card space-y-3 p-5" aria-label="Quote requests">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Quote requests</h2>
          <button type="button" onClick={() => setCreating((c) => !c)} className="rounded border border-slate-300 px-3 py-1 text-sm">
            {creating ? 'Close form' : 'New quote request'}
          </button>
        </div>
        {requests.isPending ? (
          <Skeleton label="Loading quote requests" />
        ) : requests.isError ? (
          <ErrorState problem={requests.error as never} onRetry={() => void requests.refetch()} />
        ) : requests.data.length === 0 ? (
          <EmptyState title="No quote requests" help="Raise one to invite suppliers to quote." />
        ) : (
          <table className="vx-table">
            <thead>
              <tr>
                <th className="py-2">Title</th>
                <th className="py-2 text-right">Estimate</th>
                <th className="py-2">Quotes</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.data.map((r) => (
                <tr key={r.id} aria-selected={openRequest === r.id}>
                  <td className="py-2">
                    <button type="button" className="text-left text-teal-dark underline" onClick={() => setOpenRequest(r.id)}>
                      {r.title}
                    </button>
                  </td>
                  <td className="py-2 text-right">{money(r.estimate)}</td>
                  <td className="py-2">
                    {r.quotesReceived} of {r.suppliersInvited} received
                  </td>
                  <td className="py-2">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {creating ? (
        <NewRequestForm
          schemeId={schemeId}
          onCreated={(id) => {
            setCreating(false);
            setOpenRequest(id);
            void requests.refetch();
          }}
        />
      ) : null}
      {openRequest ? <RequestDetail id={openRequest} /> : null}
      <WorkOrdersTable schemeId={schemeId} />
    </div>
  );
}

export const WorksPage = () => (
  <PermissionGate anyOf={['strata.workorder.manage']}>
    <WorksScreen />
  </PermissionGate>
);
