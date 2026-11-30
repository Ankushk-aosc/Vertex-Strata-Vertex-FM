/**
 * Vertex Owner Portal /portal (BACKEND_AUDIT M6; F-ST-12, docs/03-strata/OWNER_PORTAL_AND_COMMS.md) on the real API,
 * outside the staff shell, for owners, occupiers and committee members:
 * - Home (/portal/home): my lots with what is owed and Pay now (/portal/payments/intent → provider checkout); the
 *   committee fund summary (/portal/schemes/{id}/summary) for committee members.
 * - Levies: my lot ledger (/strata/lots/{id}/ledger, own lots only).
 * - Meetings: notices and ballots, voting (M3: /strata/my-meetings, /strata/meetings/{id}/ballot, /strata/motions/{id}/votes).
 * - Community: the scheme walls, posting and reporting (M4: /strata/schemes/{id}/wall, /strata/wall-posts/{id}/report).
 * One portal per tenant is the C-04 default (D-13), not signed off. Not built here: documents, contacts, service
 * requests, budget vs actual, invoice approvals (the shared Approvals screen serves committee approvers), profile and
 * preferences, PWA install and offline, tenant branding.
 */
import { EmptyState, ErrorState, Skeleton, formatMoney } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient, useRouter } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PaidBanner, checkoutRedirect } from './pay';
import { problemOf } from './shared';

type Money = { amountCents: number; currency: string };
interface HomeLot {
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  schemeId: string;
  schemeName: string;
  relation: 'owner' | 'occupier';
  outstanding: Money | null;
  overdue: Money | null;
  nextDueDate: string | null;
  openCharges: number;
  canPay: boolean;
}
interface Home {
  asAt: string;
  currency: string;
  lots: HomeLot[];
  committee: Array<{ schemeId: string; schemeName: string; position: string | null; summary: boolean }>;
}
interface Summary {
  schemeName: string;
  asAt: string;
  trustCash: Money;
  adminCash: Money;
  capitalWorksCash: Money;
  unassignedCash: Money;
  bankBalance: Money | null;
  bankStatementDate: string | null;
  investments: Money;
  schemeArrears: Money;
}
type Tab = 'home' | 'levies' | 'meetings' | 'community';

const fmt = (m: Money) => formatMoney(m.amountCents, m.currency);
const lotName = (l: { lotNumber: string; unitLabel: string | null }) => (l.unitLabel ? `${l.unitLabel} (lot ${l.lotNumber})` : `Lot ${l.lotNumber}`);
const errorText = (e: unknown, fallback: string) => {
  const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
  return p.errors?.map((x) => x.message).join('; ') || p.detail || fallback;
};

function useHome() {
  const api = useApi();
  return useQuery({
    queryKey: ['portal', 'home'],
    queryFn: async () => {
      const { data, error } = await api.GET('/portal/home');
      if (error || !data) throw problemOf(error);
      return data satisfies Home;
    },
  });
}

function PayNow({ lot }: { lot: HomeLot }) {
  const api = useApi();
  // One Idempotency-Key per attempt: a double-click reuses it; a failed attempt gets a fresh one.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [err, setErr] = useState<string>();
  const pay = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/portal/payments/intent', { params: { header: { 'Idempotency-Key': key } }, body: { lotId: lot.lotId } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => checkoutRedirect.go(d.checkoutUrl),
    onError: (e) => {
      setKey(crypto.randomUUID());
      setErr(errorText(e, 'The payment could not be started. Please try again.'));
    },
  });
  return (
    <div className="space-y-1">
      <button type="button" className="vx-btn-primary" disabled={pay.isPending} onClick={() => pay.mutate()} aria-label={`Pay ${lot.outstanding ? fmt(lot.outstanding) : ''} for ${lotName(lot)}`}>
        Pay now
      </button>
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

function CommitteeSummary({ schemeId }: { schemeId: string }) {
  const api = useApi();
  const s = useQuery({
    queryKey: ['portal', 'summary', schemeId],
    queryFn: async () => {
      const { data, error } = await api.GET('/portal/schemes/{id}/summary', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return data satisfies Summary;
    },
  });
  if (s.isPending) return <Skeleton label="Loading the fund summary" />;
  if (s.isError) return <ErrorState problem={problemOf(s.error)} onRetry={() => void s.refetch()} />;
  const d = s.data;
  const tiles: Array<[string, string, string?]> = [
    ['Trust cash', fmt(d.trustCash), d.unassignedCash.amountCents ? `${fmt(d.unassignedCash)} not yet split by fund` : undefined],
    ['Admin fund cash', fmt(d.adminCash)],
    ['Capital works fund cash', fmt(d.capitalWorksCash)],
    ['Bank balance', d.bankBalance ? fmt(d.bankBalance) : 'No statement yet', d.bankStatementDate ? `statement of ${d.bankStatementDate}` : undefined],
    ['Investments', fmt(d.investments)],
    ['Scheme arrears', fmt(d.schemeArrears)],
  ];
  return (
    <section className="vx-card space-y-3 p-5" aria-label={`Committee summary ${d.schemeName}`}>
      <h2 className="text-lg font-semibold">
        {d.schemeName} <span className="text-sm font-normal text-slate-600">· committee summary as at {d.asAt}</span>
      </h2>
      <dl className="grid gap-3 sm:grid-cols-3">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="rounded border border-slate-200 p-3">
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            {note ? <dd className="text-xs text-slate-600">{note}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

function HomeTab({ home }: { home: Home }) {
  if (home.lots.length === 0 && home.committee.length === 0) {
    return <EmptyState title="No lots linked to your account yet" help="Ask your strata manager to link your owner or tenant record to this login." />;
  }
  return (
    <div className="space-y-4">
      <ul className="grid gap-3 sm:grid-cols-2">
        {home.lots.map((l) => (
          <li key={l.lotId} className="vx-card space-y-2 p-4" aria-label={`${l.schemeName} ${lotName(l)}`}>
            <p className="text-sm text-slate-600">
              {l.schemeName} · {l.relation === 'owner' ? 'owner' : 'resident'}
            </p>
            <p className="text-lg font-semibold">{lotName(l)}</p>
            {l.outstanding ? (
              <>
                <p className="text-sm">
                  Owing: <span className="font-semibold tabular-nums">{fmt(l.outstanding)}</span>
                  {l.overdue && l.overdue.amountCents > 0 ? <span className="ml-2 text-red-700">({fmt(l.overdue)} overdue)</span> : null}
                </p>
                <p className="text-sm text-slate-600">{l.nextDueDate ? `Next due ${l.nextDueDate}` : 'Nothing else due'}</p>
                {l.canPay ? <PayNow lot={l} /> : null}
              </>
            ) : null}
          </li>
        ))}
      </ul>
      {home.committee
        .filter((c) => c.summary)
        .map((c) => (
          <CommitteeSummary key={c.schemeId} schemeId={c.schemeId} />
        ))}
    </div>
  );
}

function LeviesTab({ home }: { home: Home }) {
  const api = useApi();
  const owned = home.lots.filter((l) => l.relation === 'owner');
  const [lotId, setLotId] = useState(owned[0]?.lotId ?? '');
  const ledger = useQuery({
    queryKey: ['portal', 'ledger', lotId],
    enabled: Boolean(lotId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/lots/{id}/ledger', { params: { path: { id: lotId } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
  });
  if (!owned.length) return <EmptyState title="No levy account" help="Levies are shown to lot owners." />;
  return (
    <section className="vx-card space-y-3 p-5" aria-label="My levies">
      {owned.length > 1 ? (
        <label className="text-sm">
          Lot{' '}
          <select className="vx-input" value={lotId} onChange={(e) => setLotId(e.target.value)}>
            {owned.map((l) => (
              <option key={l.lotId} value={l.lotId}>
                {l.schemeName} · {lotName(l)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {ledger.isPending ? (
        <Skeleton label="Loading your ledger" />
      ) : ledger.isError ? (
        <ErrorState problem={problemOf(ledger.error)} onRetry={() => void ledger.refetch()} />
      ) : (ledger.data.lines ?? []).length === 0 ? (
        <EmptyState title="No levy transactions yet" />
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-600">
                <th className="py-1">Date</th>
                <th>Description</th>
                <th className="text-right">Charged</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {(ledger.data.lines ?? []).map((r, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1.5 tabular-nums">{r.date}</td>
                  <td>{r.description}</td>
                  <td className="text-right tabular-nums">{r.debit?.amountCents ? fmt(r.debit as Money) : ''}</td>
                  <td className="text-right tabular-nums">{r.credit?.amountCents ? fmt(r.credit as Money) : ''}</td>
                  <td className="text-right tabular-nums">{r.runningBalance ? fmt(r.runningBalance as Money) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ledger.data.closingBalance ? (
            <p className="text-sm">
              Balance: <span className="font-semibold tabular-nums">{fmt(ledger.data.closingBalance as Money)}</span>
              {ledger.data.closingBalance.amountCents! < 0 ? ' in credit' : ''}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function Ballot({ meetingId }: { meetingId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [err, setErr] = useState<string>();
  const ballot = useQuery({
    queryKey: ['portal', 'ballot', meetingId],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/meetings/{id}/ballot', { params: { path: { id: meetingId } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
  });
  const vote = useMutation({
    mutationFn: async (v: { motionId: string; lotId: string; choice: 'for' | 'against' | 'abstain' }) => {
      const { error } = await api.POST('/strata/motions/{id}/votes', { params: { path: { id: v.motionId } }, body: { lotId: v.lotId, choice: v.choice } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => {
      setErr(undefined);
      void qc.invalidateQueries({ queryKey: ['portal', 'ballot', meetingId] });
    },
    onError: (e) => setErr(errorText(e, 'Your vote could not be recorded')),
  });
  if (ballot.isPending) return <Skeleton label="Loading the ballot" />;
  if (ballot.isError) return <ErrorState problem={problemOf(ballot.error)} onRetry={() => void ballot.refetch()} />;
  const b = ballot.data;
  return (
    <div className="space-y-3">
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
      {b.motions.length === 0 ? <EmptyState title="No motions" /> : null}
      {b.motions.map((m) => (
        <article key={m.id} className="rounded border border-slate-200 p-3" aria-label={`Motion ${m.number} ${m.title}`}>
          <p className="font-medium">
            Motion {m.number}: {m.title} <span className="text-xs text-slate-600">({m.resolutionType} resolution{m.secretBallot ? ', secret ballot' : ''})</span>
          </p>
          {m.body ? <p className="whitespace-pre-line text-sm">{m.body}</p> : null}
          {m.status === 'open' ? (
            b.lots.map((l) => {
              const mine = (m.myVotes as Array<{ lotId: string; choice: string }>).find((v) => v.lotId === l.lotId)?.choice;
              return (
                <div key={l.lotId} className="mt-2 flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={`Vote for lot ${l.lotNumber} on motion ${m.number}`}>
                  <span>
                    Lot {l.lotNumber}
                    {l.viaProxy ? ' (as proxy)' : ''}:
                  </span>
                  {(['for', 'against', 'abstain'] as const).map((choice) => (
                    <button key={choice} type="button" aria-pressed={mine === choice} className={`rounded border px-2 py-1 text-xs ${mine === choice ? 'border-teal-dark bg-teal-pale' : 'border-slate-300'}`} disabled={vote.isPending} onClick={() => vote.mutate({ motionId: m.id, lotId: l.lotId, choice })}>
                      {choice === 'for' ? 'For' : choice === 'against' ? 'Against' : 'Abstain'}
                    </button>
                  ))}
                  {mine ? <span className="text-xs text-slate-600">you voted {mine}; you can change it until voting closes</span> : null}
                </div>
              );
            })
          ) : (
            <p className="text-xs text-slate-600">{m.status === 'draft' ? 'Voting opens at the meeting.' : `Result: ${m.status}`}</p>
          )}
        </article>
      ))}
    </div>
  );
}

function MeetingsTab() {
  const api = useApi();
  const [open, setOpen] = useState<string>();
  const meetings = useQuery({
    queryKey: ['portal', 'meetings'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/my-meetings');
      if (error || !data) throw problemOf(error);
      return data.data;
    },
  });
  if (meetings.isPending) return <Skeleton label="Loading meetings" />;
  if (meetings.isError) return <ErrorState problem={problemOf(meetings.error)} onRetry={() => void meetings.refetch()} />;
  if (meetings.data.length === 0) return <EmptyState title="No meetings to vote in" help="Meetings appear here once notice is issued." />;
  return (
    <section className="space-y-3" aria-label="Meetings">
      {meetings.data.map((m) => (
        <div key={m.id} className="vx-card space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {m.type.toUpperCase()} · {new Date(m.scheduledAt).toLocaleString()} · {m.mode}
              {m.location ? ` · ${m.location}` : ''} <span className="text-xs text-slate-600">({m.status === 'open' ? 'voting open' : 'notice issued'})</span>
            </p>
            <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? undefined : m.id)}>
              {open === m.id ? 'Hide ballot' : 'Open ballot'}
            </button>
          </div>
          {open === m.id ? <Ballot meetingId={m.id} /> : null}
        </div>
      ))}
    </section>
  );
}

function Wall({ schemeId, wall }: { schemeId: string; wall: 'community' | 'committee' }) {
  const api = useApi();
  const qc = useQueryClient();
  const [err, setErr] = useState<string>();
  const [note, setNote] = useState<string>();
  const posts = useQuery({
    queryKey: ['portal', 'wall', schemeId, wall],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/wall', { params: { path: { id: schemeId }, query: { wall } } });
      if (error || !data) throw problemOf(error);
      return data.data;
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['portal', 'wall', schemeId, wall] });
  const post = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await api.POST('/strata/schemes/{id}/wall', { params: { path: { id: schemeId } }, body: { wall, body } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => {
      setErr(undefined);
      refresh();
    },
    onError: (e) => setErr(errorText(e, 'Your post could not be published')),
  });
  const report = useMutation({
    mutationFn: async (postId: string) => {
      const { data, error } = await api.POST('/strata/wall-posts/{id}/report', { params: { path: { id: postId } }, body: {} });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => {
      setErr(undefined);
      setNote(d.alreadyReported ? 'You have already reported this post.' : 'Thanks, the post was reported to the strata manager.');
      refresh();
    },
    onError: (e) => setErr(errorText(e, 'The post could not be reported')),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get('body') ?? '').trim();
    if (body) post.mutate(body, { onSuccess: () => form.reset() });
  };
  return (
    <section className="vx-card space-y-3 p-5" aria-label={wall === 'committee' ? 'Committee wall' : 'Community wall'}>
      <form onSubmit={submit} aria-label={`Post on the ${wall} wall`} className="space-y-2">
        <label className="block text-sm">
          New post
          <textarea name="body" required maxLength={4000} rows={3} className="vx-input mt-1 w-full" />
        </label>
        <button type="submit" className="vx-btn-primary" disabled={post.isPending}>
          Post
        </button>
      </form>
      {err ? (
        <p role="alert" className="text-sm text-red-700">
          {err}
        </p>
      ) : null}
      {note ? (
        <p role="status" className="text-sm text-slate-700">
          {note}
        </p>
      ) : null}
      {posts.isPending ? (
        <Skeleton label="Loading posts" />
      ) : posts.isError ? (
        <ErrorState problem={problemOf(posts.error)} onRetry={() => void posts.refetch()} />
      ) : posts.data.length === 0 ? (
        <EmptyState title="No posts yet" />
      ) : (
        <ul className="space-y-2">
          {posts.data.map((p) => (
            <li key={p.id} className="rounded border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium">
                  {p.authorName}
                  {p.pinned ? <span className="ml-2 text-xs text-teal-dark">pinned</span> : null}
                  <span className="ml-2 text-xs font-normal text-slate-600">{new Date(p.createdAt).toLocaleDateString()}</span>
                </p>
                <button type="button" className="text-xs text-slate-600 underline" onClick={() => report.mutate(p.id)} aria-label={`Report post by ${p.authorName}`}>
                  Report
                </button>
              </div>
              <p className="whitespace-pre-line text-sm">{p.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CommunityTab({ home }: { home: Home }) {
  const schemes = [...new Map(home.lots.map((l) => [l.schemeId, l.schemeName])).entries()];
  for (const c of home.committee) if (!schemes.some(([id]) => id === c.schemeId)) schemes.push([c.schemeId, c.schemeName]);
  const [schemeId, setSchemeId] = useState(schemes[0]?.[0] ?? '');
  const onCommittee = home.committee.some((c) => c.schemeId === schemeId);
  if (!schemes.length) return <EmptyState title="No community yet" help="The walls of your schemes appear here." />;
  return (
    <div className="space-y-4">
      {schemes.length > 1 ? (
        <label className="text-sm">
          Scheme{' '}
          <select className="vx-input" value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            {schemes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Wall key={`${schemeId}-community`} schemeId={schemeId} wall="community" />
      {onCommittee ? <Wall key={`${schemeId}-committee`} schemeId={schemeId} wall="committee" /> : null}
    </div>
  );
}

function PortalScreen() {
  const router = useRouter();
  const search = router.state.location.search as Record<string, unknown>;
  const paid = search.paid !== undefined && String(search.paid) !== '0';
  const api = useApi();
  // The portal has no staff shell, which is what loads GET /me elsewhere: load it here (same cache key).
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data, error } = await api.GET('/me');
      if (error || !data) throw problemOf(error);
      return data;
    },
  });
  const perms = new Set<string>(me.data?.permissions ?? []);
  const home = useHome();
  const [tab, setTab] = useState<Tab>('home');
  const tabs: Array<[Tab, string]> = [
    ['home', 'Home'],
    ['levies', 'Levies'],
    ...(perms.has('strata.vote.cast') ? ([['meetings', 'Meetings']] as Array<[Tab, string]>) : []),
    ...(perms.has('strata.wall.post') ? ([['community', 'Community']] as Array<[Tab, string]>) : []),
  ];
  const logout = () => void (router.options.context as { auth: { logout(): Promise<void> } }).auth.logout();
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between p-4">
          <p className="text-lg font-semibold text-heading">Vertex Owner Portal</p>
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm" onClick={logout}>
            Sign out
          </button>
        </div>
        <nav aria-label="Portal" className="mx-auto flex max-w-4xl gap-1 px-4">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} className={`border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-teal-dark font-semibold text-heading' : 'border-transparent text-slate-600'}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <h1 className="text-2xl font-semibold text-heading">{tabs.find(([k]) => k === tab)?.[1]}</h1>
        {paid ? <PaidBanner /> : null}
        {home.isPending ? (
          <Skeleton label="Loading your portal" />
        ) : home.isError ? (
          <ErrorState problem={problemOf(home.error)} onRetry={() => void home.refetch()} />
        ) : tab === 'home' ? (
          <HomeTab home={home.data} />
        ) : tab === 'levies' ? (
          <LeviesTab home={home.data} />
        ) : tab === 'meetings' ? (
          <MeetingsTab />
        ) : (
          <CommunityTab home={home.data} />
        )}
      </main>
    </div>
  );
}

export const PortalPage = () => <PortalScreen />;
