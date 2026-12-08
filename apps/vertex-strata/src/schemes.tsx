/**
 * Strata Schemes, Lots, and Owners (Contacts + Ownerships) staff screens (VX-063).
 */
import {
  DataTable,
  EmptyState,
  ErrorState,
  NotFoundState,
  PageTitle,
  Skeleton,
  StatusBadge,
  type Column,
  type PageResult,
} from '@vertex/shared-ui';
import { useApi, useMutation, useParams, useQuery, useQueryClient, useRouter } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PermissionGate, problemOf, usePermissions, type SchemeOption, allPages } from './shared';

interface LotRow {
  id: string;
  lotNumber: string;
  unitLabel?: string | null;
  lotType?: string;
  entitlement: number;
  crn?: string;
}

interface OwnershipRow {
  id: string;
  lotId: string;
  contactId: string;
  contactName?: string | null;
  validFrom: string;
  validTo?: string | null;
  sharePct?: number;
  ownershipType?: string;
}

/** GET /contacts item (contacts.controller.ts contactDto). The API has no displayName; it is built here. */
interface ContactRow {
  id: string;
  kind: string;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
}

const contactLabel = (c: ContactRow) =>
  (c.kind === 'company' ? c.companyName : [c.firstName, c.lastName].filter(Boolean).join(' ')) || c.email || c.id;

const SCHEME_COLS: Column<SchemeOption>[] = [
  { key: 'name', header: 'Scheme', sortable: true, cell: (r) => <span className="font-medium">{r.name}</span> },
  { key: 'registrationNo', header: 'Registration' },
  { key: 'jurisdiction', header: 'Jurisdiction' },
  { key: 'levyFrequency', header: 'Levy cycle' },
  { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status ?? 'active'} /> },
];

function NewSchemeForm({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const api = useApi();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      const f = new FormData(e.currentTarget);
      const { error: err } = await api.POST('/strata/schemes', {
        body: {
          name: String(f.get('name')),
          registrationNo: String(f.get('registrationNo')),
          jurisdiction: String(f.get('jurisdiction')),
          levyFrequency: String(f.get('levyFrequency')) as 'monthly' | 'quarterly' | 'half_yearly' | 'annual',
          firstDueDate: String(f.get('firstDueDate')),
          address: {
            line1: String(f.get('line1') || ''),
            suburb: String(f.get('suburb') || ''),
            state: String(f.get('state') || ''),
            postcode: String(f.get('postcode') || ''),
          },
        },
      });
      if (err) return setError(problemOf(err).detail ?? 'Could not create scheme');
      onCreated();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="vx-card space-y-3 p-5">
      <h2 className="text-lg font-semibold text-heading">New scheme</h2>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm">
          Name
          <input name="name" required className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          Registration No
          <input name="registrationNo" required placeholder="SP-12345" className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          Jurisdiction
          <input name="jurisdiction" defaultValue="AU-QLD" required className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          Levy frequency
          <select name="levyFrequency" defaultValue="quarterly" className="vx-input mt-1 w-full">
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="half_yearly">Half-yearly</option>
            <option value="annual">Annual</option>
          </select>
        </label>
        <label className="text-sm">
          First due date
          <input name="firstDueDate" type="date" required defaultValue="2026-07-01" className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          Street address
          <input name="line1" placeholder="10 Harbour St" className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          Suburb
          <input name="suburb" className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          State
          <input name="state" defaultValue="QLD" className="vx-input mt-1 w-full" />
        </label>
        <label className="text-sm">
          Postcode
          <input name="postcode" defaultValue="4000" className="vx-input mt-1 w-full" />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="vx-btn vx-btn-primary">
          {busy ? 'Creating…' : 'Create scheme'}
        </button>
        <button type="button" onClick={onCancel} className="vx-btn vx-btn-secondary">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function SchemesPage() {
  const api = useApi();
  const qc = useQueryClient();
  const router = useRouter();
  const perms = usePermissions();
  const [creating, setCreating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <PermissionGate anyOf={['strata.scheme.read']}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <PageTitle>Schemes</PageTitle>
          {perms.has('strata.scheme.manage') && !creating && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
            >
              New scheme
            </button>
          )}
        </div>

        {creating && (
          <NewSchemeForm
            onCreated={() => {
              setCreating(false);
              setRefreshKey((k) => k + 1);
              void qc.invalidateQueries({ queryKey: ['strata', 'schemes'] });
            }}
            onCancel={() => setCreating(false)}
          />
        )}

        <DataTable<SchemeOption>
          key={refreshKey}
          caption="Strata schemes"
          columns={SCHEME_COLS}
          rowKey={(r) => r.id}
          defaultSort="name"
          onRowClick={(r) => void router.navigate({ to: `/app/strata/schemes/${r.id}` })}
          empty={
            <EmptyState
              title="No schemes yet"
              help="Create a strata scheme to manage lots, owners, budgets, and levies."
            />
          }
          fetchPage={async ({ cursor, sort, limit }) => {
            const { data, error } = await api.GET('/strata/schemes', {
              params: { query: { cursor, sort, limit } },
            });
            if (error || !data) throw problemOf(error);
            const body = data as { data?: SchemeOption[]; nextCursor?: string | null };
            return { data: body.data ?? [], nextCursor: body.nextCursor ?? null } as PageResult<SchemeOption>;
          }}
        />
      </div>
    </PermissionGate>
  );
}

export function SchemeDetailPage() {
  const { schemeId } = useParams({ strict: false }) as { schemeId: string };
  const api = useApi();
  const qc = useQueryClient();
  const perms = usePermissions();
  const [selectedLot, setSelectedLot] = useState<LotRow | null>(null);
  const [lotErr, setLotErr] = useState<string>();
  const [ownerErr, setOwnerErr] = useState<string>();

  const scheme = useQuery({
    queryKey: ['strata', 'scheme', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return data satisfies SchemeOption;
    },
  });

  const lots = useQuery({
    queryKey: ['strata', 'lots', schemeId],
    enabled: perms.has('strata.lot.read'),
    queryFn: async () => {
      return allPages<LotRow>((query) => api.GET('/strata/schemes/{id}/lots', { params: { path: { id: schemeId }, query: query as never } }));
    },
  });

  const ownerships = useQuery({
    queryKey: ['strata', 'ownerships', selectedLot?.id],
    enabled: Boolean(selectedLot?.id && perms.has('strata.contact.manage')),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/lots/{id}/ownerships', { params: { path: { id: selectedLot!.id } } });
      if (error || !data) throw problemOf(error);
      return ((data as { data?: OwnershipRow[] }).data ?? []) as OwnershipRow[];
    },
  });

  const contacts = useQuery({
    queryKey: ['common', 'contacts'],
    enabled: Boolean(selectedLot?.id && perms.has('strata.contact.manage')),
    queryFn: async () => {
      // Every page, not the default 25 (audit: pickers stopped at 25 contacts).
      return allPages<ContactRow>((query) => api.GET('/contacts', { params: { query: query as never } }));
    },
  });

  const createLot = useMutation({
    mutationFn: async (f: FormData) => {
      setLotErr(undefined);
      const { error } = await api.POST('/strata/schemes/{id}/lots', {
        params: { path: { id: schemeId } },
        body: {
          lotNumber: String(f.get('lotNumber')),
          unitLabel: String(f.get('unitLabel') || ''),
          entitlement: Number(f.get('entitlement')),
          lotType: String(f.get('lotType') || 'residential') as 'residential' | 'commercial' | 'parking' | 'storage',
        },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'lots', schemeId] });
    },
    onError: (err) => setLotErr(problemOf(err).detail ?? 'Could not add lot'),
  });

  const assignOwner = useMutation({
    mutationFn: async (f: FormData) => {
      if (!selectedLot) return;
      setOwnerErr(undefined);
      const { error } = await api.POST('/strata/lots/{id}/ownerships', {
        params: { path: { id: selectedLot.id } },
        body: {
          contactId: String(f.get('contactId')),
          validFrom: String(f.get('validFrom')),
          ownershipType: String(f.get('ownershipType')) as 'owner_occupier' | 'investor' | 'company',
          sharePct: Number(f.get('sharePct') || 100),
          endCurrentOwnership: true,
        },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'ownerships', selectedLot.id] });
    },
    onError: (err) => setOwnerErr(problemOf(err).detail ?? 'Could not assign owner'),
  });

  const endOwnership = useMutation({
    mutationFn: async (ownershipId: string) => {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await api.POST('/strata/ownerships/{id}/end', {
        params: { path: { id: ownershipId } },
        body: { validTo: today },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['strata', 'ownerships', selectedLot?.id] });
    },
    onError: (err) => setOwnerErr(problemOf(err).detail ?? 'Could not end ownership'),
  });

  if (!perms.has('strata.scheme.read')) return <NotFoundState />;
  if (scheme.isPending) return <Skeleton label="Loading scheme" />;
  if (scheme.isError) {
    const p = problemOf(scheme.error);
    return p.status === 404 ? <NotFoundState /> : <ErrorState problem={p} onRetry={() => void scheme.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <PageTitle>{scheme.data.name}</PageTitle>
          <p className="text-sm text-slate-600">
            Registration: {scheme.data.registrationNo} · Cycle: {scheme.data.levyFrequency ?? '—'}
          </p>
        </div>
        <StatusBadge status={scheme.data.status ?? 'active'} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-heading">Lots</h2>
        {!perms.has('strata.lot.read') ? (
          <EmptyState title="Lots access restricted" help="You do not have permission to view lots." />
        ) : lots.isPending ? (
          <Skeleton label="Loading lots" />
        ) : lots.isError ? (
          <ErrorState problem={problemOf(lots.error)} onRetry={() => void lots.refetch()} />
        ) : lots.data.length === 0 ? (
          <EmptyState title="No lots in this scheme" help="Add a lot below to assign owners and apportion levies." />
        ) : (
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead>
                <tr>
                  <th className="px-4 py-2">Lot</th>
                  <th className="px-4 py-2">Unit</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2 text-right">Entitlement</th>
                  <th className="px-4 py-2">CRN</th>
                  <th className="px-4 py-2">Owners</th>
                </tr>
              </thead>
              <tbody>
                {lots.data.map((l) => (
                  <tr key={l.id} className={selectedLot?.id === l.id ? 'bg-slate-50' : ''}>
                    <td className="px-4 py-2 font-medium">Lot {l.lotNumber}</td>
                    <td className="px-4 py-2">{l.unitLabel ?? '—'}</td>
                    <td className="px-4 py-2">{l.lotType ?? 'residential'}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{l.entitlement}</td>
                    <td className="px-4 py-2 font-mono text-xs">{l.crn ?? '—'}</td>
                    <td className="px-4 py-2">
                      {perms.has('strata.contact.manage') && (
                        <button
                          type="button"
                          onClick={() => setSelectedLot(l)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-100"
                        >
                          Manage owners
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {perms.has('strata.scheme.manage') && (
          <form onSubmit={(e) => { e.preventDefault(); createLot.mutate(new FormData(e.currentTarget)); e.currentTarget.reset(); }} className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 bg-white p-4">
            <div className="w-full text-sm font-medium">Add lot</div>
            {lotErr && <p role="alert" className="w-full text-sm text-red-700">{lotErr}</p>}
            <label className="text-sm">
              Lot number
              <input name="lotNumber" required className="vx-input mt-1 block w-28" />
            </label>
            <label className="text-sm">
              Unit label
              <input name="unitLabel" placeholder="Unit 1" className="vx-input mt-1 block w-36" />
            </label>
            <label className="text-sm">
              Entitlement
              <input name="entitlement" type="number" min={1} required defaultValue={100} className="vx-input mt-1 block w-28" />
            </label>
            <label className="text-sm">
              Type
              <select name="lotType" defaultValue="residential" className="vx-input mt-1 block">
                <option value="residential">Residential</option>
                <option value="commercial">Commercial</option>
                <option value="parking">Parking</option>
                <option value="storage">Storage</option>
              </select>
            </label>
            <button type="submit" disabled={createLot.isPending} className="vx-btn vx-btn-primary">
              {createLot.isPending ? 'Adding…' : 'Add lot'}
            </button>
          </form>
        )}
      </section>

      {selectedLot && perms.has('strata.contact.manage') && (
        <section className="vx-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-heading">Owners — Lot {selectedLot.lotNumber}</h2>
            <button type="button" onClick={() => setSelectedLot(null)} className="text-sm underline">
              Close
            </button>
          </div>
          {ownerErr && <p role="alert" className="text-sm text-red-700">{ownerErr}</p>}
          {ownerships.isPending ? (
            <Skeleton label="Loading ownerships" />
          ) : ownerships.isError ? (
            <ErrorState problem={problemOf(ownerships.error)} onRetry={() => void ownerships.refetch()} />
          ) : ownerships.data.length === 0 ? (
            <EmptyState title="No owners recorded for this lot" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {ownerships.data.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-medium">{o.contactName || o.contactId}</span>{' '}
                    <span className="text-slate-600">
                      ({o.ownershipType ?? 'owner'}, {o.sharePct ?? 100}% · from {o.validFrom}
                      {o.validTo ? ` to ${o.validTo}` : ''})
                    </span>
                  </div>
                  {!o.validTo && (
                    <button
                      type="button"
                      onClick={() => endOwnership.mutate(o.id)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      End ownership
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={(e) => { e.preventDefault(); assignOwner.mutate(new FormData(e.currentTarget)); }} className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-3">
            <label className="text-sm">
              Contact
              <select name="contactId" required className="vx-input mt-1 block">
                <option value="">Select contact…</option>
                {(contacts.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {contactLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Valid from
              <input name="validFrom" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="vx-input mt-1 block" />
            </label>
            <label className="text-sm">
              Type
              <select name="ownershipType" defaultValue="owner_occupier" className="vx-input mt-1 block">
                <option value="owner_occupier">Owner occupier</option>
                <option value="investor">Investor</option>
                <option value="company">Company</option>
              </select>
            </label>
            <label className="text-sm">
              Share %
              <input name="sharePct" type="number" min={1} max={100} defaultValue={100} className="vx-input mt-1 block w-20" />
            </label>
            <button type="submit" disabled={assignOwner.isPending} className="vx-btn vx-btn-primary">
              Assign owner
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

export function OwnersPage() {
  const api = useApi();
  const qc = useQueryClient();
  const [err, setErr] = useState<string>();

  const contacts = useQuery({
    queryKey: ['common', 'contacts'],
    queryFn: async () => {
      // Every page, not the default 25 (audit: pickers stopped at 25 contacts).
      return allPages<ContactRow>((query) => api.GET('/contacts', { params: { query: query as never } }));
    },
  });

  const createContact = useMutation({
    mutationFn: async (f: FormData) => {
      setErr(undefined);
      const { error } = await api.POST('/contacts', {
        body: {
          kind: 'person',
          firstName: String(f.get('firstName')),
          lastName: String(f.get('lastName')),
          // Optional fields are left out when blank: the API rejects an empty email (BACKEND_AUDIT B4).
          ...(String(f.get('email') ?? '').trim() ? { email: String(f.get('email')).trim() } : {}),
          ...(String(f.get('phone') ?? '').trim() ? { phone: String(f.get('phone')).trim() } : {}),
        },
      });
      if (error) throw problemOf(error);
      await qc.invalidateQueries({ queryKey: ['common', 'contacts'] });
    },
    onError: (e) => setErr(problemOf(e).detail ?? 'Could not create contact'),
  });

  return (
    <PermissionGate anyOf={['strata.contact.manage']}>
      <div className="space-y-6">
        <PageTitle>Owners & contacts</PageTitle>

        <form onSubmit={(e) => { e.preventDefault(); createContact.mutate(new FormData(e.currentTarget)); e.currentTarget.reset(); }} className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 bg-white p-4">
          <div className="w-full text-sm font-medium">New owner contact</div>
          {err && <p role="alert" className="w-full text-sm text-red-700">{err}</p>}
          <label className="text-sm">
            First name
            <input name="firstName" required className="vx-input mt-1 block" />
          </label>
          <label className="text-sm">
            Last name
            <input name="lastName" required className="vx-input mt-1 block" />
          </label>
          <label className="text-sm">
            Email
            <input name="email" type="email" className="vx-input mt-1 block" />
          </label>
          <label className="text-sm">
            Phone
            <input name="phone" className="vx-input mt-1 block" />
          </label>
          <button type="submit" disabled={createContact.isPending} className="vx-btn vx-btn-primary">
            {createContact.isPending ? 'Saving…' : 'Add contact'}
          </button>
        </form>

        {contacts.isPending ? (
          <Skeleton label="Loading contacts" />
        ) : contacts.isError ? (
          <ErrorState problem={problemOf(contacts.error)} onRetry={() => void contacts.refetch()} />
        ) : contacts.data.length === 0 ? (
          <EmptyState title="No contacts yet" help="Add an owner contact above, then assign them to a lot." />
        ) : (
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead>
                <tr>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Kind</th>
                  <th className="px-4 py-2">Email</th>
                  <th className="px-4 py-2">Phone</th>
                </tr>
              </thead>
              <tbody>
                {contacts.data.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-medium">{contactLabel(c)}</td>
                    <td className="px-4 py-2">{c.kind}</td>
                    <td className="px-4 py-2">{c.email ?? '—'}</td>
                    <td className="px-4 py-2">{c.phone ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PermissionGate>
  );
}
