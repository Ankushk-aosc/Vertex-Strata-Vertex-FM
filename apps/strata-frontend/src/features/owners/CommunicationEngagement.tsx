import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Plus, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../finance/StrataFinanceActions';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import {
  MERGE_FIELDS,
  audienceText,
  createCampaign,
  fetchCampaign,
  fetchCampaigns,
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  previewCampaign,
  sendCampaign,
  testSendCampaign,
  unknownMergeFields,
  type AudienceRole,
  type Campaign,
  type CampaignChannel,
  type CampaignDetail,
  type CampaignPreview,
  type MyNotification,
  type OwnershipType,
  type WallKind,
} from '../../services/api/commsApi';
import { WallFeed } from './WallFeed';
import { Alert, Loading, NoAccess, Notice, card, dateTimeText, input, labelCls, primary, secondary, small, td, th } from './ownerUi';

interface CommunicationEngagementProps {
  initialTab?: 'comms' | 'portal' | 'notifications';
}

/**
 * Communications (WF-12): comms campaigns (strata.campaign.send), the scheme walls the Owner Portal shows
 * (strata.wall.post; strata managers moderate), and the signed-in user's own notifications. Everything is read from and
 * written to the Vertex API; there is no sample data. Not offered because the API does not have it: open / delivery
 * statistics, scheduled sends, alert rules, a portal-user register and magic links.
 */
export const CommunicationEngagement: React.FC<CommunicationEngagementProps> = ({ initialTab = 'comms' }) => {
  if (initialTab === 'portal') return <WallsPanel />;
  if (initialTab === 'notifications') return <NotificationsPanel />;
  return <CampaignsPanel />;
};

// ---- campaigns -----------------------------------------------------------------------------------------------------------

const CHANNEL_TEXT: Record<CampaignChannel, string> = { email: 'Email', sms: 'SMS', in_app: 'In-app' };

function campaignState(c: Campaign): { text: string; family: 'draft' | 'active' | 'done' } {
  if (c.status === 'sent') return { text: 'Sent', family: 'done' };
  return c.testedAt ? { text: 'Draft, tested', family: 'active' } : { text: 'Draft', family: 'draft' };
}

function useSchemes() {
  const [schemes, setSchemes] = useState<ApiSchemeItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchSchemes()
      .then(setSchemes)
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, []);
  return { schemes, error };
}

const CampaignsPanel: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('strata.campaign.send');
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'draft' | 'sent'>('all');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const { schemes, error: schemesError } = useSchemes();
  const schemeName = (id: string) => schemes?.find((s) => s.id === id)?.name;

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setError(null);
    fetchCampaigns()
      .then((c) => active && setCampaigns(c))
      .catch((e) => active && setError(apiErrorMessage(e, 'The campaigns could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, tick]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (campaigns ?? []).filter((c) => (filter === 'all' || c.status === filter) && (!q || [c.name, c.subject, c.status, c.category, ...c.channels].some((v) => v.toLowerCase().includes(q))));
  }, [campaigns, filter, search]);

  const exportCsv = () => {
    const cols = ['Name', 'Subject', 'Audience', 'Channels', 'Category', 'Status', 'Tested', 'Sent'];
    const rows = shown.map((c) => [c.name, c.subject, audienceText(c.audience, schemeName), c.channels.map((x) => CHANNEL_TEXT[x]).join(' + '), c.category, campaignState(c).text, c.testedAt ?? '', c.sentAt ?? '']);
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [cols, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = 'campaigns.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102747]">Communications &amp; Campaigns</h2>
            <p className="text-xs text-[#71849A] mt-0.5">Email, SMS and in-app campaigns to owners, occupiers and committees, with merge fields. A test send to yourself is required before sending.</p>
          </div>
          {allowed && (
            <button type="button" className={primary} disabled={!schemes?.length} onClick={() => setCreating(true)}>
              <Plus className="w-4 h-4" /> New Campaign
            </button>
          )}
        </div>

        {!loaded ? (
          <div className="pt-3">
            <Loading />
          </div>
        ) : !allowed ? (
          <div className="pt-3">
            <NoAccess what="campaigns are for strata managers" />
          </div>
        ) : (
          <>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3 pb-3">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['draft', 'Drafts'],
                    ['sent', 'Sent'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${filter === id ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40 font-bold' : 'text-[#71849A] hover:bg-[#F4F8FC]'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input aria-label="Search campaigns" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search campaigns…" className={input + ' pl-9'} />
                  {search && (
                    <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button type="button" className={secondary + ' flex items-center gap-1.5'} disabled={!shown.length} onClick={exportCsv}>
                  <Download className="w-4 h-4 text-[#00B5A4]" /> Export CSV
                </button>
              </div>
            </div>
            <div className="space-y-3">
              <Alert text={schemesError} />
              <Alert text={error} />
              {!campaigns && !error && <Loading />}
              {campaigns && shown.length === 0 && <p className="text-xs text-[#334B68]">{campaigns.length === 0 ? 'No campaigns yet.' : 'No campaigns match this filter.'}</p>}
              {shown.length > 0 && (
                <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                        {['Campaign', 'Audience', 'Channels', 'Category', 'Status', 'Tested', 'Sent'].map((h) => (
                          <th key={h} className={th}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F5FA]">
                      {shown.map((c) => {
                        const st = campaignState(c);
                        return (
                          <tr key={c.id} className="hover:bg-[#F8FAFC]">
                            <td className={td}>
                              <button type="button" className="text-left font-bold text-[#102747] hover:underline" onClick={() => setOpenId(c.id)}>
                                {c.name}
                              </button>
                              <div className="text-[11px] text-[#71849A]">{c.subject}</div>
                            </td>
                            <td className={td}>{audienceText(c.audience, schemeName)}</td>
                            <td className={td + ' whitespace-nowrap'}>{c.channels.map((x) => CHANNEL_TEXT[x]).join(' + ')}</td>
                            <td className={td + ' capitalize'}>{c.category}</td>
                            <td className={td}>
                              <StatusBadge status={st.text} family={st.family} />
                            </td>
                            <td className={td + ' whitespace-nowrap'}>{dateTimeText(c.testedAt)}</td>
                            <td className={td + ' whitespace-nowrap'}>{dateTimeText(c.sentAt)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {creating && schemes && (
        <NewCampaignModal
          schemes={schemes}
          onClose={() => setCreating(false)}
          onDone={(c) => {
            setCreating(false);
            setTick((n) => n + 1);
            setOpenId(c.id);
          }}
        />
      )}
      {openId && <CampaignModal id={openId} schemeName={schemeName} onClose={() => setOpenId(null)} onChanged={() => setTick((n) => n + 1)} />}
    </div>
  );
};

const ROLES: Array<[AudienceRole, string]> = [
  ['owner', 'Owners'],
  ['occupier', 'Occupiers'],
  ['committee', 'Committee members'],
];
const OWNERSHIP: Array<[OwnershipType, string]> = [
  ['owner_occupier', 'Owner-occupiers'],
  ['investor', 'Investors'],
  ['company', 'Companies'],
];
const CHANNELS: CampaignChannel[] = ['email', 'sms', 'in_app'];

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

const NewCampaignModal: React.FC<{ schemes: ApiSchemeItem[]; onClose: () => void; onDone: (c: Campaign) => void }> = ({ schemes, onClose, onDone }) => {
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<'operational' | 'statutory'>('operational');
  const [channels, setChannels] = useState<CampaignChannel[]>(['email', 'in_app']);
  const [schemeIds, setSchemeIds] = useState<string[]>(schemes.length === 1 ? [schemes[0].id] : []);
  const [roles, setRoles] = useState<AudienceRole[]>(['owner']);
  const [ownershipTypes, setOwnershipTypes] = useState<OwnershipType[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const badFields = [...unknownMergeFields(subject), ...unknownMergeFields(body)];
  const valid = name.trim() && subject.trim() && body.trim() && channels.length > 0 && schemeIds.length > 0 && schemeIds.length <= 50 && roles.length > 0 && badFields.length === 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const c = await createCampaign({
        name: name.trim(),
        subject: subject.trim(),
        body: body.trim(),
        category,
        channels,
        audience: { schemeIds, roles, ...(roles.includes('owner') && ownershipTypes.length ? { ownershipTypes } : {}) },
      });
      onDone(c);
    } catch (err) {
      setError(unkeyedWriteError(err, 'The campaign could not be created.'));
      setBusy(false);
    }
  };

  return (
    <Modal title="New campaign" onClose={onClose} wide>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="nc-name" className={labelCls}>
              Name (internal)
            </label>
            <input id="nc-name" required maxLength={200} className={input} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="nc-category" className={labelCls}>
              Category
            </label>
            <select id="nc-category" className={input} value={category} onChange={(e) => setCategory(e.target.value as 'operational' | 'statutory')}>
              <option value="operational">Operational (opt-outs respected)</option>
              <option value="statutory">Statutory (always sent)</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="nc-subject" className={labelCls}>
            Subject
          </label>
          <input id="nc-subject" required maxLength={200} className={input} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div>
          <label htmlFor="nc-body" className={labelCls}>
            Message
          </label>
          <textarea id="nc-body" required rows={6} maxLength={20000} className={input} value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-[11px] text-[#71849A] mt-1">Merge fields: {MERGE_FIELDS.map((f) => `{{${f}}}`).join(', ')}</p>
          {badFields.length > 0 && <p className="text-[11px] text-red-700 mt-1">Not a merge field: {badFields.map((f) => `{{${f}}}`).join(', ')}</p>}
        </div>
        <fieldset>
          <legend className={labelCls}>Channels</legend>
          <div className="flex flex-wrap gap-3 text-xs">
            {CHANNELS.map((c) => (
              <label key={c} className="flex items-center gap-1.5">
                <input type="checkbox" className="accent-[#00B5A4]" checked={channels.includes(c)} onChange={() => setChannels((x) => toggle(x, c))} /> {CHANNEL_TEXT[c]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className={labelCls}>Schemes</legend>
          <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs border border-[#E5EEF5] rounded-lg p-2">
            {schemes.map((s) => (
              <label key={s.id} className="flex items-center gap-1.5">
                <input type="checkbox" className="accent-[#00B5A4]" checked={schemeIds.includes(s.id)} onChange={() => setSchemeIds((x) => toggle(x, s.id))} /> {s.name} ({s.registrationNo})
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <fieldset>
            <legend className={labelCls}>Recipients</legend>
            <div className="space-y-1 text-xs">
              {ROLES.map(([r, label]) => (
                <label key={r} className="flex items-center gap-1.5">
                  <input type="checkbox" className="accent-[#00B5A4]" checked={roles.includes(r)} onChange={() => setRoles((x) => toggle(x, r))} /> {label}
                </label>
              ))}
            </div>
          </fieldset>
          {roles.includes('owner') && (
            <fieldset>
              <legend className={labelCls}>Owner types (none ticked = all owners)</legend>
              <div className="space-y-1 text-xs">
                {OWNERSHIP.map(([t, label]) => (
                  <label key={t} className="flex items-center gap-1.5">
                    <input type="checkbox" className="accent-[#00B5A4]" checked={ownershipTypes.includes(t)} onChange={() => setOwnershipTypes((x) => toggle(x, t))} /> {label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
        <p className="text-[11px] text-[#71849A]">Saved as a draft. Recipients are worked out from the live register when you preview, test and send.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Saving…' : 'Save draft'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const CampaignModal: React.FC<{ id: string; schemeName: (id: string) => string | undefined; onClose: () => void; onChanged: () => void }> = ({ id, schemeName, onClose, onChanged }) => {
  const [c, setC] = useState<CampaignDetail | null>(null);
  const [preview, setPreview] = useState<CampaignPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'preview' | 'test' | 'send' | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchCampaign(id)
      .then((x) => active && setC(x))
      .catch((e) => active && setError(apiErrorMessage(e, 'The campaign could not be loaded.')));
    return () => {
      active = false;
    };
  }, [id, tick]);

  const run = async (what: 'preview' | 'test' | 'send') => {
    setBusy(what);
    setError(null);
    setNotice(null);
    try {
      if (what === 'preview') setPreview(await previewCampaign(id));
      if (what === 'test') {
        const r = await testSendCampaign(id);
        setNotice(`Test sent to you (${r.deliveries.map((d) => `${d.channel}: ${d.status}`).join(', ') || 'no channel delivered'}). You can now send the campaign.`);
        setTick((n) => n + 1);
        onChanged();
      }
      if (what === 'send') {
        const r = await sendCampaign(id);
        setC(r);
        setConfirmSend(false);
        setNotice(`Sent: ${r.delivery.sent} delivered, ${r.delivery.failed} failed, ${r.delivery.optedOut} opted out.`);
        onChanged();
      }
    } catch (err) {
      setError(what === 'preview' ? apiErrorMessage(err, 'The preview could not be made.') : unkeyedWriteError(err, what === 'test' ? 'The test could not be sent.' : 'The campaign could not be sent.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal title={c ? c.name : 'Campaign'} onClose={onClose} wide>
      {!c && !error && <Loading />}
      {c && (
        <div className="space-y-3">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div>
              <dt className="text-[11px] text-[#71849A]">Status</dt>
              <dd>
                <StatusBadge status={campaignState(c).text} family={campaignState(c).family} />
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#71849A]">Audience</dt>
              <dd className="font-semibold text-[#102747]">{audienceText(c.audience, schemeName)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#71849A]">Channels</dt>
              <dd className="font-semibold text-[#102747]">{c.channels.map((x) => CHANNEL_TEXT[x]).join(' + ')}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#71849A]">Category</dt>
              <dd className="font-semibold text-[#102747] capitalize">{c.category}</dd>
            </div>
          </dl>
          <div className="rounded-lg border border-[#E5EEF5] p-3 space-y-1">
            <div className="text-xs font-bold text-[#102747]">{c.subject}</div>
            <p className="text-xs text-[#334B68] whitespace-pre-wrap">{c.body}</p>
          </div>
          {preview && (
            <div className="rounded-lg border border-[#E5EEF5] bg-[#F8FAFC] p-3 space-y-1 text-xs">
              <div className="font-bold text-[#102747]">{preview.count} recipients today</div>
              {preview.sample.length > 0 && <div className="text-[#71849A]">e.g. {preview.sample.map((s) => `${s.name}${s.lotLabel ? ` (${s.lotLabel})` : ''}`).join(', ')}</div>}
              {preview.rendered ? (
                <div className="pt-1">
                  <div className="font-semibold text-[#102747]">{preview.rendered.subject}</div>
                  <p className="whitespace-pre-wrap text-[#334B68]">{preview.rendered.body}</p>
                </div>
              ) : (
                <p className="text-[#334B68]">The audience has no recipients today.</p>
              )}
            </div>
          )}
          {c.status === 'sent' && (
            <div className="text-xs space-y-1">
              <div className="font-bold text-[#102747]">
                Delivery: {c.delivery.sent} sent, {c.delivery.failed} failed, {c.delivery.optedOut} opted out (sent {dateTimeText(c.sentAt)})
              </div>
              {c.delivery.recipients.length > 0 && (
                <div className="max-h-48 overflow-y-auto border border-[#E5EEF5] rounded-lg">
                  <table className="w-full border-collapse">
                    <tbody className="divide-y divide-[#F0F5FA]">
                      {c.delivery.recipients.map((r) => (
                        <tr key={r.contactId}>
                          <td className={td}>{r.name}</td>
                          <td className={td}>{r.status.replace('_', ' ')}</td>
                          <td className={td}>{r.channels.join(', ') || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          <Notice text={notice} />
          <Alert text={error} />
          {c.status === 'draft' && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={secondary} disabled={busy !== null} onClick={() => void run('preview')}>
                {busy === 'preview' ? 'Previewing…' : 'Preview recipients'}
              </button>
              <button type="button" className={secondary} disabled={busy !== null} onClick={() => void run('test')}>
                {busy === 'test' ? 'Sending test…' : 'Send test to me'}
              </button>
              {confirmSend ? (
                <>
                  <button type="button" className={small} onClick={() => setConfirmSend(false)}>
                    Cancel
                  </button>
                  <button type="button" className={primary} disabled={busy !== null} onClick={() => void run('send')}>
                    <CheckCircle2 className="w-4 h-4" /> {busy === 'send' ? 'Sending…' : 'Confirm: send to everyone now'}
                  </button>
                </>
              ) : (
                <button type="button" className={primary} disabled={!c.testedAt} title={c.testedAt ? undefined : 'Send a test to yourself first'} onClick={() => setConfirmSend(true)}>
                  Send campaign
                </button>
              )}
            </div>
          )}
          {c.status === 'draft' && !c.testedAt && <p className="text-[11px] text-[#71849A] text-right">Send a test to yourself first (required before sending).</p>}
        </div>
      )}
      {!c && <Alert text={error} />}
    </Modal>
  );
};

// ---- walls -----------------------------------------------------------------------------------------------------------------

const WallsPanel: React.FC = () => {
  const navigate = useNavigate();
  const { can, loaded } = useCan();
  const allowed = can('strata.wall.post');
  const { schemes, error } = useSchemes();
  const [schemeId, setSchemeId] = useState('');
  const [wall, setWall] = useState<WallKind>('community');
  useEffect(() => {
    if (schemes?.length) setSchemeId((cur) => cur || schemes[0].id);
  }, [schemes]);

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102747]">Owner Portal &amp; Scheme Walls</h2>
            <p className="text-xs text-[#71849A] mt-0.5">The community and committee walls owners see in the Owner Portal. Strata managers pin and hide posts; a post reported by three members is hidden until reviewed.</p>
          </div>
          <button type="button" className={primary} onClick={() => navigate('/owner-portal')}>
            <ExternalLink className="w-4 h-4" /> Open Owner Portal
          </button>
        </div>
        <div className="pt-3 space-y-3">
          {!loaded ? (
            <Loading />
          ) : !allowed ? (
            <NoAccess what="scheme walls" />
          ) : (
            <>
              <Alert text={error} />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label htmlFor="wall-scheme" className="font-bold text-[#334B68]">
                  Scheme
                </label>
                <select id="wall-scheme" className={input + ' w-72'} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
                  {(schemes ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.registrationNo})
                    </option>
                  ))}
                </select>
                {(['community', 'committee'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={wall === w}
                    onClick={() => setWall(w)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${wall === w ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40 font-bold' : 'text-[#71849A] hover:bg-[#F4F8FC]'}`}
                  >
                    {w === 'community' ? 'Community wall' : 'Committee wall'}
                  </button>
                ))}
              </div>
              {schemes && schemes.length === 0 && <p className="text-xs text-[#334B68]">No schemes in your reach.</p>}
              {schemeId && <WallFeed key={`${schemeId}:${wall}`} schemeId={schemeId} wall={wall} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ---- my notifications -------------------------------------------------------------------------------------------------------

const NotificationsPanel: React.FC = () => {
  const [list, setList] = useState<{ data: MyNotification[]; unread: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchMyNotifications({ unread: unreadOnly, limit: 200 })
      .then((l) => active && setList(l))
      .catch((e) => active && setError(apiErrorMessage(e, 'Your notifications could not be loaded.')));
    return () => {
      active = false;
    };
  }, [unreadOnly, tick]);

  const act = async (f: () => Promise<unknown>) => {
    setError(null);
    try {
      await f();
      setTick((n) => n + 1);
    } catch (err) {
      setError(unkeyedWriteError(err, 'That could not be done.'));
    }
  };

  return (
    <div className={card + ' space-y-3'}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#102747]">My Notifications</h2>
          <p className="text-xs text-[#71849A] mt-0.5">{list ? `${list.unread} unread` : 'Your in-app notifications.'}</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" className="accent-[#00B5A4]" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> Unread only
          </label>
          <button type="button" className={secondary} disabled={!list?.unread} onClick={() => void act(markAllNotificationsRead)}>
            Mark all read
          </button>
        </div>
      </div>
      <Alert text={error} />
      {!list && !error && <Loading />}
      {list && list.data.length === 0 && <p className="text-xs text-[#334B68]">No notifications.</p>}
      {list && list.data.length > 0 && (
        <ul className="divide-y divide-[#F0F5FA]">
          {list.data.map((n) => (
            <li key={n.id} className="py-2 flex items-start justify-between gap-3">
              <div>
                <div className={`text-xs ${n.read ? 'text-[#334B68]' : 'font-bold text-[#102747]'}`}>{n.title ?? n.templateKey}</div>
                {n.body && <p className="text-[11px] text-[#71849A] line-clamp-2">{n.body}</p>}
                <div className="text-[10px] text-[#71849A]">
                  {dateTimeText(n.createdAt)} · {n.channel}
                </div>
              </div>
              {!n.read && (
                <button type="button" className={small} onClick={() => void act(() => markNotificationRead(n.id))}>
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
