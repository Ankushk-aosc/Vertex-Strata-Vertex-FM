/**
 * Strata Meetings (BACKEND_AUDIT M3; F-ST-10) on the real API: meetings of a scheme, motions, proxies, attendance and
 * quorum, the lifecycle (notice → open → close → minutes), staff-recorded votes and the results. Voting rules are the
 * D-05 defaults (not signed off), shown on screen. Owners vote in the owner portal (M6), through the same API.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PermissionGate, allPages, problemOf } from './shared';

// Screen types; each API result is checked against them with `satisfies`, so they cannot drift from OPENAPI.yaml.
type MeetingStatus = 'draft' | 'notice_issued' | 'open' | 'closed' | 'minutes_published' | 'cancelled';
interface Meeting {
  id: string;
  type: 'agm' | 'egm' | 'committee';
  scheduledAt: string;
  mode: 'online' | 'onsite' | 'hybrid';
  location: string | null;
  recordDate: string | null;
  quorumPct: number;
  status: MeetingStatus;
}
interface MotionRow {
  id: string;
  number: number;
  title: string;
  resolutionType: 'ordinary' | 'special' | 'unanimous' | 'committee';
  weighting: 'per_lot' | 'entitlement';
  secretBallot: boolean;
  status: 'draft' | 'open' | 'carried' | 'lost';
  votesRecorded: number;
  result: { for: number; against: number; abstain: number; votesCast: number; outcome: 'carried' | 'lost' } | null;
}
interface MeetingDetail extends Meeting {
  motions: MotionRow[];
  proxies: Array<{ id: string; lotNumber: string; proxyName: string | null }>;
  attendance: Array<{ lotId: string; lotNumber: string }>;
  quorum: { representedLots: number; totalLots: number; quorumPct: number; met: boolean };
}

const TYPE_LABEL: Record<Meeting['type'], string> = { agm: 'AGM', egm: 'EGM', committee: 'Committee meeting' };
const STATUS_LABEL: Record<MeetingStatus, string> = { draft: 'draft', notice_issued: 'notice issued', open: 'open', closed: 'closed', minutes_published: 'minutes published', cancelled: 'cancelled' };
/** Lifecycle buttons per state (the API enforces the same rules: meetings.rules.ts). */
const NEXT: Record<MeetingStatus, Array<{ to: MeetingStatus; label: string }>> = {
  draft: [{ to: 'notice_issued', label: 'Issue notice' }, { to: 'cancelled', label: 'Cancel meeting' }],
  notice_issued: [{ to: 'open', label: 'Open meeting' }, { to: 'cancelled', label: 'Cancel meeting' }],
  open: [{ to: 'closed', label: 'Close meeting and count votes' }],
  closed: [{ to: 'minutes_published', label: 'Publish minutes' }],
  minutes_published: [],
  cancelled: [],
};
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
const errorText = (e: unknown, fallback: string) => {
  const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
  return p.errors?.map((x) => x.message).join('; ') || p.detail || fallback;
};

function useSchemeLots(schemeId: string) {
  const api = useApi();
  return useQuery({
    queryKey: ['strata', 'lots', schemeId, 'meeting'],
    queryFn: () => allPages<{ id: string; lotNumber: string; unitLabel?: string | null }>((query) => api.GET('/strata/schemes/{id}/lots', { params: { path: { id: schemeId }, query: query as never } })),
  });
}

function NewMeetingForm({ schemeId, onCreated }: { schemeId: string; onCreated: (id: string) => void }) {
  const api = useApi();
  const [err, setErr] = useState<string>();
  const create = useMutation({
    mutationFn: async (body: { type: Meeting['type']; scheduledAt: string; mode: Meeting['mode']; location?: string; quorumPct?: number }) => {
      const { data, error } = await api.POST('/strata/schemes/{id}/meetings', { params: { path: { id: schemeId } }, body });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => onCreated(d.id),
    onError: (e) => setErr(errorText(e, 'Could not create the meeting')),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const local = String(f.get('scheduledAt') ?? '');
    if (!local) return setErr('Choose the meeting date and time');
    const location = String(f.get('location') ?? '').trim();
    const quorum = Number(f.get('quorumPct') || 25);
    create.mutate({ type: f.get('type') as Meeting['type'], scheduledAt: new Date(local).toISOString(), mode: f.get('mode') as Meeting['mode'], ...(location ? { location } : {}), quorumPct: quorum });
  };
  return (
    <form onSubmit={submit} aria-label="New meeting" className="vx-card flex flex-wrap items-end gap-3 p-5">
      <label className="block text-sm">
        Type
        <select name="type" className="vx-input mt-1">
          <option value="agm">AGM</option>
          <option value="egm">EGM</option>
          <option value="committee">Committee meeting</option>
        </select>
      </label>
      <label className="block text-sm">
        Date and time
        <input name="scheduledAt" type="datetime-local" required className="vx-input mt-1" />
      </label>
      <label className="block text-sm">
        Mode
        <select name="mode" className="vx-input mt-1">
          <option value="hybrid">Hybrid</option>
          <option value="onsite">Onsite</option>
          <option value="online">Online</option>
        </select>
      </label>
      <label className="block text-sm">
        Location
        <input name="location" maxLength={300} className="vx-input mt-1" />
      </label>
      <label className="block text-sm">
        Quorum (% of lots)
        <input name="quorumPct" type="number" min={1} max={100} defaultValue={25} className="vx-input mt-1 w-24" />
      </label>
      <button type="submit" disabled={create.isPending} className="rounded bg-teal-dark px-3 py-2 text-sm text-white">
        Create meeting
      </button>
      {err ? <p role="alert" className="w-full text-sm text-red-700">{err}</p> : null}
    </form>
  );
}

function MeetingPanel({ id, schemeId }: { id: string; schemeId: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const lots = useSchemeLots(schemeId);
  const [msg, setMsg] = useState<{ role: 'status' | 'alert'; text: string }>();
  const detail = useQuery({
    queryKey: ['strata', 'meeting', id],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/meetings/{id}', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data satisfies MeetingDetail;
    },
  });
  const contacts = useQuery({
    queryKey: ['contacts', 'proxy-options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/contacts', { params: { query: { limit: 100 } as never } });
      if (error || !data) throw problemOf(error);
      return (data as { data: Array<{ id: string; displayName?: string | null; firstName?: string | null; lastName?: string | null; companyName?: string | null }> }).data;
    },
  });
  const done = (text: string) => {
    setMsg({ role: 'status', text });
    void qc.invalidateQueries({ queryKey: ['strata', 'meeting', id] });
    void qc.invalidateQueries({ queryKey: ['strata', 'meetings', schemeId] });
  };
  const fail = (fallback: string) => (e: unknown) => setMsg({ role: 'alert', text: errorText(e, fallback) });
  const move = useMutation({
    mutationFn: async (to: MeetingStatus) => {
      const { error } = await api.POST('/strata/meetings/{id}/transitions', { params: { path: { id } }, body: { to: to as 'open' } });
      if (error) throw problemOf(error);
      return to;
    },
    onSuccess: (to) => done(`Meeting ${STATUS_LABEL[to]}.`),
    onError: fail('Could not update the meeting'),
  });
  const addMotion = useMutation({
    mutationFn: async (body: { title: string; resolutionType: MotionRow['resolutionType']; weighting: MotionRow['weighting']; secretBallot: boolean }) => {
      const { error } = await api.POST('/strata/meetings/{id}/motions', { params: { path: { id } }, body });
      if (error) throw problemOf(error);
    },
    onSuccess: () => done('Motion added.'),
    onError: fail('Could not add the motion'),
  });
  const lodgeProxy = useMutation({
    mutationFn: async (body: { grantorLotId: string; proxyContactId: string }) => {
      const { error } = await api.POST('/strata/meetings/{id}/proxies', { params: { path: { id } }, body });
      if (error) throw problemOf(error);
    },
    onSuccess: () => done('Proxy lodged.'),
    onError: fail('Could not lodge the proxy'),
  });
  const attend = useMutation({
    mutationFn: async (lotIds: string[]) => {
      const { error } = await api.POST('/strata/meetings/{id}/attendance', { params: { path: { id } }, body: { lotIds } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => done('Attendance recorded.'),
    onError: fail('Could not record attendance'),
  });
  const recordVote = useMutation({
    mutationFn: async (v: { motionId: string; lotId: string; choice: 'for' | 'against' | 'abstain' }) => {
      const { error } = await api.POST('/strata/motions/{id}/recorded-votes', { params: { path: { id: v.motionId } }, body: { lotId: v.lotId, choice: v.choice } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => done('Vote recorded.'),
    onError: fail('Could not record the vote'),
  });

  if (detail.isPending) return <Skeleton label="Loading meeting" />;
  if (detail.isError) return <ErrorState problem={detail.error as never} onRetry={() => void detail.refetch()} />;
  const m = detail.data;
  const lotOptions = lots.data ?? [];
  const present = new Set(m.attendance.map((a) => a.lotId));
  const contactName = (c: { displayName?: string | null; firstName?: string | null; lastName?: string | null; companyName?: string | null }) => c.displayName || c.companyName || [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Contact';

  return (
    <section className="vx-card space-y-5 p-5" aria-label={`${TYPE_LABEL[m.type]} ${when(m.scheduledAt)}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {TYPE_LABEL[m.type]} · {when(m.scheduledAt)} <span className="text-sm font-normal text-slate-600">({STATUS_LABEL[m.status]})</span>
          </h2>
          <p className="text-sm text-slate-600">
            {m.mode}
            {m.location ? ` · ${m.location}` : ''}
            {m.recordDate ? ` · record date ${m.recordDate}` : ''}
          </p>
          <p className="text-sm">
            Quorum: {m.quorum.representedLots} of {m.quorum.totalLots} lots represented (needs {m.quorum.quorumPct}%) — {m.quorum.met ? 'met' : 'not met'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {NEXT[m.status].map((n) => (
            <button key={n.to} type="button" disabled={move.isPending} onClick={() => move.mutate(n.to)} className="rounded border border-slate-300 px-3 py-1 text-sm">
              {n.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-600">Notice periods, quorum and pass thresholds are the documented defaults for D-05, not yet signed off.</p>
      {msg ? <p role={msg.role} className={`text-sm ${msg.role === 'alert' ? 'text-red-700' : 'text-teal-dark'}`}>{msg.text}</p> : null}

      <div>
        <h3 className="font-semibold">Motions</h3>
        {m.motions.length === 0 ? (
          <EmptyState title="No motions yet" help="Add motions before issuing notice." />
        ) : (
          <table className="vx-table">
            <thead>
              <tr>
                <th className="py-2">#</th>
                <th className="py-2">Motion</th>
                <th className="py-2">Resolution</th>
                <th className="py-2">Status</th>
                <th className="py-2">Votes</th>
              </tr>
            </thead>
            <tbody>
              {m.motions.map((mo) => (
                <tr key={mo.id}>
                  <td className="py-2">{mo.number}</td>
                  <td className="py-2">
                    {mo.title}
                    {mo.secretBallot ? <span className="ml-1 text-xs text-slate-600">(secret ballot)</span> : null}
                  </td>
                  <td className="py-2">
                    {mo.resolutionType}
                    {mo.weighting === 'entitlement' ? ', by entitlement' : ''}
                  </td>
                  <td className="py-2">{mo.status}</td>
                  <td className="py-2">{mo.result ? `for ${mo.result.for} · against ${mo.result.against} · abstain ${mo.result.abstain}` : `${mo.votesRecorded} lot${mo.votesRecorded === 1 ? '' : 's'} voted`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {m.status === 'draft' ? (
          <form
            aria-label="Add a motion"
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              addMotion.mutate({ title: String(f.get('title')), resolutionType: f.get('resolutionType') as MotionRow['resolutionType'], weighting: f.get('weighting') as MotionRow['weighting'], secretBallot: f.get('secretBallot') === 'on' });
              e.currentTarget.reset();
            }}
          >
            <label className="block text-sm">
              Motion
              <input name="title" required maxLength={300} className="vx-input mt-1 w-72" />
            </label>
            <label className="block text-sm">
              Resolution
              <select name="resolutionType" className="vx-input mt-1">
                <option value="ordinary">Ordinary</option>
                <option value="special">Special</option>
                <option value="unanimous">Unanimous</option>
                <option value="committee">Committee</option>
              </select>
            </label>
            <label className="block text-sm">
              Weighting
              <select name="weighting" className="vx-input mt-1">
                <option value="per_lot">One vote per lot</option>
                <option value="entitlement">By entitlement</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input name="secretBallot" type="checkbox" /> Secret ballot
            </label>
            <button type="submit" disabled={addMotion.isPending} className="rounded border border-slate-300 px-3 py-2 text-sm">
              Add motion
            </button>
          </form>
        ) : null}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <h3 className="font-semibold">Proxies</h3>
          {m.proxies.length === 0 ? <p className="text-sm text-slate-600">No proxies lodged.</p> : (
            <ul className="text-sm">
              {m.proxies.map((p) => (
                <li key={p.id}>
                  Lot {p.lotNumber} → {p.proxyName}
                </li>
              ))}
            </ul>
          )}
          {m.status === 'draft' || m.status === 'notice_issued' ? (
            <form
              aria-label="Lodge a proxy"
              className="mt-2 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                lodgeProxy.mutate({ grantorLotId: String(f.get('lot')), proxyContactId: String(f.get('contact')) });
              }}
            >
              <label className="block text-sm">
                Lot
                <select name="lot" className="vx-input mt-1">
                  {lotOptions.map((l) => (
                    <option key={l.id} value={l.id}>
                      Lot {l.lotNumber}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Proxy
                <select name="contact" className="vx-input mt-1">
                  {(contacts.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {contactName(c)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" disabled={lodgeProxy.isPending} className="rounded border border-slate-300 px-3 py-2 text-sm">
                Lodge proxy
              </button>
            </form>
          ) : null}
        </div>
        <div>
          <h3 className="font-semibold">Attendance</h3>
          {m.status === 'notice_issued' || m.status === 'open' ? (
            <form
              aria-label="Record attendance"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const ids = f.getAll('present').map(String).filter((x) => !present.has(x));
                if (ids.length) attend.mutate(ids);
              }}
            >
              <ul className="grid grid-cols-2 gap-1 text-sm">
                {lotOptions.map((l) => (
                  <li key={l.id}>
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" name="present" value={l.id} defaultChecked={present.has(l.id)} disabled={present.has(l.id)} /> Lot {l.lotNumber}
                    </label>
                  </li>
                ))}
              </ul>
              <button type="submit" disabled={attend.isPending} className="mt-2 rounded border border-slate-300 px-3 py-2 text-sm">
                Record attendance
              </button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">{m.attendance.length ? `${m.attendance.length} lots present.` : 'Recorded once notice is issued.'}</p>
          )}
        </div>
      </div>

      {m.status === 'open' && m.motions.length ? (
        <form
          aria-label="Record a vote"
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            recordVote.mutate({ motionId: String(f.get('motion')), lotId: String(f.get('lot')), choice: f.get('choice') as 'for' });
          }}
        >
          <h3 className="w-full font-semibold">Record a vote for a lot (onsite)</h3>
          <label className="block text-sm">
            Motion
            <select name="motion" className="vx-input mt-1">
              {m.motions.map((mo) => (
                <option key={mo.id} value={mo.id}>
                  {mo.number}. {mo.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Lot
            <select name="lot" className="vx-input mt-1">
              {lotOptions.map((l) => (
                <option key={l.id} value={l.id}>
                  Lot {l.lotNumber}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Vote
            <select name="choice" className="vx-input mt-1">
              <option value="for">For</option>
              <option value="against">Against</option>
              <option value="abstain">Abstain</option>
            </select>
          </label>
          <button type="submit" disabled={recordVote.isPending} className="rounded border border-slate-300 px-3 py-2 text-sm">
            Record vote
          </button>
        </form>
      ) : null}
    </section>
  );
}

function MeetingsScreen() {
  const api = useApi();
  const [selected, setSelected] = useState('');
  const [open, setOpen] = useState<string>();
  const [creating, setCreating] = useState(false);
  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: () => allPages<{ id: string; name: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } })),
  });
  const schemeId = selected || schemes.data?.[0]?.id || '';
  const meetings = useQuery({
    queryKey: ['strata', 'meetings', schemeId],
    enabled: Boolean(schemeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/meetings', { params: { path: { id: schemeId } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies Meeting[];
    },
  });

  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!schemeId) return <EmptyState title="No schemes available" />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Meetings</PageTitle>
        <div className="flex items-center gap-3">
          <label className="text-sm">
            Scheme{' '}
            <select
              className="vx-input"
              value={schemeId}
              onChange={(e) => {
                setSelected(e.target.value);
                setOpen(undefined);
              }}
            >
              {(schemes.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => setCreating((c) => !c)} className="rounded border border-slate-300 px-3 py-1 text-sm">
            {creating ? 'Close form' : 'New meeting'}
          </button>
        </div>
      </div>
      {creating ? (
        <NewMeetingForm
          schemeId={schemeId}
          onCreated={(id) => {
            setCreating(false);
            setOpen(id);
            void meetings.refetch();
          }}
        />
      ) : null}
      <section className="vx-card p-5" aria-label="Meetings of the scheme">
        {meetings.isPending ? (
          <Skeleton label="Loading meetings" />
        ) : meetings.isError ? (
          <ErrorState problem={meetings.error as never} onRetry={() => void meetings.refetch()} />
        ) : meetings.data.length === 0 ? (
          <EmptyState title="No meetings yet" help="Create an AGM, EGM or committee meeting." />
        ) : (
          <table className="vx-table">
            <thead>
              <tr>
                <th className="py-2">Meeting</th>
                <th className="py-2">Mode</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {meetings.data.map((m) => (
                <tr key={m.id}>
                  <td className="py-2">
                    <button type="button" className="text-left text-teal-dark underline" onClick={() => setOpen(m.id)}>
                      {TYPE_LABEL[m.type]} · {when(m.scheduledAt)}
                    </button>
                  </td>
                  <td className="py-2">{m.mode}</td>
                  <td className="py-2">{STATUS_LABEL[m.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {open ? <MeetingPanel id={open} schemeId={schemeId} /> : null}
    </div>
  );
}

export const MeetingsPage = () => (
  <PermissionGate anyOf={['strata.meeting.manage']}>
    <MeetingsScreen />
  </PermissionGate>
);
