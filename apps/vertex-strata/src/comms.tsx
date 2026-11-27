/**
 * Strata Comms (BACKEND_AUDIT M4; WF-12, F-ST-11/13) on the real API: campaigns (audience, merge fields, preview,
 * mandatory test send, send, delivery log) and wall moderation. Shown with strata.campaign.send. Owners and occupiers
 * use the walls in the owner portal (M6), through the same API.
 */
import { EmptyState, ErrorState, PageTitle, Skeleton } from '@vertex/shared-ui';
import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { type FormEvent, useState } from 'react';
import { PermissionGate, allPages, problemOf, usePermissions } from './shared';

// Screen types; each API result is checked against them with `satisfies`, so they cannot drift from OPENAPI.yaml.
type Channel = 'email' | 'sms' | 'in_app';
type Role = 'owner' | 'occupier' | 'committee';
interface Campaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  category: 'operational' | 'statutory';
  channels: Channel[];
  audience: { schemeIds: string[]; roles: Role[] };
  status: 'draft' | 'sent';
  testedAt: string | null;
  sentAt: string | null;
}
interface CampaignDetail extends Campaign {
  delivery: { sent: number; failed: number; optedOut: number; recipients: Array<{ contactId: string; name: string; status: 'sent' | 'failed' | 'opted_out'; channels: Channel[] }> };
}
interface Preview {
  count: number;
  sample: Array<{ contactId: string; name: string; lotLabel: string | null; schemeName: string }>;
  rendered: { subject: string; body: string } | null;
}
interface WallPost {
  id: string;
  authorName: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  hidden?: boolean;
  reportCount?: number;
}

const MERGE_HELP = 'Merge fields: {{owner.first_name}}, {{lot.label}}, {{scheme.name}}, {{balance.total}}';
const CHANNEL_LABEL: Record<Channel, string> = { email: 'Email', sms: 'SMS', in_app: 'In-app' };
const ROLE_LABEL: Record<Role, string> = { owner: 'Owners', occupier: 'Occupiers', committee: 'Committee' };
const errorText = (e: unknown, fallback: string) => {
  const p = problemOf(e) as { detail?: string; errors?: Array<{ message: string }> };
  return p.errors?.map((x) => x.message).join('; ') || p.detail || fallback;
};

function useSchemes() {
  const api = useApi();
  return useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: () => allPages<{ id: string; name: string }>((query) => api.GET('/strata/schemes', { params: { query: query as never } })),
  });
}

function NewCampaignForm({ onCreated }: { onCreated: (id: string) => void }) {
  const api = useApi();
  const schemes = useSchemes();
  const [err, setErr] = useState<string>();
  const create = useMutation({
    mutationFn: async (body: { name: string; subject: string; body: string; category: Campaign['category']; channels: Channel[]; audience: { schemeIds: string[]; roles: Role[] } }) => {
      const { data, error } = await api.POST('/strata/campaigns', { body });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => onCreated(d.id),
    onError: (e) => setErr(errorText(e, 'Could not create the campaign')),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const schemeIds = f.getAll('scheme').map(String);
    const roles = f.getAll('role').map(String) as Role[];
    const channels = f.getAll('channel').map(String) as Channel[];
    if (!schemeIds.length) return setErr('Choose at least one scheme');
    if (!roles.length) return setErr('Choose who receives it');
    if (!channels.length) return setErr('Choose at least one channel');
    create.mutate({ name: String(f.get('name')), subject: String(f.get('subject')), body: String(f.get('body')), category: f.get('category') as Campaign['category'], channels, audience: { schemeIds, roles } });
  };
  return (
    <form onSubmit={submit} aria-label="New campaign" className="vx-card space-y-3 p-5">
      <h2 className="text-lg font-semibold">New campaign</h2>
      <label className="block text-sm">
        Name
        <input name="name" required maxLength={200} className="vx-input mt-1 w-full" />
      </label>
      <label className="block text-sm">
        Subject
        <input name="subject" required maxLength={200} className="vx-input mt-1 w-full" />
      </label>
      <label className="block text-sm">
        Message
        <textarea name="body" required maxLength={20000} rows={5} className="vx-input mt-1 w-full" aria-describedby="merge-help" />
      </label>
      <p id="merge-help" className="text-xs text-slate-600">
        {MERGE_HELP}
      </p>
      <div className="flex flex-wrap gap-6 text-sm">
        <fieldset>
          <legend className="font-medium">Schemes</legend>
          {schemes.isPending ? <Skeleton label="Loading schemes" /> : (schemes.data ?? []).map((s) => (
            <label key={s.id} className="flex items-center gap-2">
              <input type="checkbox" name="scheme" value={s.id} /> {s.name}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="font-medium">Recipients</legend>
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
            <label key={r} className="flex items-center gap-2">
              <input type="checkbox" name="role" value={r} defaultChecked={r === 'owner'} /> {ROLE_LABEL[r]}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="font-medium">Channels</legend>
          {(Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => (
            <label key={c} className="flex items-center gap-2">
              <input type="checkbox" name="channel" value={c} defaultChecked={c !== 'sms'} /> {CHANNEL_LABEL[c]}
            </label>
          ))}
        </fieldset>
        <label className="block">
          Category
          <select name="category" className="vx-input mt-1">
            <option value="operational">Operational (opt-outs respected)</option>
            <option value="statutory">Statutory notice (always sent)</option>
          </select>
        </label>
      </div>
      {err ? <p role="alert" className="text-sm text-red-700">{err}</p> : null}
      <button type="submit" disabled={create.isPending} className="rounded bg-teal-dark px-3 py-2 text-sm text-white">
        Create campaign
      </button>
    </form>
  );
}

function CampaignPanel({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ role: 'status' | 'alert'; text: string }>();
  const detail = useQuery({
    queryKey: ['strata', 'campaign', id],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/campaigns/{id}', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data satisfies CampaignDetail;
    },
  });
  const preview = useQuery({
    queryKey: ['strata', 'campaign', id, 'preview'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/campaigns/{id}/preview', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data satisfies Preview;
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['strata', 'campaign', id] });
    void qc.invalidateQueries({ queryKey: ['strata', 'campaigns'] });
  };
  const test = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/strata/campaigns/{id}/test', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: () => {
      setMsg({ role: 'status', text: 'Test sent to you. Check it, then send.' });
      refresh();
    },
    onError: (e) => setMsg({ role: 'alert', text: errorText(e, 'Could not send the test') }),
  });
  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/strata/campaigns/{id}/send', { params: { path: { id } } });
      if (error || !data) throw problemOf(error);
      return data;
    },
    onSuccess: (d) => {
      setMsg({ role: 'status', text: `Sent: ${d.delivery.sent} delivered, ${d.delivery.failed} failed, ${d.delivery.optedOut} opted out.` });
      refresh();
    },
    onError: (e) => setMsg({ role: 'alert', text: errorText(e, 'Could not send the campaign') }),
  });
  if (detail.isPending) return <Skeleton label="Loading campaign" />;
  if (detail.isError) return <ErrorState problem={detail.error as never} onRetry={() => void detail.refetch()} />;
  const c = detail.data;
  return (
    <section className="vx-card space-y-4 p-5" aria-label={`Campaign ${c.name}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {c.name} <span className="text-sm font-normal text-slate-600">({c.status})</span>
          </h2>
          <p className="text-sm text-slate-600">
            {c.category === 'statutory' ? 'Statutory notice' : 'Operational'} · {c.channels.map((x) => CHANNEL_LABEL[x]).join(', ')} · {c.audience.roles.map((r) => ROLE_LABEL[r]).join(', ')}
          </p>
        </div>
        {c.status === 'draft' ? (
          <div className="flex gap-2">
            <button type="button" disabled={test.isPending} onClick={() => test.mutate()} className="rounded border border-slate-300 px-3 py-1 text-sm">
              Send me a test
            </button>
            <button type="button" disabled={send.isPending || !c.testedAt} onClick={() => send.mutate()} className="rounded bg-teal-dark px-3 py-1 text-sm text-white" aria-describedby="send-rule">
              Send to {preview.data?.count ?? '…'} recipients
            </button>
          </div>
        ) : null}
      </div>
      {c.status === 'draft' ? (
        <p id="send-rule" className="text-xs text-slate-600">
          {c.testedAt ? `Tested ${new Date(c.testedAt).toLocaleString('en-AU')}.` : 'Send yourself a test first; any change needs a new test.'}
        </p>
      ) : null}
      {msg ? <p role={msg.role} className={`text-sm ${msg.role === 'alert' ? 'text-red-700' : 'text-teal-dark'}`}>{msg.text}</p> : null}
      {preview.isPending ? (
        <Skeleton label="Loading preview" />
      ) : preview.isError ? (
        <ErrorState problem={preview.error as never} onRetry={() => void preview.refetch()} />
      ) : preview.data.rendered ? (
        <div className="rounded border border-slate-200 p-3 text-sm">
          <p className="text-xs text-slate-600">Preview for {preview.data.sample[0]?.name}</p>
          <p className="font-semibold">{preview.data.rendered.subject}</p>
          <p className="whitespace-pre-line">{preview.data.rendered.body}</p>
        </div>
      ) : (
        <EmptyState title="No recipients today" help="Nobody matches this audience right now." />
      )}
      {c.status === 'sent' ? (
        <div>
          <h3 className="font-semibold">Delivery</h3>
          <p className="text-sm">
            {c.delivery.sent} delivered · {c.delivery.failed} failed · {c.delivery.optedOut} opted out
          </p>
          <table className="vx-table">
            <thead>
              <tr>
                <th className="py-2">Recipient</th>
                <th className="py-2">Status</th>
                <th className="py-2">Channels</th>
              </tr>
            </thead>
            <tbody>
              {c.delivery.recipients.map((r) => (
                <tr key={r.contactId}>
                  <td className="py-2">{r.name}</td>
                  <td className="py-2">{r.status.replace('_', ' ')}</td>
                  <td className="py-2">{r.channels.map((x) => CHANNEL_LABEL[x]).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function CampaignsSection() {
  const api = useApi();
  const [open, setOpen] = useState<string>();
  const [creating, setCreating] = useState(false);
  const campaigns = useQuery({
    queryKey: ['strata', 'campaigns'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/campaigns');
      if (error || !data) throw problemOf(error);
      return data.data satisfies Campaign[];
    },
  });
  return (
    <div className="space-y-4">
      <section className="vx-card p-5" aria-label="Campaigns">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Campaigns</h2>
          <button type="button" onClick={() => setCreating((x) => !x)} className="rounded border border-slate-300 px-3 py-1 text-sm">
            {creating ? 'Close form' : 'New campaign'}
          </button>
        </div>
        {campaigns.isPending ? (
          <Skeleton label="Loading campaigns" />
        ) : campaigns.isError ? (
          <ErrorState problem={campaigns.error as never} onRetry={() => void campaigns.refetch()} />
        ) : campaigns.data.length === 0 ? (
          <EmptyState title="No campaigns yet" help="Create one to message owners, occupiers or the committee." />
        ) : (
          <table className="vx-table">
            <thead>
              <tr>
                <th className="py-2">Campaign</th>
                <th className="py-2">Subject</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.data.map((c) => (
                <tr key={c.id}>
                  <td className="py-2">
                    <button type="button" className="text-left text-teal-dark underline" onClick={() => setOpen(c.id)}>
                      {c.name}
                    </button>
                  </td>
                  <td className="py-2">{c.subject}</td>
                  <td className="py-2">{c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {creating ? (
        <NewCampaignForm
          onCreated={(id) => {
            setCreating(false);
            setOpen(id);
            void campaigns.refetch();
          }}
        />
      ) : null}
      {open ? <CampaignPanel id={open} /> : null}
    </div>
  );
}

function WallSection() {
  const api = useApi();
  const qc = useQueryClient();
  const schemes = useSchemes();
  const [selected, setSelected] = useState('');
  const [wall, setWall] = useState<'community' | 'committee'>('community');
  const [err, setErr] = useState<string>();
  const schemeId = selected || schemes.data?.[0]?.id || '';
  const posts = useQuery({
    queryKey: ['strata', 'wall', schemeId, wall],
    enabled: Boolean(schemeId),
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes/{id}/wall', { params: { path: { id: schemeId }, query: { wall } } });
      if (error || !data) throw problemOf(error);
      return data.data satisfies WallPost[];
    },
  });
  const moderate = useMutation({
    mutationFn: async (v: { id: string; hidden?: boolean; pinned?: boolean }) => {
      const { error } = await api.POST('/strata/wall-posts/{id}/moderate', { params: { path: { id: v.id } }, body: { ...(v.hidden !== undefined ? { hidden: v.hidden } : {}), ...(v.pinned !== undefined ? { pinned: v.pinned } : {}) } });
      if (error) throw problemOf(error);
    },
    onSuccess: () => {
      setErr(undefined);
      void qc.invalidateQueries({ queryKey: ['strata', 'wall', schemeId, wall] });
    },
    onError: (e) => setErr(errorText(e, 'Could not update the post')),
  });
  if (schemes.isPending) return <Skeleton label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={schemes.error as never} onRetry={() => void schemes.refetch()} />;
  if (!schemeId) return <EmptyState title="No schemes available" />;
  return (
    <section className="vx-card space-y-3 p-5" aria-label="Wall moderation">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Wall moderation</h2>
        <div className="flex gap-3 text-sm">
          <label>
            Scheme{' '}
            <select className="vx-input" value={schemeId} onChange={(e) => setSelected(e.target.value)}>
              {(schemes.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Wall{' '}
            <select className="vx-input" value={wall} onChange={(e) => setWall(e.target.value as 'community' | 'committee')}>
              <option value="community">Community</option>
              <option value="committee">Committee</option>
            </select>
          </label>
        </div>
      </div>
      <p className="text-xs text-slate-600">Posts reported by three different members are hidden until you review them.</p>
      {err ? <p role="alert" className="text-sm text-red-700">{err}</p> : null}
      {posts.isPending ? (
        <Skeleton label="Loading posts" />
      ) : posts.isError ? (
        <ErrorState problem={posts.error as never} onRetry={() => void posts.refetch()} />
      ) : posts.data.length === 0 ? (
        <EmptyState title="No posts yet" />
      ) : (
        <ul className="space-y-2">
          {posts.data.map((p) => (
            <li key={p.id} className={`rounded border p-3 ${p.hidden ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">
                    {p.authorName}
                    {p.pinned ? <span className="ml-2 text-xs text-teal-dark">pinned</span> : null}
                    {p.hidden ? <span className="ml-2 text-xs text-amber-800">hidden · {p.reportCount} reports</span> : null}
                  </p>
                  <p className="whitespace-pre-line text-sm">{p.body}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs" onClick={() => moderate.mutate({ id: p.id, hidden: !p.hidden })} aria-label={`${p.hidden ? 'Show' : 'Hide'} post by ${p.authorName}`}>
                    {p.hidden ? 'Show' : 'Hide'}
                  </button>
                  <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs" onClick={() => moderate.mutate({ id: p.id, pinned: !p.pinned })} aria-label={`${p.pinned ? 'Unpin' : 'Pin'} post by ${p.authorName}`}>
                    {p.pinned ? 'Unpin' : 'Pin'}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CommsScreen() {
  const perms = usePermissions();
  return (
    <div className="space-y-6">
      <PageTitle>Comms</PageTitle>
      <CampaignsSection />
      {perms.has('strata.wall.post') ? <WallSection /> : null}
    </div>
  );
}

export const CommsPage = () => (
  <PermissionGate anyOf={['strata.campaign.send']}>
    <CommsScreen />
  </PermissionGate>
);
