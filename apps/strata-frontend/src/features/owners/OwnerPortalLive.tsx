import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CalendarDays, CreditCard, FileText, Home, Loader2, LogOut, MessageSquare, Receipt } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { signOut } from '../../services/auth/oidc';
import { answerLost, apiErrorMessage, apiWriteErrorMessage } from '../../services/api/vertexApi';
import { newIdempotencyKey } from '../../services/api/strataFinanceWrites';
import {
  castVote,
  documentDownloadUrl,
  fetchBallot,
  fetchDocuments,
  fetchLotStatement,
  fetchMyMeetings,
  fetchPortalHome,
  fetchSchemeSummary,
  fetchWall,
  postToWall,
  startPortalPayment,
  type Ballot,
  type LotStatement,
  type Meeting,
  type PortalDocument,
  type PortalHome,
  type PortalLot,
  type SchemeSummary,
  type VoteChoice,
  type WallPost,
} from '../../services/api/portalApi';
import { safeCheckoutUrl } from './PayLinkPage';

type Tab = 'home' | 'statement' | 'meetings' | 'community' | 'documents';

const card = 'bg-white rounded-xl border border-[#E5EEF5] shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const btn = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed';
const btnSecondary = 'px-3 py-1.5 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';

function dateText(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function dateTimeText(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const lotText = (l: Pick<PortalLot, 'lotNumber' | 'unitLabel'>) => `Lot ${l.lotNumber}${l.unitLabel ? ` (${l.unitLabel})` : ''}`;

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {text}
    </p>
  ) : null;

const Loading: React.FC<{ text?: string }> = ({ text = 'Loading…' }) => (
  <p role="status" className="flex items-center gap-2 text-sm text-[#334B68]">
    <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {text}
  </p>
);

/**
 * Owner Portal (FE-05): the signed-in owner's lots, balances, statement, meetings and voting, community wall and
 * documents, all from the Vertex API. Replaces the mock OwnerPortal on /portal and /owner-portal. There is no sample
 * data: when the API cannot answer, the screen says so and shows no figures.
 */
export const OwnerPortalLive: React.FC = () => {
  const [tab, setTab] = useState<Tab>('home');
  const [home, setHome] = useState<PortalHome | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchPortalHome()
      .then((h) => active && setHome(h))
      .catch((e) => active && setError(apiErrorMessage(e, 'Your portal could not be loaded.')));
    return () => {
      active = false;
    };
  }, []);

  const ownedLots = useMemo(() => (home?.lots ?? []).filter((l) => l.relation === 'owner'), [home]);
  const schemes = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of home?.lots ?? []) m.set(l.schemeId, l.schemeName);
    for (const c of home?.committee ?? []) m.set(c.schemeId, c.schemeName);
    return [...m].map(([id, name]) => ({ id, name }));
  }, [home]);
  const linked = Boolean(home && (home.lots.length || home.committee.length));

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; show: boolean }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" />, show: true },
    { id: 'statement', label: 'Levy statement', icon: <Receipt className="w-4 h-4" />, show: ownedLots.length > 0 },
    { id: 'meetings', label: 'Meetings & voting', icon: <CalendarDays className="w-4 h-4" />, show: linked },
    { id: 'community', label: 'Community wall', icon: <MessageSquare className="w-4 h-4" />, show: schemes.length > 0 },
    { id: 'documents', label: 'Documents', icon: <FileText className="w-4 h-4" />, show: schemes.length > 0 },
  ];

  return (
    <div className="min-h-screen bg-[#F4F8FC] text-[#334B68] font-sans">
      <header className="bg-[#08294A] text-white px-4 py-3 shadow-md">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Building2 className="w-5 h-5 text-[#00B5A4]" aria-hidden />
            <span className="font-bold text-sm">Vertex Strata · Owner Portal</span>
          </div>
          <button type="button" onClick={() => void signOut()} className="flex items-center gap-1.5 text-xs font-semibold text-white/80 hover:text-white">
            <LogOut className="w-4 h-4" aria-hidden /> Sign out
          </button>
        </div>
      </header>

      {linked && (
        <nav aria-label="Owner portal" className="bg-white border-b border-[#E5EEF5]">
          <div className="max-w-5xl mx-auto px-4 flex gap-1 overflow-x-auto">
            {tabs
              .filter((t) => t.show)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-current={tab === t.id ? 'page' : undefined}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap ${tab === t.id ? 'border-[#00B5A4] text-[#102747]' : 'border-transparent text-[#71849A] hover:text-[#102747]'}`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
          </div>
        </nav>
      )}

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-4">
        <Alert text={error} />
        {!home && !error && <Loading text="Loading your portal…" />}
        {home && !linked && (
          <div className={`${card} px-5 py-6 text-sm text-[#102747]`} role="status">
            Your sign-in is not linked to a lot yet. Please ask your strata manager to link your owner record to this login.
          </div>
        )}
        {home && linked && tab === 'home' && <HomeTab home={home} />}
        {home && linked && tab === 'statement' && <StatementTab lots={ownedLots} />}
        {home && linked && tab === 'meetings' && <MeetingsTab />}
        {home && linked && tab === 'community' && <CommunityTab schemes={schemes} />}
        {home && linked && tab === 'documents' && <DocumentsTab schemes={schemes} lots={home.lots} />}
      </main>
    </div>
  );
};

// ------------------------------------------------------------------------------------------------------------ home

const HomeTab: React.FC<{ home: PortalHome }> = ({ home }) => (
  <div className="space-y-4">
    {home.lots.length > 0 && (
      <section aria-labelledby="my-lots" className="space-y-3">
        <h1 id="my-lots" className="text-lg font-bold text-[#102747]">
          My lots
        </h1>
        <div className="grid gap-3 md:grid-cols-2">
          {home.lots.map((l) => (
            <LotCard key={l.lotId} lot={l} />
          ))}
        </div>
        <p className="text-[11px] text-[#71849A]">Balances as at {dateText(home.asAt)}.</p>
      </section>
    )}
    {home.committee.length > 0 && (
      <section aria-labelledby="committee" className="space-y-3">
        <h2 id="committee" className="text-base font-bold text-[#102747]">
          Committee
        </h2>
        {home.committee.map((c) => (
          <CommitteeCard key={c.schemeId} schemeId={c.schemeId} schemeName={c.schemeName} position={c.position} summary={c.summary} />
        ))}
      </section>
    )}
  </div>
);

const LotCard: React.FC<{ lot: PortalLot }> = ({ lot }) => {
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);

  const pay = async () => {
    setPaying(true);
    setPayError(null);
    keyRef.current ??= newIdempotencyKey();
    try {
      const intent = await startPortalPayment(lot.lotId, keyRef.current);
      const url = safeCheckoutUrl(intent.checkoutUrl);
      if (!url) throw new Error('bad checkout url');
      window.location.assign(url);
    } catch (e) {
      // A lost answer keeps the key, so trying again returns the same checkout; any other failure starts afresh.
      if (!answerLost(e)) keyRef.current = null;
      setPayError(apiWriteErrorMessage(e, 'The payment could not be started.'));
      setPaying(false);
    }
  };

  return (
    <article className={`${card} p-4 space-y-3`}>
      <div>
        <h2 className="text-sm font-bold text-[#102747]">
          {lot.schemeName} · {lotText(lot)}
        </h2>
        <p className="text-[11px] text-[#71849A]">
          {lot.relation === 'owner' ? 'Owner' : 'Occupier'}
          {lot.crn ? ` · Customer reference ${lot.crn}` : ''}
        </p>
      </div>
      {lot.relation === 'owner' && lot.outstanding ? (
        <dl className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <dt className="text-[#71849A]">Owing</dt>
            <dd className="font-bold text-[#102747]">
              <MoneyText cents={lot.outstanding.amountCents} currency={lot.outstanding.currency} />
            </dd>
          </div>
          <div>
            <dt className="text-[#71849A]">Overdue</dt>
            <dd className={`font-bold ${lot.overdue && lot.overdue.amountCents > 0 ? 'text-rose-700' : 'text-[#102747]'}`}>
              <MoneyText cents={lot.overdue?.amountCents ?? 0} currency={lot.outstanding.currency} />
            </dd>
          </div>
          <div>
            <dt className="text-[#71849A]">Next due</dt>
            <dd className="font-bold text-[#102747]">{dateText(lot.nextDueDate)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-xs text-[#71849A]">Levies for this lot are paid by its owner.</p>
      )}
      {lot.relation === 'owner' && lot.outstanding && lot.outstanding.amountCents === 0 && <p className="text-xs text-emerald-700">Nothing is owing on this lot. Thank you.</p>}
      {lot.canPay && (
        <button type="button" className={btn} disabled={paying} onClick={() => void pay()}>
          {paying ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CreditCard className="w-4 h-4" aria-hidden />}
          {paying ? 'Opening the payment page…' : 'Pay what is owing'}
        </button>
      )}
      <Alert text={payError} />
    </article>
  );
};

const CommitteeCard: React.FC<{ schemeId: string; schemeName: string; position: string | null; summary: boolean }> = ({ schemeId, schemeName, position, summary }) => {
  const [data, setData] = useState<SchemeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!summary) return;
    let active = true;
    fetchSchemeSummary(schemeId)
      .then((s) => active && setData(s))
      .catch((e) => active && setError(apiErrorMessage(e, 'The scheme summary could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, summary]);
  const tiles = data
    ? [
        ['Trust cash', data.trustCash],
        ['Admin fund', data.adminCash],
        ['Capital works fund', data.capitalWorksCash],
        ['Investments', data.investments],
        ['Scheme arrears', data.schemeArrears],
      ] as const
    : [];
  return (
    <article className={`${card} p-4 space-y-3`}>
      <h3 className="text-sm font-bold text-[#102747]">
        {schemeName}
        {position ? <span className="font-medium text-[#71849A]"> · {position}</span> : null}
      </h3>
      {!summary && <p className="text-xs text-[#71849A]">Your committee role does not include the scheme's financial summary.</p>}
      <Alert text={error} />
      {summary && !data && !error && <Loading />}
      {data && (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            {tiles.map(([label, m]) => (
              <div key={label}>
                <dt className="text-[#71849A]">{label}</dt>
                <dd className="font-bold text-[#102747]">
                  <MoneyText cents={m.amountCents} currency={m.currency} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-[11px] text-[#71849A]">
            As at {dateText(data.asAt)}.{' '}
            {data.bankBalance ? (
              <>
                Bank balance <MoneyText cents={data.bankBalance.amountCents} currency={data.bankBalance.currency} /> per statement of {dateText(data.bankStatementDate)}.
              </>
            ) : (
              'No bank statement imported yet.'
            )}
          </p>
        </>
      )}
    </article>
  );
};

// ------------------------------------------------------------------------------------------------------ statement

const StatementTab: React.FC<{ lots: PortalLot[] }> = ({ lots }) => {
  const [lotId, setLotId] = useState(lots[0]?.lotId ?? '');
  const [data, setData] = useState<LotStatement | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!lotId) return;
    let active = true;
    setData(null);
    setError(null);
    fetchLotStatement(lotId)
      .then((s) => active && setData(s))
      .catch((e) => active && setError(apiErrorMessage(e, 'The statement could not be loaded.')));
    return () => {
      active = false;
    };
  }, [lotId]);
  const currency = data?.closingBalance.currency;
  return (
    <section className={`${card} p-5 space-y-3`} aria-labelledby="statement">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="statement" className="text-base font-bold text-[#102747]">
          Levy statement
        </h1>
        {lots.length > 1 && (
          <select aria-label="Lot" className="rounded-lg border border-[#D5E5F2] px-2 py-1.5 text-xs" value={lotId} onChange={(e) => setLotId(e.target.value)}>
            {lots.map((l) => (
              <option key={l.lotId} value={l.lotId}>
                {l.schemeName} · {lotText(l)}
              </option>
            ))}
          </select>
        )}
      </div>
      <Alert text={error} />
      {!data && !error && <Loading />}
      {data && data.lines.length === 0 && <p className="text-sm text-[#102747]">No levies or payments have been recorded for this lot yet.</p>}
      {data && data.lines.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5] text-left text-[11px] uppercase tracking-wider text-[#102747]">
                <th className="py-2 px-2">Date</th>
                <th className="py-2 px-2">Description</th>
                <th className="py-2 px-2">Fund</th>
                <th className="py-2 px-2 text-right">Charged</th>
                <th className="py-2 px-2 text-right">Paid</th>
                <th className="py-2 px-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {data.lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-2 px-2 whitespace-nowrap">{dateText(l.date)}</td>
                  <td className="py-2 px-2">{l.description}</td>
                  <td className="py-2 px-2">{l.fund === 'capital_works' ? 'Capital works' : l.fund === 'admin' ? 'Admin' : '—'}</td>
                  <td className="py-2 px-2 text-right">{l.debit.amountCents ? <MoneyText cents={l.debit.amountCents} currency={currency} /> : ''}</td>
                  <td className="py-2 px-2 text-right">{l.credit.amountCents ? <MoneyText cents={l.credit.amountCents} currency={currency} /> : ''}</td>
                  <td className="py-2 px-2 text-right">
                    <MoneyText cents={l.runningBalance.amountCents} currency={currency} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#E5EEF5] font-bold text-[#102747]">
                <td className="py-2 px-2" colSpan={5}>
                  Balance (a negative balance is a credit on your lot)
                </td>
                <td className="py-2 px-2 text-right">
                  <MoneyText cents={data.closingBalance.amountCents} currency={currency} showParensForNegative={false} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};

// ------------------------------------------------------------------------------------------------------- meetings

const CHOICES: Array<{ id: VoteChoice; label: string }> = [
  { id: 'for', label: 'For' },
  { id: 'against', label: 'Against' },
  { id: 'abstain', label: 'Abstain' },
];

const MeetingsTab: React.FC = () => {
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetchMyMeetings()
      .then((m) => active && setMeetings(m))
      .catch((e) => active && setError(apiErrorMessage(e, 'Your meetings could not be loaded.')));
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="space-y-3" aria-labelledby="meetings">
      <h1 id="meetings" className="text-base font-bold text-[#102747]">
        Meetings & voting
      </h1>
      <Alert text={error} />
      {!meetings && !error && <Loading />}
      {meetings && meetings.length === 0 && <p className={`${card} px-5 py-4 text-sm text-[#102747]`}>There are no upcoming meetings where you hold a vote.</p>}
      {meetings?.map((m) => (
        <article key={m.id} className={`${card} p-4 space-y-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#102747]">{m.type.toUpperCase()} meeting</h2>
              <p className="text-xs text-[#71849A]">
                {dateTimeText(m.scheduledAt)} · {m.mode}
                {m.location ? ` · ${m.location}` : ''} · {m.status === 'open' ? 'Voting open' : 'Notice issued'}
              </p>
            </div>
            <button type="button" className={btnSecondary} onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id}>
              {open === m.id ? 'Hide motions' : 'View motions'}
            </button>
          </div>
          {open === m.id && <BallotPanel meetingId={m.id} />}
        </article>
      ))}
    </section>
  );
};

const BallotPanel: React.FC<{ meetingId: string }> = ({ meetingId }) => {
  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const load = useCallback(() => {
    fetchBallot(meetingId)
      .then(setBallot)
      .catch((e) => setError(apiErrorMessage(e, 'The ballot could not be loaded.')));
  }, [meetingId]);
  useEffect(load, [load]);

  const vote = async (motionId: string, lotId: string, choice: VoteChoice) => {
    setWorking(`${motionId}:${lotId}`);
    setError(null);
    try {
      await castVote(motionId, lotId, choice);
      load();
    } catch (e) {
      setError(apiWriteErrorMessage(e, 'Your vote could not be recorded.'));
    } finally {
      setWorking(null);
    }
  };

  if (error && !ballot) return <Alert text={error} />;
  if (!ballot) return <Loading />;
  const votingOpen = ballot.meeting.status === 'open';
  const lotNo = new Map(ballot.lots.map((l) => [l.lotId, l]));
  return (
    <div className="space-y-3 pt-2 border-t border-[#F0F5FA]">
      <Alert text={error} />
      {!votingOpen && <p className="text-xs text-[#71849A]">Voting opens when the meeting opens.</p>}
      {ballot.motions.length === 0 && <p className="text-xs text-[#102747]">No motions have been published for this meeting yet.</p>}
      {ballot.motions.map((m) => (
        <div key={m.id} className="space-y-1.5">
          <p className="text-sm font-bold text-[#102747]">
            Motion {m.number}: {m.title} <span className="font-medium text-[11px] text-[#71849A]">({m.resolutionType.replace(/_/g, ' ')})</span>
          </p>
          {m.body && <p className="text-xs text-[#334B68] whitespace-pre-line">{m.body}</p>}
          {m.myVotes.map((v) => {
            const lot = lotNo.get(v.lotId);
            const canVote = votingOpen && m.status === 'open';
            return (
              <div key={v.lotId} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#71849A]">
                  Lot {lot?.lotNumber}
                  {lot?.viaProxy ? ' (as proxy)' : ''}:
                </span>
                {canVote ? (
                  CHOICES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={v.choice === c.id}
                      disabled={working === `${m.id}:${v.lotId}`}
                      onClick={() => void vote(m.id, v.lotId, c.id)}
                      className={`px-2.5 py-1 rounded-lg border font-bold ${v.choice === c.id ? 'bg-[#102747] text-white border-[#102747]' : 'bg-white text-[#102747] border-[#D5E5F2] hover:bg-[#F4F8FC]'} disabled:opacity-50`}
                    >
                      {c.label}
                    </button>
                  ))
                ) : (
                  <span className="font-bold text-[#102747]">{v.choice ? `You voted ${v.choice}` : 'No vote'}</span>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

// ------------------------------------------------------------------------------------------------------ community

const CommunityTab: React.FC<{ schemes: Array<{ id: string; name: string }> }> = ({ schemes }) => {
  const [schemeId, setSchemeId] = useState(schemes[0]?.id ?? '');
  const [posts, setPosts] = useState<WallPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!schemeId) return;
    let active = true;
    setPosts(null);
    setError(null);
    fetchWall(schemeId)
      .then((p) => active && setPosts(p))
      .catch((e) => active && setError(apiErrorMessage(e, 'The community wall could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, tick]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setPosting(true);
    setError(null);
    try {
      await postToWall(schemeId, draft.trim());
      setDraft('');
      setTick((n) => n + 1);
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'Your post could not be published.'));
    } finally {
      setPosting(false);
    }
  };

  return (
    <section className={`${card} p-5 space-y-3`} aria-labelledby="wall">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="wall" className="text-base font-bold text-[#102747]">
          Community wall
        </h1>
        {schemes.length > 1 && (
          <select aria-label="Scheme" className="rounded-lg border border-[#D5E5F2] px-2 py-1.5 text-xs" value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <form onSubmit={(e) => void submit(e)} className="space-y-2">
        <label htmlFor="wall-post" className="sr-only">
          New post
        </label>
        <textarea id="wall-post" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={4000} rows={3} placeholder="Share something with your neighbours…" className="w-full rounded-lg border border-[#D5E5F2] px-3 py-2 text-sm" />
        <button type="submit" className={btn} disabled={posting || !draft.trim()}>
          {posting ? 'Posting…' : 'Post'}
        </button>
      </form>
      <Alert text={error} />
      {!posts && !error && <Loading />}
      {posts && posts.length === 0 && <p className="text-sm text-[#102747]">No posts yet.</p>}
      <ul className="space-y-2">
        {posts?.map((p) => (
          <li key={p.id} className="rounded-lg border border-[#F0F5FA] px-3 py-2">
            <p className="text-[11px] text-[#71849A]">
              {p.pinned ? 'Pinned · ' : ''}
              {p.authorName} · {dateTimeText(p.createdAt)}
            </p>
            <p className="text-sm text-[#102747] whitespace-pre-line">{p.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};

// ------------------------------------------------------------------------------------------------------ documents

const DocumentsTab: React.FC<{ schemes: Array<{ id: string; name: string }>; lots: PortalLot[] }> = ({ schemes, lots }) => {
  const [docs, setDocs] = useState<Array<PortalDocument & { where: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const sources = [...schemes.map((s) => ({ type: 'scheme' as const, id: s.id, where: s.name })), ...lots.map((l) => ({ type: 'lot' as const, id: l.lotId, where: `${l.schemeName} · ${lotText(l)}` }))];
    Promise.all(sources.map(async (s) => (await fetchDocuments(s.type, s.id)).map((d) => ({ ...d, where: s.where }))))
      .then((all) => active && setDocs(all.flat().filter((d) => d.scanStatus === 'clean')))
      .catch((e) => active && setError(apiErrorMessage(e, 'Your documents could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemes, lots]);

  const open = async (id: string) => {
    setOpening(id);
    setError(null);
    try {
      const url = safeCheckoutUrl(await documentDownloadUrl(id));
      if (!url) throw new Error('bad download url');
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      setError(apiErrorMessage(e, 'The document could not be opened.'));
    } finally {
      setOpening(null);
    }
  };

  return (
    <section className={`${card} p-5 space-y-3`} aria-labelledby="docs">
      <h1 id="docs" className="text-base font-bold text-[#102747]">
        Documents
      </h1>
      <Alert text={error} />
      {!docs && !error && <Loading />}
      {docs && docs.length === 0 && <p className="text-sm text-[#102747]">No documents have been shared with you yet.</p>}
      {docs && docs.length > 0 && (
        <ul className="divide-y divide-[#F0F5FA]">
          {docs.map((d) => (
            <li key={`${d.where}:${d.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-bold text-[#102747]">{d.title}</p>
                <p className="text-[11px] text-[#71849A]">
                  {d.where} · {d.kind.replace(/_/g, ' ')} · {dateText(d.createdAt)}
                </p>
              </div>
              <button type="button" className={btnSecondary} disabled={opening === d.id} onClick={() => void open(d.id)}>
                {opening === d.id ? 'Opening…' : 'Open'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
