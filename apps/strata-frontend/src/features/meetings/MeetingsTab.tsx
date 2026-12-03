import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { StatusBadge, type StatusFamily } from '../../components/common/StatusBadge';
import { Modal } from '../finance/StrataFinanceActions';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import { apiErrorMessage } from '../../services/api/vertexApi';
import { fetchLots, lotLabel, type Lot } from '../../services/api/strataPropertyApi';
import {
  DEFAULT_NOTICE_DAYS,
  MEETING_MOVE_TEXT,
  MEETING_NEXT,
  MEETING_STATUS_TEXT,
  MEETING_TYPE_TEXT,
  addMotion,
  createMeeting,
  daysUntil,
  fetchMeeting,
  fetchMeetings,
  isoFromLocal,
  lodgeProxy,
  moveMeeting,
  recordAttendance,
  recordVote,
  safeLink,
  type Meeting,
  type MeetingDetail,
  type MeetingMode,
  type MeetingStatus,
  type MeetingType,
  type Motion,
} from '../../services/api/operationsApi';
import { Alert, NoAccess, Notice, SchemePicker, SearchBox, card, dateTimeText, input, labelCls, primary, secondary, small, statusText, td, th, useSchemes } from './opsShared';

const meetingFamily = (s: MeetingStatus): StatusFamily => ({ draft: 'draft', notice_issued: 'info', open: 'active', closed: 'warning', minutes_published: 'done', cancelled: 'error' } as const)[s];
const MODE_TEXT: Record<MeetingMode, string> = { online: 'Online', onsite: 'On site', hybrid: 'Hybrid' };

const VideoLink: React.FC<{ url: string | null }> = ({ url }) => {
  const href = safeLink(url);
  if (!url) return <>—</>;
  if (!href) return <span className="break-all">{url}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#008F87] font-bold hover:underline break-all">
      <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Join meeting
    </a>
  );
};

/**
 * Strata meetings (apps/api/src/strata/meetings): schedule a meeting for a scheme (with its online meeting link),
 * add motions, lodge proxies, record attendance and votes, and move it through notice, open, close and minutes.
 * Every staff route needs strata.meeting.manage. Voting and notice rules are D-05 defaults, not signed off.
 */
export const MeetingsTab: React.FC<{ can: (p: string) => boolean; loaded: boolean }> = ({ can, loaded }) => {
  const allowed = can('strata.meeting.manage');
  const { schemes, schemeId, setSchemeId, error: schemesError } = useSchemes(allowed);
  const [list, setList] = useState<Meeting[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'past'>('all');
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed || !schemeId) return;
    let active = true;
    setList(null);
    setError(null);
    fetchMeetings(schemeId)
      .then((m) => active && setList(m))
      .catch((e) => active && setError(apiErrorMessage(e, 'The meetings could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, schemeId, tick]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const now = Date.now();
    return (list ?? []).filter((m) => {
      const live = !['closed', 'minutes_published', 'cancelled'].includes(m.status) && new Date(m.scheduledAt).getTime() >= now - 86_400_000;
      if (filter === 'upcoming' && !live) return false;
      if (filter === 'past' && live) return false;
      if (!term) return true;
      return [MEETING_TYPE_TEXT[m.type], MEETING_STATUS_TEXT[m.status], m.location ?? '', m.scheduledAt].some((v) => v.toLowerCase().includes(term));
    });
  }, [list, q, filter]);

  const loading = !error && !schemesError && (schemes === null || (schemeId !== '' && list === null));

  return (
    <div className={card}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#102747]">Meetings &amp; Voting</h2>
          <p className="text-xs text-[#71849A] mt-0.5">AGMs, EGMs and committee meetings: notice (21 days AGM/EGM, 7 days committee by default), motions, proxies, attendance, quorum and results.</p>
        </div>
        {allowed && (
          <button type="button" className={primary} disabled={!schemeId} onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" /> Schedule meeting
          </button>
        )}
      </div>
      <div className="pt-3 space-y-3">
        {!loaded ? (
          <p role="status" className="text-xs text-[#334B68]">Loading…</p>
        ) : !allowed ? (
          <NoAccess />
        ) : (
          <>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
              <SchemePicker id="meetings-scheme" schemes={schemes} value={schemeId} onChange={setSchemeId} />
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex gap-1.5">
                  {(
                    [
                      ['all', 'All'],
                      ['upcoming', 'Upcoming'],
                      ['past', 'Past or closed'],
                    ] as const
                  ).map(([id, text]) => (
                    <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`px-3 py-1 rounded-lg text-xs font-semibold ${filter === id ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40' : 'text-[#71849A] hover:bg-[#F4F8FC]'}`}>
                      {text}
                    </button>
                  ))}
                </div>
                <SearchBox label="Search meetings" value={q} onChange={setQ} placeholder="Type, status or location" />
              </div>
            </div>
            <Alert text={schemesError ?? error} />
            <Notice text={notice} />
            {schemes?.length === 0 && <p className="text-xs text-[#334B68]">No schemes in your reach.</p>}
            {loading && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
            {list && list.length === 0 && <p className="text-xs text-[#334B68]">No meetings for this scheme yet.</p>}
            {list && list.length > 0 && shown.length === 0 && <p className="text-xs text-[#334B68]">No meetings match.</p>}
            {shown.length > 0 && (
              <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                      {['Meeting', 'Scheduled', 'Mode', 'Location / link', 'Notice', 'Quorum', 'Status', ''].map((h) => (
                        <th key={h} className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F5FA]">
                    {shown.map((m) => (
                      <tr key={m.id}>
                        <td className={td + ' font-bold text-[#102747] whitespace-nowrap'}>{MEETING_TYPE_TEXT[m.type]}</td>
                        <td className={td + ' whitespace-nowrap'}>{dateTimeText(m.scheduledAt)}</td>
                        <td className={td}>{MODE_TEXT[m.mode]}</td>
                        <td className={td}>
                          {m.location && <div>{m.location}</div>}
                          {m.videoLink && <VideoLink url={m.videoLink} />}
                          {!m.location && !m.videoLink && '—'}
                        </td>
                        <td className={td + ' whitespace-nowrap'}>{m.noticeSentAt ? `Sent ${m.noticeSentAt.slice(0, 10)}` : 'Not sent'}</td>
                        <td className={td}>{m.quorumPct}%</td>
                        <td className={td}>
                          <StatusBadge status={MEETING_STATUS_TEXT[m.status]} family={meetingFamily(m.status)} />
                        </td>
                        <td className={td}>
                          <button type="button" className={small} onClick={() => setOpenId(m.id)}>
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      {creating && schemeId && (
        <CreateMeetingModal
          schemeId={schemeId}
          onClose={() => setCreating(false)}
          onDone={(m) => {
            setCreating(false);
            setNotice(`${MEETING_TYPE_TEXT[m.type]} scheduled for ${dateTimeText(m.scheduledAt)} as a draft. Add motions, then issue notice.`);
            setTick((n) => n + 1);
            setOpenId(m.id);
          }}
        />
      )}
      {openId && (
        <MeetingModal
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={(msg) => {
            setNotice(msg);
            setTick((n) => n + 1);
          }}
        />
      )}
    </div>
  );
};

const CreateMeetingModal: React.FC<{ schemeId: string; onClose: () => void; onDone: (m: MeetingDetail) => void }> = ({ schemeId, onClose, onDone }) => {
  const [f, setF] = useState({ type: 'agm' as MeetingType, scheduledAt: '', mode: 'hybrid' as MeetingMode, location: '', videoLink: '', recordDate: '', quorumPct: '25' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const scheduledIso = isoFromLocal(f.scheduledAt);
  const quorum = Number(f.quorumPct);
  const link = f.videoLink.trim();
  const linkOk = link === '' || safeLink(link) !== null;
  const needsLink = f.mode !== 'onsite';
  const needsPlace = f.mode !== 'online';
  const valid = scheduledIso !== null && f.quorumPct.trim() !== '' && quorum > 0 && quorum <= 100 && linkOk;
  const days = scheduledIso ? daysUntil(scheduledIso) : null;
  const noticeDays = DEFAULT_NOTICE_DAYS[f.type];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const m = await createMeeting(schemeId, {
        type: f.type,
        scheduledAt: scheduledIso!,
        mode: f.mode,
        ...(needsPlace && f.location.trim() ? { location: f.location.trim() } : {}),
        ...(needsLink && link ? { videoLink: link } : {}),
        ...(f.recordDate ? { recordDate: f.recordDate } : {}),
        quorumPct: quorum,
      });
      onDone(m);
    } catch (err) {
      setError(unkeyedWriteError(err, 'The meeting could not be scheduled.'));
      setBusy(false);
    }
  };

  return (
    <Modal title="Schedule a meeting" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="mt-type" className={labelCls}>
              Type
            </label>
            <select id="mt-type" className={input} value={f.type} onChange={set('type')}>
              <option value="agm">AGM</option>
              <option value="egm">EGM</option>
              <option value="committee">Committee meeting</option>
            </select>
          </div>
          <div>
            <label htmlFor="mt-mode" className={labelCls}>
              Mode
            </label>
            <select id="mt-mode" className={input} value={f.mode} onChange={set('mode')}>
              <option value="hybrid">Hybrid (in person and online)</option>
              <option value="online">Online</option>
              <option value="onsite">On site</option>
            </select>
          </div>
          <div>
            <label htmlFor="mt-when" className={labelCls}>
              Date and time
            </label>
            <input id="mt-when" type="datetime-local" required className={input} value={f.scheduledAt} onChange={set('scheduledAt')} />
          </div>
          <div>
            <label htmlFor="mt-quorum" className={labelCls}>
              Quorum (% of lots)
            </label>
            <input id="mt-quorum" type="number" min={1} max={100} step="any" required className={input} value={f.quorumPct} onChange={set('quorumPct')} />
          </div>
        </div>
        {needsPlace && (
          <div>
            <label htmlFor="mt-location" className={labelCls}>
              Location
            </label>
            <input id="mt-location" maxLength={300} placeholder="e.g. Ground floor common room" className={input} value={f.location} onChange={set('location')} />
          </div>
        )}
        {needsLink && (
          <div>
            <label htmlFor="mt-link" className={labelCls}>
              Meeting link (Teams, Zoom, Meet…)
            </label>
            <input id="mt-link" type="url" maxLength={500} placeholder="https://" className={input} value={f.videoLink} onChange={set('videoLink')} />
            {!linkOk && <p className="text-[11px] text-red-700 mt-1">Enter a full http(s) link.</p>}
            <p className="text-[11px] text-[#71849A] mt-1">The link is saved with the meeting and cannot be changed afterwards (the API has no edit for it yet).</p>
          </div>
        )}
        <div>
          <label htmlFor="mt-record" className={labelCls}>
            Record date (optional; defaults to the meeting date)
          </label>
          <input id="mt-record" type="date" className={input} value={f.recordDate} onChange={set('recordDate')} />
        </div>
        {days !== null && days < noticeDays && (
          <p role="note" className="p-2 rounded-lg border border-amber-200 bg-amber-50 text-[11px] text-amber-800">
            This is {days < 0 ? 'in the past' : `${days} days away`}; a {MEETING_TYPE_TEXT[f.type]} needs {noticeDays} days&apos; notice by default (D-05 default, not signed off), so notice could not be issued for this date.
          </p>
        )}
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Scheduling…' : 'Schedule meeting'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const MeetingModal: React.FC<{ id: string; onClose: () => void; onChanged: (msg: string) => void }> = ({ id, onClose, onChanged }) => {
  const [m, setM] = useState<MeetingDetail | null>(null);
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [lotsError, setLotsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchMeeting(id)
      .then((d) => active && setM(d))
      .catch((e) => active && setError(apiErrorMessage(e, 'The meeting could not be loaded.')));
    return () => {
      active = false;
    };
  }, [id, tick]);

  const schemeId = m?.schemeId;
  useEffect(() => {
    if (!schemeId) return;
    let active = true;
    fetchLots(schemeId)
      .then((l) => active && setLots(l))
      .catch((e) => active && setLotsError(apiErrorMessage(e, 'The lots could not be loaded, so attendance, proxies and votes cannot be recorded here.')));
    return () => {
      active = false;
    };
  }, [schemeId]);

  const run = async (fn: () => Promise<string>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      onChanged(msg);
      setTick((n) => n + 1);
      return true;
    } catch (e) {
      setError(unkeyedWriteError(e, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const move = (to: Exclude<MeetingStatus, 'draft'>) => {
    if ((to === 'cancelled' || to === 'closed') && !window.confirm(to === 'closed' ? 'Close the meeting and tally every open motion? This cannot be undone.' : 'Cancel this meeting?')) return;
    void run(async () => {
      await moveMeeting(id, to);
      return `Meeting: ${MEETING_MOVE_TEXT[to].toLowerCase()} done.`;
    }, 'The meeting could not be moved.');
  };

  return (
    <Modal title={m ? `${MEETING_TYPE_TEXT[m.type]}, ${dateTimeText(m.scheduledAt)}` : 'Meeting'} onClose={onClose} wide>
      {!m && !error && <p role="status">Loading…</p>}
      <Alert text={error} />
      {m && (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Info label="Status">
              <StatusBadge status={MEETING_STATUS_TEXT[m.status]} family={meetingFamily(m.status)} />
            </Info>
            <Info label="Mode">{MODE_TEXT[m.mode]}</Info>
            <Info label="Location">{m.location ?? '—'}</Info>
            <Info label="Meeting link">
              <VideoLink url={m.videoLink} />
            </Info>
            <Info label="Record date">{m.recordDate ?? 'Meeting date'}</Info>
            <Info label="Notice sent">{m.noticeSentAt ? dateTimeText(m.noticeSentAt) : 'Not yet'}</Info>
            <Info label="Quorum">
              {m.quorum.representedLots} of {m.quorum.totalLots} lots ({m.quorum.quorumPct}% needed){' '}
              <span className={m.quorum.met ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>{m.quorum.met ? 'met' : 'not met'}</span>
            </Info>
            <Info label="Opened / closed">
              {m.openedAt ? dateTimeText(m.openedAt) : '—'} / {m.closedAt ? dateTimeText(m.closedAt) : '—'}
            </Info>
          </dl>

          {MEETING_NEXT[m.status].length > 0 && (
            <div className="flex flex-wrap gap-2">
              {MEETING_NEXT[m.status].map((to) => (
                <button key={to} type="button" className={to === 'cancelled' ? secondary : primary} disabled={busy} onClick={() => move(to as Exclude<MeetingStatus, 'draft'>)}>
                  {MEETING_MOVE_TEXT[to as Exclude<MeetingStatus, 'draft'>]}
                </button>
              ))}
            </div>
          )}

          <section aria-labelledby="motions-h" className="space-y-2">
            <h4 id="motions-h" className="text-xs font-bold uppercase tracking-wider text-[#102747]">
              Motions
            </h4>
            {m.motions.length === 0 ? (
              <p className="text-xs text-[#334B68]">No motions yet. Notice cannot be issued until at least one motion is added.</p>
            ) : (
              <ul className="space-y-2">
                {m.motions.map((mo) => (
                  <MotionRow key={mo.id} motion={mo} lots={lots} busy={busy} run={run} />
                ))}
              </ul>
            )}
            {m.status === 'draft' && <AddMotionForm meetingId={m.id} busy={busy} run={run} />}
          </section>

          <section aria-labelledby="att-h" className="space-y-2">
            <h4 id="att-h" className="text-xs font-bold uppercase tracking-wider text-[#102747]">
              Attendance
            </h4>
            <p className="text-xs text-[#334B68]">{m.attendance.length ? m.attendance.map((a) => `Lot ${a.lotNumber}`).join(', ') : 'No lots recorded as present.'}</p>
            {(m.status === 'notice_issued' || m.status === 'open') && (lotsError ? <p className="text-[11px] text-red-700">{lotsError}</p> : <AttendanceForm meeting={m} lots={lots} busy={busy} run={run} />)}
          </section>

          <section aria-labelledby="prox-h" className="space-y-2">
            <h4 id="prox-h" className="text-xs font-bold uppercase tracking-wider text-[#102747]">
              Proxies
            </h4>
            <p className="text-xs text-[#334B68]">{m.proxies.length ? m.proxies.map((p) => `Lot ${p.lotNumber}: ${p.proxyName ?? 'unnamed contact'}`).join('; ') : 'No proxies lodged.'}</p>
            {(m.status === 'draft' || m.status === 'notice_issued') && (lotsError ? <p className="text-[11px] text-red-700">{lotsError}</p> : <ProxyForm meeting={m} lots={lots} busy={busy} run={run} />)}
          </section>

          <div className="flex justify-end">
            <button type="button" className={secondary} onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

type Run = (fn: () => Promise<string>, fallback: string) => Promise<boolean>;

const Info: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="rounded-xl border border-[#E5EEF5] p-2.5">
    <dt className="text-[11px] font-semibold text-[#71849A]">{label}</dt>
    <dd className="text-xs text-[#102747] mt-0.5">{children}</dd>
  </div>
);

const RESOLUTION_TEXT: Record<Motion['resolutionType'], string> = { ordinary: 'Ordinary', special: 'Special', unanimous: 'Unanimous', committee: 'Committee' };

const MotionRow: React.FC<{ motion: Motion; lots: Lot[] | null; busy: boolean; run: Run }> = ({ motion, lots, busy, run }) => {
  const [lotId, setLotId] = useState('');
  const [choice, setChoice] = useState<'for' | 'against' | 'abstain'>('for');
  const r = motion.result;
  return (
    <li className="rounded-xl border border-[#E5EEF5] p-3 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#102747]">
          {motion.number}. {motion.title}
        </span>
        <span className="text-[11px] text-[#71849A]">
          {RESOLUTION_TEXT[motion.resolutionType]} resolution · {motion.weighting === 'entitlement' ? 'by entitlement' : 'one vote per lot'}
          {motion.secretBallot ? ' · secret ballot' : ''} · {statusText(motion.status)} · {motion.votesRecorded} votes
        </span>
      </div>
      {motion.body && <p className="text-xs text-[#334B68] whitespace-pre-wrap">{motion.body}</p>}
      {r && (
        <p className="text-[11px] text-[#334B68]">
          Result: <strong className={r.outcome === 'carried' ? 'text-emerald-700' : 'text-red-700'}>{r.outcome}</strong> (for {r.for ?? 0}, against {r.against ?? 0}, abstain {r.abstain ?? 0})
        </p>
      )}
      {motion.status === 'open' && lots && lots.length > 0 && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!lotId) return;
            void run(async () => {
              await recordVote(motion.id, lotId, choice);
              return `Vote recorded on motion ${motion.number}.`;
            }, 'The vote could not be recorded.').then((ok) => ok && setLotId(''));
          }}
        >
          <div>
            <label htmlFor={`v-lot-${motion.id}`} className={labelCls}>
              Record a vote for lot
            </label>
            <select id={`v-lot-${motion.id}`} className={input} value={lotId} onChange={(e) => setLotId(e.target.value)}>
              <option value="">Choose…</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {lotLabel(l)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`v-choice-${motion.id}`} className={labelCls}>
              Vote
            </label>
            <select id={`v-choice-${motion.id}`} className={input} value={choice} onChange={(e) => setChoice(e.target.value as typeof choice)}>
              <option value="for">For</option>
              <option value="against">Against</option>
              <option value="abstain">Abstain</option>
            </select>
          </div>
          <button type="submit" className={small} disabled={busy || !lotId}>
            Record vote
          </button>
        </form>
      )}
    </li>
  );
};

const AddMotionForm: React.FC<{ meetingId: string; busy: boolean; run: Run }> = ({ meetingId, busy, run }) => {
  const [f, setF] = useState({ title: '', body: '', resolutionType: 'ordinary' as Motion['resolutionType'], weighting: 'per_lot' as Motion['weighting'], secretBallot: false });
  return (
    <form
      className="rounded-xl border border-dashed border-[#D5E5F2] p-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.title.trim()) return;
        void run(async () => {
          await addMotion(meetingId, { title: f.title.trim(), ...(f.body.trim() ? { body: f.body.trim() } : {}), resolutionType: f.resolutionType, weighting: f.weighting, secretBallot: f.secretBallot });
          return 'Motion added.';
        }, 'The motion could not be added.').then((ok) => ok && setF((x) => ({ ...x, title: '', body: '' })));
      }}
    >
      <div>
        <label htmlFor="mo-title" className={labelCls}>
          New motion
        </label>
        <input id="mo-title" maxLength={300} placeholder="e.g. That the 2027 budget be adopted" className={input} value={f.title} onChange={(e) => setF((x) => ({ ...x, title: e.target.value }))} />
      </div>
      <div>
        <label htmlFor="mo-body" className={labelCls}>
          Wording / explanation (optional)
        </label>
        <textarea id="mo-body" maxLength={10_000} rows={2} className={input} value={f.body} onChange={(e) => setF((x) => ({ ...x, body: e.target.value }))} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="mo-type" className={labelCls}>
            Resolution
          </label>
          <select id="mo-type" className={input} value={f.resolutionType} onChange={(e) => setF((x) => ({ ...x, resolutionType: e.target.value as Motion['resolutionType'] }))}>
            <option value="ordinary">Ordinary (&gt;50%)</option>
            <option value="special">Special (≥75%)</option>
            <option value="unanimous">Unanimous</option>
            <option value="committee">Committee</option>
          </select>
        </div>
        <div>
          <label htmlFor="mo-weight" className={labelCls}>
            Weighting
          </label>
          <select id="mo-weight" className={input} value={f.weighting} onChange={(e) => setF((x) => ({ ...x, weighting: e.target.value as Motion['weighting'] }))}>
            <option value="per_lot">One vote per lot</option>
            <option value="entitlement">By lot entitlement</option>
          </select>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-[#102747] pb-1.5">
          <input type="checkbox" checked={f.secretBallot} onChange={(e) => setF((x) => ({ ...x, secretBallot: e.target.checked }))} /> Secret ballot
        </label>
        <button type="submit" className={small} disabled={busy || !f.title.trim()}>
          Add motion
        </button>
      </div>
    </form>
  );
};

const AttendanceForm: React.FC<{ meeting: MeetingDetail; lots: Lot[] | null; busy: boolean; run: Run }> = ({ meeting, lots, busy, run }) => {
  const [picked, setPicked] = useState<string[]>([]);
  if (!lots) return <p className="text-[11px] text-[#71849A]">Loading lots…</p>;
  const present = new Set(meeting.attendance.map((a) => a.lotId));
  const absent = lots.filter((l) => !present.has(l.id));
  if (!absent.length) return <p className="text-[11px] text-[#71849A]">Every lot is recorded as present.</p>;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!picked.length) return;
        void run(async () => {
          await recordAttendance(meeting.id, picked);
          return `${picked.length} lot(s) recorded as present.`;
        }, 'The attendance could not be recorded.').then((ok) => ok && setPicked([]));
      }}
    >
      <fieldset className="flex flex-wrap gap-x-3 gap-y-1 max-h-32 overflow-y-auto">
        <legend className={labelCls}>Mark lots present</legend>
        {absent.map((l) => (
          <label key={l.id} className="flex items-center gap-1 text-xs text-[#102747]">
            <input type="checkbox" checked={picked.includes(l.id)} onChange={() => setPicked((p) => (p.includes(l.id) ? p.filter((x) => x !== l.id) : [...p, l.id]))} /> {lotLabel(l)}
          </label>
        ))}
      </fieldset>
      <button type="submit" className={small} disabled={busy || !picked.length}>
        Record attendance
      </button>
    </form>
  );
};

const ProxyForm: React.FC<{ meeting: MeetingDetail; lots: Lot[] | null; busy: boolean; run: Run }> = ({ meeting, lots, busy, run }) => {
  const [lotId, setLotId] = useState('');
  const [contactId, setContactId] = useState('');
  if (!lots) return <p className="text-[11px] text-[#71849A]">Loading lots…</p>;
  const lodged = new Set(meeting.proxies.map((p) => p.grantorLotId));
  const grantors = lots.filter((l) => !lodged.has(l.id));
  // Proxy holders offered here are the owners of the scheme's lots (contacts already on record).
  const holders = [...new Map(lots.flatMap((l) => l.owners.map((o) => [o.contactId, o.name] as const))).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  if (!grantors.length) return <p className="text-[11px] text-[#71849A]">Every lot already has a proxy.</p>;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!lotId || !contactId) return;
        void run(async () => {
          await lodgeProxy(meeting.id, { grantorLotId: lotId, proxyContactId: contactId });
          return 'Proxy lodged.';
        }, 'The proxy could not be lodged.').then((ok) => {
          if (!ok) return;
          setLotId('');
          setContactId('');
        });
      }}
    >
      <div>
        <label htmlFor="px-lot" className={labelCls}>
          Lot giving the proxy
        </label>
        <select id="px-lot" className={input} value={lotId} onChange={(e) => setLotId(e.target.value)}>
          <option value="">Choose…</option>
          {grantors.map((l) => (
            <option key={l.id} value={l.id}>
              {lotLabel(l)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="px-holder" className={labelCls}>
          Proxy holder (an owner in this scheme)
        </label>
        <select id="px-holder" className={input} value={contactId} onChange={(e) => setContactId(e.target.value)}>
          <option value="">Choose…</option>
          {holders.map(([cid, name]) => (
            <option key={cid} value={cid}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className={small} disabled={busy || !lotId || !contactId}>
        Lodge proxy
      </button>
    </form>
  );
};
