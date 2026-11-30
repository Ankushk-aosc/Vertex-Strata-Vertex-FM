/**
 * Shared "Common" screens used by both product apps (docs/08-ux/INFORMATION_ARCHITECTURE.md; menu in ./menu.ts):
 *  - Approvals inbox (/app/common/approvals, VX-010): supplier invoices, quotes and budgets for Strata, work-order
 *    variations for FM. The API lists only requests the caller may see; "Only mine" narrows to ones they can decide.
 *  - Suppliers & compliance (/app/common/suppliers, ADR-015, docs/07-api/API_CATALOG.md rows 39–42): one supplier
 *    register shared by Strata payments and FM assignment. Compliance records are listed and added with
 *    supplier.compliance.upload, and verified or rejected with supplier.compliance.verify.
 * Each control is shown only with its permission; the API enforces the same permissions on every route.
 */
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  MoneyText,
  NotFoundState,
  PageHeader,
  Panel,
  type PageResult,
  type ProblemLike,
  Skeleton,
  StatusBadge,
} from '@vertex/shared-ui';
import { Building2, Plus, ShieldCheck } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useApi, useMutation, useQuery, useQueryClient } from './router';

const problemOf = (e: unknown): ProblemLike => (e && typeof e === 'object' ? (e as ProblemLike) : { detail: String(e) });

/** The caller's permissions in the active tenant, from the cached GET /me. */
export function useMyPermissions(): Set<string> {
  const me = useQueryClient().getQueryData<{ permissions?: string[] }>(['me']);
  return new Set(me?.permissions ?? []);
}

/**
 * The active tenant's currency (ISO 4217) from the cached GET /me, for money whose response carries no currency
 * (BACKEND_AUDIT C6). The shell renders pages only after /me has loaded, so it is always present there.
 */
export function useTenantCurrency(): string {
  const me = useQueryClient().getQueryData<{ tenant?: { currency?: string } }>(['me']);
  const currency = me?.tenant?.currency;
  if (!currency) throw new Error('useTenantCurrency: GET /me has not loaded (pages render inside the shell)');
  return currency;
}

function Gate({ anyOf, children }: { anyOf: string[]; children: ReactNode }) {
  const perms = useMyPermissions();
  return anyOf.some((p) => perms.has(p)) ? <>{children}</> : <NotFoundState />;
}

// ----------------------------------------------------------------------------------------------------------- Approvals

/** GET /approvals item (common/approvals/approvals.service.ts approvalDto). */
interface ApprovalRow {
  id: string;
  subjectType?: string;
  subjectId?: string;
  title?: string;
  status: string;
  amount?: { amountCents: number; currency?: string } | null;
  expiresAt?: string | null;
  createdAt?: string;
}

const SUBJECT_LABEL: Record<string, string> = {
  supplier_invoice: 'Supplier invoice',
  quote: 'Quote',
  budget: 'Budget',
  variation: 'Work order variation',
};

type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export function ApprovalsPage() {
  const api = useApi();
  const tenantCurrency = useTenantCurrency();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus>('pending');
  const [mine, setMine] = useState(true);
  const [err, setErr] = useState<string>();
  const [rejecting, setRejecting] = useState<ApprovalRow | null>(null);

  const approvals = useQuery({
    queryKey: ['common', 'approvals', statusFilter, mine],
    queryFn: async () => {
      const { data, error } = await api.GET('/approvals', { params: { query: { status: statusFilter, ...(mine ? { mine: 'true' } : {}) } as never } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: ApprovalRow[] }).data ?? []) as ApprovalRow[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) => {
      setErr(undefined);
      const { error } = await api.POST('/approvals/{id}/decision', { params: { path: { id } }, body: { decision } });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['common', 'approvals'] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not record decision'),
  });

  return (
    <Gate anyOf={['strata.invoice.approve', 'strata.budget.approve', 'fm.approval.decide']}>
      <div className="space-y-5">
        <PageHeader
          title="Approvals"
          description="Requests waiting for a decision. Approving a variation resumes its work order; rejecting it cancels the work."
          actions={
            <>
              <label className="flex items-center gap-2 text-sm text-body">
                <input type="checkbox" className="h-4 w-4 accent-teal-dark" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                Only requests I can decide
              </label>
              <select aria-label="Approval status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as ApprovalStatus)} className="vx-input">
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </>
          }
        />

        {err && (
          <p role="alert" className="vx-alert-error">
            {err}
          </p>
        )}

        {approvals.isPending ? (
          <Skeleton label="Loading approvals" />
        ) : approvals.isError ? (
          <ErrorState problem={problemOf(approvals.error)} onRetry={() => void approvals.refetch()} />
        ) : approvals.data.length === 0 ? (
          <EmptyState title={`No ${statusFilter} approvals`} help="Approval requests awaiting your decision appear here." />
        ) : (
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Type</th>
                  <th className="text-right">Amount</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {approvals.data.map((a) => (
                  <tr key={a.id}>
                    <td className="font-medium text-heading">{a.title ?? a.id}</td>
                    <td>{SUBJECT_LABEL[a.subjectType ?? ''] ?? a.subjectType ?? '—'}</td>
                    <td className="text-right tabular-nums">{a.amount?.amountCents != null ? <MoneyText cents={a.amount.amountCents} currency={a.amount.currency ?? tenantCurrency} /> : '—'}</td>
                    <td className="tabular-nums">{a.expiresAt ? a.expiresAt.slice(0, 10) : '—'}</td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td>
                      {a.status === 'pending' && (
                        <div className="flex gap-2">
                          <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ id: a.id, decision: 'approve' })} className="vx-btn vx-btn-primary vx-btn-sm">
                            Approve
                          </button>
                          <button type="button" disabled={decide.isPending} onClick={() => setRejecting(a)} className="vx-btn vx-btn-secondary vx-btn-sm">
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <ConfirmDialog
          open={rejecting !== null}
          title="Reject this request?"
          description={rejecting ? `${rejecting.title ?? 'This request'} will be rejected.${rejecting.subjectType === 'variation' ? ' The work order is cancelled.' : ''}` : ''}
          confirmLabel="Reject"
          destructive
          onConfirm={() => {
            if (rejecting) decide.mutate({ id: rejecting.id, decision: 'reject' });
            setRejecting(null);
          }}
          onCancel={() => setRejecting(null)}
        />
      </div>
    </Gate>
  );
}

// ----------------------------------------------------------------------------------------------------------- Suppliers

/** GET /suppliers item (common/suppliers/suppliers.service.ts supplierDto). Bank details are never returned. */
interface SupplierRow {
  id: string;
  name: string;
  taxId?: string | null;
  trades?: string[];
  email?: string | null;
  phone?: string | null;
  status: string;
  complianceStatus: 'compliant' | 'expiring' | 'non_compliant';
  bankAccount?: { last4: string; changedAt: string | null; paymentHoldUntil?: string | null } | null;
  /** A bank details change waiting for a second approver (dual control). */
  pendingBankChange?: { id: string; last4: string; requestedAt: string; approvalId: string } | null;
}

/** GET /suppliers/{id}/compliance-records item (recordDto). */
interface ComplianceRecord {
  id: string;
  typeCode: string;
  number?: string | null;
  issuer?: string | null;
  coverCents?: number | null;
  expiryDate?: string | null;
  status: string;
}

/** The default compliance types every tenant starts with (common/suppliers/compliance.ts DEFAULT_COMPLIANCE_TYPES). */
const COMPLIANCE_TYPES: Array<{ code: string; name: string }> = [
  { code: 'PUBLIC_LIABILITY', name: 'Public liability insurance' },
  { code: 'WORKERS_COMP', name: "Workers' compensation" },
  { code: 'TRADE_LICENCE', name: 'Trade licence' },
  { code: 'WORKING_WITH_CHILDREN', name: 'Working with children check' },
  { code: 'SWMS', name: 'Safe work method statement' },
];
const typeName = (code: string) => COMPLIANCE_TYPES.find((t) => t.code === code)?.name ?? code;
const COMPLIANCE_LABEL: Record<SupplierRow['complianceStatus'], string> = { compliant: 'Compliant', expiring: 'Expiring soon', non_compliant: 'Not compliant' };
const COMPLIANCE_FAMILY = { compliant: 'done', expiring: 'warning', non_compliant: 'error' } as const;

function ComplianceBadge({ status }: { status: SupplierRow['complianceStatus'] }) {
  return (
    <StatusBadge status={status} family={COMPLIANCE_FAMILY[status] ?? 'draft'}>
      {COMPLIANCE_LABEL[status] ?? status}
    </StatusBadge>
  );
}

const optional = (v: FormDataEntryValue | null) => {
  const s = String(v ?? '').trim();
  return s ? s : undefined;
};

function NewSupplierForm({ onCreated }: { onCreated: (id: string) => void }) {
  const api = useApi();
  const [err, setErr] = useState<string>();
  const create = useMutation({
    mutationFn: async (f: FormData) => {
      setErr(undefined);
      const trades = String(f.get('trades') ?? '')
        .split(',')
        .map((t) => t.trim().toLowerCase().replace(/\s+/g, '_'))
        .filter(Boolean);
      const body = {
        name: String(f.get('name')).trim(),
        ...(optional(f.get('taxId')) ? { taxId: optional(f.get('taxId'))!.replace(/\s+/g, '') } : {}),
        ...(trades.length ? { trades } : {}),
        ...(optional(f.get('email')) ? { email: optional(f.get('email')) } : {}),
        ...(optional(f.get('phone')) ? { phone: optional(f.get('phone')) } : {}),
      };
      const { data, error } = await api.POST('/suppliers', { body });
      if (error || !data) throw problemOf(error);
      return (data as { id: string }).id;
    },
    onSuccess: (id) => onCreated(id),
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not add the supplier'),
  });
  return (
    <form
      aria-label="New supplier"
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        create.mutate(new FormData(e.currentTarget));
      }}
    >
      <label className="vx-label">
        Name
        <input name="name" required maxLength={200} className="vx-input mt-1 w-full" />
      </label>
      <label className="vx-label">
        ABN (11 digits)
        <input name="taxId" inputMode="numeric" pattern="[0-9 ]{11,14}" className="vx-input mt-1 w-full" />
      </label>
      <label className="vx-label">
        Trades (comma separated)
        <input name="trades" placeholder="plumbing, electrical" className="vx-input mt-1 w-full" />
      </label>
      <label className="vx-label">
        Email
        <input name="email" type="email" className="vx-input mt-1 w-full" />
      </label>
      <label className="vx-label">
        Phone
        <input name="phone" className="vx-input mt-1 w-full" />
      </label>
      <div className="flex items-end">
        <button type="submit" className="vx-btn vx-btn-primary" disabled={create.isPending}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add supplier
        </button>
      </div>
      {err && (
        <p role="alert" className="vx-alert-error sm:col-span-2">
          {err}
        </p>
      )}
    </form>
  );
}

function SupplierDetail({ supplier, onChanged }: { supplier: SupplierRow; onChanged: () => void }) {
  const api = useApi();
  const currency = useTenantCurrency();
  const qc = useQueryClient();
  const perms = useMyPermissions();
  const canSeeRecords = perms.has('supplier.compliance.upload');
  const canVerify = perms.has('supplier.compliance.verify');
  const [err, setErr] = useState<string>();

  const records = useQuery({
    queryKey: ['common', 'supplier-records', supplier.id],
    enabled: canSeeRecords,
    queryFn: async () => {
      const { data, error } = await api.GET('/suppliers/{id}/compliance-records', { params: { path: { id: supplier.id } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: ComplianceRecord[] }).data ?? []) as ComplianceRecord[];
    },
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['common', 'supplier-records', supplier.id] });
    onChanged();
  };

  const addRecord = useMutation({
    mutationFn: async (f: FormData) => {
      setErr(undefined);
      const coverDollars = optional(f.get('cover'));
      const body = {
        typeCode: String(f.get('typeCode')),
        ...(optional(f.get('number')) ? { number: optional(f.get('number')) } : {}),
        ...(optional(f.get('issuer')) ? { issuer: optional(f.get('issuer')) } : {}),
        ...(coverDollars ? { coverCents: Math.round(Number(coverDollars) * 100) } : {}),
        ...(optional(f.get('expiryDate')) ? { expiryDate: optional(f.get('expiryDate')) } : {}),
      };
      const { error } = await api.POST('/suppliers/{id}/compliance-records', { params: { path: { id: supplier.id } }, body });
      if (error) throw problemOf(error);
      await refresh();
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not add the record'),
  });

  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'verify' | 'reject' }) => {
      setErr(undefined);
      const { error } =
        decision === 'verify'
          ? await api.POST('/compliance-records/{id}/verify', { params: { path: { id } } })
          : await api.POST('/compliance-records/{id}/reject', { params: { path: { id } } });
      if (error) throw problemOf(error);
      await refresh();
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not record the decision'),
  });

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-teal-dark" aria-hidden="true" />
          {supplier.name}
        </span>
      }
      actions={<ComplianceBadge status={supplier.complianceStatus} />}
    >
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-muted">ABN</dt>
          <dd className="text-heading">{supplier.taxId ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted">Trades</dt>
          <dd className="text-heading">{supplier.trades?.length ? supplier.trades.join(', ') : '—'}</dd>
        </div>
        <div>
          <dt className="text-muted">Contact</dt>
          <dd className="text-heading">{[supplier.email, supplier.phone].filter(Boolean).join(' · ') || '—'}</dd>
        </div>
        <div>
          <dt className="text-muted">Bank account</dt>
          <dd className="text-heading">{supplier.bankAccount ? `•••• ${supplier.bankAccount.last4}` : 'Not set'}</dd>
          {supplier.pendingBankChange && (
            <dd className="mt-1 text-sm text-body">
              Change to •••• {supplier.pendingBankChange.last4} is waiting for a second approver (see Approvals).
            </dd>
          )}
          {supplier.bankAccount?.paymentHoldUntil && new Date(supplier.bankAccount.paymentHoldUntil).getTime() > Date.now() && (
            <dd className="mt-1 text-sm text-body">
              Payments are on hold until {new Date(supplier.bankAccount.paymentHoldUntil).toLocaleString()} after the recent bank details change.
            </dd>
          )}
        </div>
      </dl>

      <h3 className="mt-6 flex items-center gap-2 text-base font-semibold">
        <ShieldCheck className="h-4 w-4 text-teal-dark" aria-hidden="true" />
        Compliance records
      </h3>
      {err && (
        <p role="alert" className="vx-alert-error mt-3">
          {err}
        </p>
      )}
      {!canSeeRecords ? (
        <p className="mt-2 text-sm text-muted">You need compliance access to see this supplier’s records.</p>
      ) : records.isPending ? (
        <div className="mt-3">
          <Skeleton label="Loading compliance records" lines={2} />
        </div>
      ) : records.isError ? (
        <div className="mt-3">
          <ErrorState problem={problemOf(records.error)} onRetry={() => void records.refetch()} />
        </div>
      ) : (
        <>
          {records.data.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No compliance records yet.</p>
          ) : (
            <div className="vx-table-wrap mt-3">
              <table className="vx-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Number</th>
                    <th>Issuer</th>
                    <th className="text-right">Cover</th>
                    <th>Expires</th>
                    <th>Status</th>
                    {canVerify && <th>Review</th>}
                  </tr>
                </thead>
                <tbody>
                  {records.data.map((r) => (
                    <tr key={r.id}>
                      <td className="font-medium text-heading">{typeName(r.typeCode)}</td>
                      <td>{r.number ?? '—'}</td>
                      <td>{r.issuer ?? '—'}</td>
                      <td className="text-right tabular-nums">{r.coverCents != null ? <MoneyText cents={r.coverCents} currency={currency} /> : '—'}</td>
                      <td className="tabular-nums">{r.expiryDate ? String(r.expiryDate).slice(0, 10) : '—'}</td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      {canVerify && (
                        <td>
                          {r.status === 'pending_review' && (
                            <div className="flex gap-2">
                              <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: 'verify' })} aria-label={`Verify ${typeName(r.typeCode)}`}>
                                Verify
                              </button>
                              <button type="button" className="vx-btn vx-btn-secondary vx-btn-sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: 'reject' })} aria-label={`Reject ${typeName(r.typeCode)}`}>
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <form
            aria-label="Add compliance record"
            className="mt-4 grid gap-3 rounded-lg bg-surface-bg p-4 sm:grid-cols-3"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const form = e.currentTarget;
              addRecord.mutate(new FormData(form), { onSuccess: () => form.reset() });
            }}
          >
            <label className="vx-label">
              Type
              <select name="typeCode" className="vx-input mt-1 w-full" defaultValue="PUBLIC_LIABILITY">
                {COMPLIANCE_TYPES.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="vx-label">
              Policy or licence number
              <input name="number" maxLength={60} className="vx-input mt-1 w-full" />
            </label>
            <label className="vx-label">
              Issuer
              <input name="issuer" maxLength={120} className="vx-input mt-1 w-full" />
            </label>
            <label className="vx-label">
              Cover ({currency})
              <input name="cover" type="number" min="0" step="0.01" className="vx-input mt-1 w-full" />
            </label>
            <label className="vx-label">
              Expiry date
              <input name="expiryDate" type="date" className="vx-input mt-1 w-full" />
            </label>
            <div className="flex items-end">
              <button type="submit" className="vx-btn vx-btn-secondary" disabled={addRecord.isPending}>
                Add record
              </button>
            </div>
            <p className="text-xs text-muted sm:col-span-3">New records wait for review; the supplier stays blocked from assignment and payment until its required records are verified.</p>
          </form>
        </>
      )}
    </Panel>
  );
}

export function SuppliersPage() {
  const api = useApi();
  const perms = useMyPermissions();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [compliance, setCompliance] = useState('');
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [version, setVersion] = useState(0);

  const selected = useQuery({
    queryKey: ['common', 'supplier', selectedId, version],
    enabled: Boolean(selectedId),
    queryFn: async () => {
      const { data, error } = await api.GET('/suppliers/{id}', { params: { path: { id: selectedId! } } });
      if (error || !data) throw problemOf(error);
      return data satisfies SupplierRow;
    },
  });

  const fetchPage = async (req: { cursor?: string; limit: number; sort?: string }): Promise<PageResult<SupplierRow>> => {
    const q = { limit: req.limit, ...(req.cursor ? { cursor: req.cursor } : {}), ...(req.sort ? { sort: req.sort } : {}), ...(query ? { q: query } : {}), ...(compliance ? { complianceStatus: compliance } : {}) };
    const { data, error } = await api.GET('/suppliers', { params: { query: q as never } });
    if (error || !data) throw problemOf(error);
    const page = data satisfies { data?: SupplierRow[]; nextCursor?: string | null };
    return { data: page.data ?? [], nextCursor: page.nextCursor ?? null };
  };

  return (
    <Gate anyOf={['supplier.manage']}>
      <div className="space-y-5">
        <PageHeader
          title="Suppliers & compliance"
          description="One supplier register for Strata payments and FM work. A supplier who is not compliant cannot be assigned work or paid."
          actions={
            perms.has('supplier.manage') && (
              <button type="button" className="vx-btn vx-btn-primary" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New supplier
              </button>
            )
          }
        />

        {adding && (
          <Panel title="New supplier">
            <NewSupplierForm
              onCreated={(id) => {
                setAdding(false);
                setSelectedId(id);
                setVersion((v) => v + 1);
              }}
            />
          </Panel>
        )}

        <form
          role="search"
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <label className="vx-label">
            Search suppliers
            <input value={search} onChange={(e) => setSearch(e.target.value)} className="vx-input mt-1 w-64" placeholder="Name" />
          </label>
          <label className="vx-label">
            Compliance
            <select aria-label="Compliance status" value={compliance} onChange={(e) => setCompliance(e.target.value)} className="vx-input mt-1">
              <option value="">Any</option>
              <option value="compliant">Compliant</option>
              <option value="expiring">Expiring soon</option>
              <option value="non_compliant">Not compliant</option>
            </select>
          </label>
          <button type="submit" className="vx-btn vx-btn-secondary">
            Search
          </button>
        </form>

        <DataTable<SupplierRow>
          key={`${query}|${compliance}|${version}`}
          caption="Suppliers"
          rowKey={(r) => r.id}
          fetchPage={fetchPage}
          defaultSort="name"
          onRowClick={(r) => setSelectedId(r.id)}
          empty={<EmptyState title="No suppliers found" help={query || compliance ? 'Try another search or filter.' : 'Add the contractors and suppliers you work with.'} />}
          columns={[
            { key: 'name', header: 'Supplier', sortable: true, cell: (r) => <span className="font-medium text-heading">{r.name}</span> },
            { key: 'trades', header: 'Trades', cell: (r) => (r.trades?.length ? r.trades.join(', ') : '—') },
            { key: 'compliance', header: 'Compliance', cell: (r) => <ComplianceBadge status={r.complianceStatus} /> },
            { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
            {
              key: 'open',
              header: 'Details',
              cell: (r) => (
                <button type="button" className="vx-btn vx-btn-secondary vx-btn-sm" onClick={() => setSelectedId(r.id)} aria-label={`Open ${r.name}`}>
                  Open
                </button>
              ),
            },
          ]}
        />

        {selectedId &&
          (selected.isPending ? (
            <Skeleton label="Loading supplier" />
          ) : selected.isError ? (
            <ErrorState problem={problemOf(selected.error)} onRetry={() => void selected.refetch()} />
          ) : (
            <SupplierDetail supplier={selected.data} onChanged={() => setVersion((v) => v + 1)} />
          ))}
      </div>
    </Gate>
  );
}
