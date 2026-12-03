import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CreditCard, Download, FileText, Vote } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MoneyText } from '../../components/common/MoneyText';
import { RequireSignIn } from '../auth/SignInGate';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import { safeCheckoutUrl } from './PayLinkPage';
import { WallFeed } from './WallFeed';
import { Alert, Loading, NoAccess, Notice, card, dateText, dateTimeText, input, labelCls, primary, secondary, small, td, th } from './ownerUi';
import { useCan } from '../../services/api/myPermissions';
import { answerLost, apiErrorMessage, apiWriteErrorMessage } from '../../services/api/vertexApi';
import { newIdempotencyKey } from '../../services/api/strataFinanceWrites';
import { downloadOwnerStatement, fetchLotLedger, type LotLedger } from '../../services/api/strataPropertyApi';
import type { WallKind } from '../../services/api/commsApi';
import {
  MEETING_TYPE_TEXT,
  castVote,
  decideApproval,
  documentDownloadUrl,
  fetchBallot,
  fetchDocuments,
  fetchMyMeetings,
  fetchMyPendingApprovals,
  fetchPortalHome,
  fetchSchemeSummary,
  sizeText,
  startPortalPayment,
  type ApprovalRequest,
  type Ballot,
  type PortalDocument,
  type PortalHome,
  type PortalLot,
  type SchemeSummary,
  type VoteChoice,
  type VoterMeeting,
} from '../../services/api/ownerPortalApi';

interface OwnerPortalProps {
  /** Kept for the existing routes; what the user sees now comes from the API (their lots and committee seats). */
  initialRole?: 'owner' | 'committee';
}

type PortalTab = 'home' | 'statement' | 'docs' | 'wall' | 'meetings' | 'approvals';

const lotText = (l: Pick<PortalLot, 'lotNumber' | 'unitLabel'>) => `Lot ${l.lotNumber}${l.unitLabel ? ` (${l.unitLabel})` : ''}`;

/**
 * Vertex Owner Portal (F-ST-12, API M6). Shown at /owner-portal outside the staff shell, so it asks for sign-in itself.
 * Everything comes from the signed-in user's own records: GET /portal/home (lots owned or occupied today, what is owed,
 * committee seats), the committee fund summary, the lot ledger, scheme and lot documents, the scheme walls, the
 * meetings where they hold a vote, and the approvals they may decide. Not offered because there is no API for owners:
 * maintenance requests, a contacts directory and notification preferences.
 */
export const OwnerPortal: React.FC<OwnerPortalProps> = () => (
  <RequireSignIn>
    <PortalScreen />
  </RequireSignIn>
);

const PortalScreen: React.FC = () => {
  const navigate = useNavigate();
  const { can, loaded } = useCan();
  const [home, setHome] = useState<PortalHome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<PortalTab>('home');
  const [lotId, setLotId] = useState('');
  const canRead = can('strata.scheme.read');

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    fetchPortalHome()
      .then((h) => {
        if (!active) return;
        setHome(h);
        setLotId((cur) => cur || h.lots[0]?.lotId || '');
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'Your portal could not be loaded.')));
    return () => {
      active = false;
    };
  }, [canRead]);

  const lot = home?.lots.find((l) => l.lotId === lotId) ?? null;
  const tabs: Array<[PortalTab, string]> = [
    ['home', 'Dashboard'],
    ['statement', 'My Levy Statement'],
    ['docs', 'Documents'],
    ['wall', 'Notice Wall'],
    ['meetings', 'Meetings & Vote'],
    ...(home?.committee.length ? ([['approvals', 'Committee Approvals']] as Array<[PortalTab, string]>) : []),
  ];

  return (
    <div className="min-h-screen bg-[#F4F8FC] text-[#334B68] font-sans">
      <header className="bg-[#08294A] text-white sticky top-0 z-40 px-4 py-3 shadow-md">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-white shadow">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-sm tracking-wide">VERTEX OWNER PORTAL</div>
              <div className="text-[10px] text-teal-300 font-medium">{lot ? `${lot.schemeName} · ${lotText(lot)}` : home ? 'No lots linked to your login' : ''}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {home && home.lots.length > 1 && (
              <>
                <label htmlFor="portal-lot" className="sr-only">
                  Lot
                </label>
                <select id="portal-lot" className="bg-white/10 border border-white/20 rounded px-2 py-1 text-white text-xs" value={lotId} onChange={(e) => setLotId(e.target.value)}>
                  {home.lots.map((l) => (
                    <option key={l.lotId} value={l.lotId} className="text-[#102747]">
                      {l.schemeName} · {lotText(l)}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button type="button" onClick={() => navigate('/app/strata/dashboard')} className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-bold">
              Staff console
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
        {!loaded ? (
          <Loading />
        ) : !canRead ? (
          <NoAccess what="the Owner Portal is for owners, occupiers and committee members" />
        ) : (
          <>
            <nav className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-bold border-b border-[#E5EEF5]">
              {tabs.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={`px-4 py-2 rounded-lg whitespace-nowrap ${tab === id ? 'bg-[#00B5A4] text-white shadow-xs' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <Alert text={error} />
            {!home && !error && <Loading />}
            {home && tab === 'home' && <HomeTab home={home} can={can} onMeetings={() => setTab('meetings')} />}
            {home && tab === 'statement' && <StatementTab lot={lot} can={can} />}
            {home && tab === 'docs' && <DocsTab lot={lot} can={can} />}
            {home && tab === 'wall' && <WallTab home={home} lot={lot} can={can} />}
            {home && tab === 'meetings' && <MeetingsTab can={can} />}
            {home && tab === 'approvals' && <ApprovalsTab />}
          </>
        )}
      </main>
    </div>
  );
};

type Can = (permission: string) => boolean;

// ---- home ----------------------------------------------------------------------------------------------------------------

const HomeTab: React.FC<{ home: PortalHome; can: Can; onMeetings: () => void }> = ({ home, can, onMeetings }) => {
  const canVote = can('strata.vote.cast');
  const [meetings, setMeetings] = useState<VoterMeeting[] | null>(null);
  useEffect(() => {
    if (!canVote) return;
    fetchMyMeetings()
      .then(setMeetings)
      .catch(() => setMeetings([])); // the banner is optional; the Meetings tab shows the error
  }, [canVote]);
  const next = meetings?.[0];

  return (
    <div className="space-y-5">
      {home.lots.length === 0 && home.committee.length === 0 && (
        <div className={card}>
          <p className="text-xs text-[#334B68]">Your login is not linked to any lot you own or occupy today. If this is wrong, ask your strata manager to link your contact record.</p>
        </div>
      )}
      {home.lots.map((l) => (
        <LotCard key={l.lotId} lot={l} canPay={can('strata.payment.create') && l.canPay} />
      ))}

      {next && (
        <div className="bg-gradient-to-r from-[#08294A] to-[#102747] text-white p-4 rounded-xl shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-[#00B5A4] text-white">{next.status === 'open' ? 'Voting open' : 'Upcoming meeting'}</span>
            <h3 className="font-extrabold text-sm mt-1">{MEETING_TYPE_TEXT[next.type]}</h3>
            <p className="text-xs text-white/70">
              {dateTimeText(next.scheduledAt)} · {next.mode}
              {meetings && meetings.length > 1 ? ` · ${meetings.length - 1} more` : ''}
            </p>
          </div>
          <button type="button" onClick={onMeetings} className="px-4 py-2 bg-white text-slate-900 hover:bg-slate-100 rounded-lg text-xs font-bold flex items-center gap-1.5">
            <Vote className="w-3.5 h-3.5 text-[#00B5A4]" /> {next.status === 'open' ? 'Vote now' : 'View motions'}
          </button>
        </div>
      )}

      {home.committee.map((c) => (
        <div key={c.schemeId} className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wider text-[#71849A]">Scheme financial overview · {c.schemeName}</h2>
            <span className="text-[11px] text-teal-700 font-bold">Committee{c.position ? ` · ${c.position}` : ''}</span>
          </div>
          {c.summary ? <SummaryTiles schemeId={c.schemeId} /> : <NoAccess what="the fund summary of this scheme" />}
        </div>
      ))}
    </div>
  );
};

const LotCard: React.FC<{ lot: PortalLot; canPay: boolean }> = ({ lot, canPay }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);

  const pay = async () => {
    setBusy(true);
    setError(null);
    keyRef.current ??= newIdempotencyKey();
    try {
      const r = await startPortalPayment(lot.lotId, keyRef.current);
      const url = safeCheckoutUrl(r.checkoutUrl);
      if (!url) throw new Error('bad checkout url');
      window.location.assign(url);
    } catch (err) {
      if (!answerLost(err)) keyRef.current = null;
      setError(err instanceof Error && err.message === 'bad checkout url' ? 'The payment provider did not return a usable checkout address.' : apiWriteErrorMessage(err, 'The payment could not be started.'));
      setBusy(false);
    }
  };

  return (
    <div className="bg-white p-5 rounded-xl border border-[#E5EEF5] shadow-2xs space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            {lot.schemeName} · {lotText(lot)} · {lot.relation === 'owner' ? 'Owner' : 'Occupier'}
          </span>
          {lot.outstanding ? (
            <>
              <div className="flex flex-wrap items-baseline gap-3 mt-1">
                <span className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${lot.outstanding.amountCents > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  <MoneyText cents={lot.outstanding.amountCents} currency={lot.outstanding.currency} />
                </span>
                {lot.overdue && lot.overdue.amountCents > 0 && (
                  <span className="px-2.5 py-0.5 rounded text-[11px] font-extrabold bg-amber-100 text-amber-800">
                    Overdue <MoneyText cents={lot.overdue.amountCents} currency={lot.overdue.currency} />
                  </span>
                )}
              </div>
              <p className="text-xs text-[#71849A] mt-1">
                {lot.openCharges} open charge{lot.openCharges === 1 ? '' : 's'}
                {lot.nextDueDate ? ` · next due ${dateText(lot.nextDueDate)}` : ''}
                {lot.crn ? (
                  <>
                    {' '}
                    · CRN <strong>{lot.crn}</strong>
                  </>
                ) : null}
              </p>
            </>
          ) : (
            <p className="text-xs text-[#71849A] mt-1">Levies for this lot are paid by its owner.</p>
          )}
        </div>
        {canPay && (
          <button type="button" onClick={() => void pay()} disabled={busy} className={primary + ' px-5 py-2.5'}>
            <CreditCard className="w-4 h-4" /> {busy ? 'Opening checkout…' : 'Pay now'}
          </button>
        )}
      </div>
      {canPay && <p className="text-[10px] text-[#71849A]">You pay on the payment provider&apos;s page. The payment provider is not yet chosen (D-08, default used, not signed off), so this environment may use a mock provider.</p>}
      <Alert text={error} />
    </div>
  );
};

const SummaryTiles: React.FC<{ schemeId: string }> = ({ schemeId }) => {
  const [s, setS] = useState<SchemeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchSchemeSummary(schemeId)
      .then(setS)
      .catch((e) => setError(apiErrorMessage(e, 'The scheme summary could not be loaded.')));
  }, [schemeId]);
  if (error) return <Alert text={error} />;
  if (!s) return <Loading />;
  const tiles: Array<[string, React.ReactNode, string]> = [
    ['Admin fund cash', <MoneyText key="a" cents={s.adminCash.amountCents} currency={s.adminCash.currency} />, 'Day-to-day operations'],
    ['Capital works fund cash', <MoneyText key="c" cents={s.capitalWorksCash.amountCents} currency={s.capitalWorksCash.currency} />, 'Major repairs and reserves'],
    ['Trust cash (ledger)', <MoneyText key="t" cents={s.trustCash.amountCents} currency={s.trustCash.currency} />, s.unassignedCash.amountCents ? 'Includes receipts not yet split by fund' : 'All funds'],
    ['Bank balance', s.bankBalance ? <MoneyText key="b" cents={s.bankBalance.amountCents} currency={s.bankBalance.currency} /> : '—', s.bankStatementDate ? `Statement ${dateText(s.bankStatementDate)}` : 'No statement imported'],
    ['Investments', <MoneyText key="i" cents={s.investments.amountCents} currency={s.investments.currency} />, 'Term deposits'],
    ['Scheme arrears', <MoneyText key="r" cents={s.schemeArrears.amountCents} currency={s.schemeArrears.currency} />, `Overdue as at ${dateText(s.asAt)}`],
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
      {tiles.map(([label, value, hint]) => (
        <div key={label} className="bg-white p-4 rounded-xl border border-[#E5EEF5] shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#102747] block">{label}</span>
          <strong className="text-2xl font-black tracking-tight text-[#102747] block mt-1">{value}</strong>
          <span className="text-[11px] font-medium text-[#71849A]">{hint}</span>
        </div>
      ))}
    </div>
  );
};

// ---- levy statement ---------------------------------------------------------------------------------------------------------

const StatementTab: React.FC<{ lot: PortalLot | null; can: Can }> = ({ lot, can }) => {
  const [ledger, setLedger] = useState<LotLedger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);
  const allowed = can('strata.ledger.read') && lot?.relation === 'owner';
  useEffect(() => {
    if (!allowed || !lot) return;
    let active = true;
    setLedger(null);
    setError(null);
    fetchLotLedger(lot.lotId)
      .then((l) => active && setLedger(l))
      .catch((e) => active && setError(apiErrorMessage(e, 'The statement could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, lot]);

  if (!lot) return <div className={card}><p className="text-xs text-[#334B68]">No lot to show.</p></div>;
  if (!allowed) return <NoAccess what={lot.relation === 'occupier' ? 'the levy statement is for the lot owner' : 'the levy statement'} />;
  return (
    <div className={card + ' space-y-4'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F0F5FA] pb-3">
        <div>
          <h2 className="text-sm font-black text-[#102747]">{lotText(lot)} account ledger</h2>
          <p className="text-[11px] text-[#71849A]">Levies, interest, fees and receipts on your lot, with the running balance.</p>
        </div>
        {can('strata.report.run') && (
          <button
            type="button"
            className={secondary + ' flex items-center gap-1.5'}
            onClick={() => {
              setDlError(null);
              downloadOwnerStatement(lot.lotId, `statement-lot-${lot.lotNumber}.pdf`).catch((e) => setDlError(apiErrorMessage(e, 'The statement PDF could not be downloaded.')));
            }}
          >
            <Download className="w-3.5 h-3.5" /> Statement PDF
          </button>
        )}
      </div>
      <Alert text={dlError} />
      <Alert text={error} />
      {!ledger && !error && <Loading />}
      {ledger && ledger.lines.length === 0 && <p className="text-xs text-[#334B68]">No transactions on this lot yet.</p>}
      {ledger && ledger.lines.length > 0 && (
        <div className="overflow-x-auto border border-[#E5EEF5] rounded-lg">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
                {['Date', 'Description', 'Fund', 'Debit', 'Credit', 'Balance'].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {ledger.lines.map((l, i) => (
                <tr key={`${l.date}-${i}`}>
                  <td className={td + ' whitespace-nowrap'}>{dateText(l.date)}</td>
                  <td className={td}>{l.description}</td>
                  <td className={td}>{l.fund === 'capital_works' ? 'Capital works' : l.fund === 'admin' ? 'Admin' : '—'}</td>
                  <td className={td}>{l.debit.amountCents ? <MoneyText cents={l.debit.amountCents} currency={l.debit.currency} /> : '—'}</td>
                  <td className={td}>{l.credit.amountCents ? <MoneyText cents={l.credit.amountCents} currency={l.credit.currency} /> : '—'}</td>
                  <td className={td + ' font-bold'}>
                    <MoneyText cents={l.runningBalance.amountCents} currency={l.runningBalance.currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ---- documents --------------------------------------------------------------------------------------------------------------

const DocsTab: React.FC<{ lot: PortalLot | null; can: Can }> = ({ lot, can }) => {
  const allowed = can('document.read');
  const [docs, setDocs] = useState<Array<PortalDocument & { where: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);
  useEffect(() => {
    if (!allowed || !lot) return;
    let active = true;
    setDocs(null);
    setError(null);
    Promise.all([fetchDocuments('scheme', lot.schemeId), fetchDocuments('lot', lot.lotId)])
      .then(([s, l]) => active && setDocs([...s.map((d) => ({ ...d, where: lot.schemeName })), ...l.map((d) => ({ ...d, where: lotText(lot) }))]))
      .catch((e) => active && setError(apiErrorMessage(e, 'The documents could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, lot]);

  const open = async (d: PortalDocument) => {
    setDlError(null);
    try {
      const url = safeCheckoutUrl((await documentDownloadUrl(d.id)).url);
      if (url) window.open(url, '_blank', 'noopener');
      else setDlError('The document address was not usable.');
    } catch (e) {
      setDlError(apiErrorMessage(e, 'The document could not be opened.'));
    }
  };

  if (!lot) return <div className={card}><p className="text-xs text-[#334B68]">No lot to show.</p></div>;
  if (!allowed) return <NoAccess what="scheme documents" />;
  return (
    <div className={card + ' space-y-3'}>
      <div>
        <h2 className="text-sm font-black text-[#102747]">Documents</h2>
        <p className="text-[11px] text-[#71849A]">By-laws, minutes, notices and other documents shared with you for {lot.schemeName} and your lot.</p>
      </div>
      <Alert text={dlError} />
      <Alert text={error} />
      {!docs && !error && <Loading />}
      {docs && docs.length === 0 && <p className="text-xs text-[#334B68]">No documents have been shared with you yet.</p>}
      {docs && docs.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {docs.map((d) => (
            <div key={d.id} className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E5EEF5] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                <div className="min-w-0">
                  <strong className="text-slate-900 block truncate">{d.title}</strong>
                  <span className="text-[10px] text-slate-400 block">
                    {d.kind.replace('_', ' ')} · {sizeText(d.sizeBytes)} · {d.where}
                  </span>
                </div>
              </div>
              {d.scanStatus === 'clean' ? (
                <button type="button" onClick={() => void open(d)} className="text-xs font-bold text-[#00B5A4] hover:underline shrink-0">
                  Open
                </button>
              ) : (
                <span className="text-[10px] text-[#71849A] shrink-0">{d.scanStatus === 'pending' ? 'Being scanned' : 'Not available'}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---- walls ------------------------------------------------------------------------------------------------------------------

const WallTab: React.FC<{ home: PortalHome; lot: PortalLot | null; can: Can }> = ({ home, lot, can }) => {
  const schemes = useMemo(() => {
    const m = new Map<string, string>();
    home.lots.forEach((l) => m.set(l.schemeId, l.schemeName));
    home.committee.forEach((c) => m.set(c.schemeId, c.schemeName));
    return [...m.entries()];
  }, [home]);
  const [schemeId, setSchemeId] = useState(lot?.schemeId ?? schemes[0]?.[0] ?? '');
  const [wall, setWall] = useState<WallKind>('community');
  const onCommittee = home.committee.some((c) => c.schemeId === schemeId);

  if (!can('strata.wall.post')) return <NoAccess what="the notice wall" />;
  if (!schemes.length) return <div className={card}><p className="text-xs text-[#334B68]">You are not a member of any scheme, so there is no wall to show.</p></div>;
  return (
    <div className={card + ' space-y-3'}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {schemes.length > 1 && (
          <>
            <label htmlFor="portal-wall-scheme" className={labelCls + ' mb-0'}>
              Scheme
            </label>
            <select
              id="portal-wall-scheme"
              className={input + ' w-64'}
              value={schemeId}
              onChange={(e) => {
                setSchemeId(e.target.value);
                setWall('community');
              }}
            >
              {schemes.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </>
        )}
        {onCommittee &&
          (['community', 'committee'] as const).map((w) => (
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
      {schemeId && <WallFeed key={`${schemeId}:${wall}`} schemeId={schemeId} wall={wall} />}
    </div>
  );
};

// ---- meetings and voting ------------------------------------------------------------------------------------------------------

const CHOICES: Array<[VoteChoice, string, string]> = [
  ['for', 'For', 'bg-emerald-600 text-white border-emerald-600'],
  ['against', 'Against', 'bg-rose-600 text-white border-rose-600'],
  ['abstain', 'Abstain', 'bg-slate-700 text-white border-slate-700'],
];

const MeetingsTab: React.FC<{ can: Can }> = ({ can }) => {
  const allowed = can('strata.vote.cast');
  const [meetings, setMeetings] = useState<VoterMeeting[] | null>(null);
  const [meetingId, setMeetingId] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!allowed) return;
    fetchMyMeetings()
      .then((m) => {
        setMeetings(m);
        setMeetingId((cur) => cur || m[0]?.id || '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'Your meetings could not be loaded.')));
  }, [allowed]);

  if (!allowed) return <NoAccess what="voting is for lot owners and committee members" />;
  return (
    <div className={card + ' space-y-4'}>
      <div>
        <h2 className="text-sm font-black text-[#102747]">Meetings &amp; electronic voting</h2>
        <p className="text-xs text-slate-500 mt-0.5">Meetings where you hold a vote, as owner or proxy. Votes can be cast and changed while the meeting and motion are open.</p>
      </div>
      <Alert text={error} />
      {!meetings && !error && <Loading />}
      {meetings && meetings.length === 0 && <p className="text-xs text-[#334B68]">No meetings with notice issued where you hold a vote.</p>}
      {meetings && meetings.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {meetings.map((m) => (
            <button key={m.id} type="button" aria-pressed={meetingId === m.id} onClick={() => setMeetingId(m.id)} className={meetingId === m.id ? primary : secondary}>
              {MEETING_TYPE_TEXT[m.type]} · {dateText(m.scheduledAt)}
            </button>
          ))}
        </div>
      )}
      {meetingId && <BallotView key={meetingId} meetingId={meetingId} />}
    </div>
  );
};

const BallotView: React.FC<{ meetingId: string }> = ({ meetingId }) => {
  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    fetchBallot(meetingId)
      .then((b) => active && setBallot(b))
      .catch((e) => active && setError(apiErrorMessage(e, 'The ballot could not be loaded.')));
    return () => {
      active = false;
    };
  }, [meetingId, tick]);

  const vote = async (motionId: string, lotId: string, choice: VoteChoice) => {
    setBusy(`${motionId}:${lotId}`);
    setVoteError(null);
    try {
      await castVote(motionId, lotId, choice);
      setTick((n) => n + 1);
    } catch (err) {
      // Re-casting the same choice is harmless, but never promise that a lost answer was recorded.
      setVoteError(unkeyedWriteError(err, 'Your vote could not be recorded.'));
    } finally {
      setBusy(null);
    }
  };

  if (error) return <Alert text={error} />;
  if (!ballot) return <Loading />;
  const m = ballot.meeting;
  const open = m.status === 'open';
  return (
    <div className="space-y-3">
      <div className="text-xs text-[#334B68]">
        <strong className="text-[#102747]">{MEETING_TYPE_TEXT[m.type]}</strong> · {dateTimeText(m.scheduledAt)} · {m.mode}
        {m.location ? ` · ${m.location}` : ''}
        {m.videoLink && safeCheckoutUrl(m.videoLink) && (
          <>
            {' · '}
            <a href={safeCheckoutUrl(m.videoLink)!} target="_blank" rel="noopener noreferrer" className="text-[#00B5A4] font-bold hover:underline">
              Join online
            </a>
          </>
        )}
        <div className="text-[11px] text-[#71849A]">
          Voting for {ballot.lots.map((l) => `Lot ${l.lotNumber}${l.viaProxy ? ' (as proxy)' : ''}`).join(', ')}. {open ? 'Voting is open.' : 'Voting opens when the meeting is opened.'}
        </div>
      </div>
      <Alert text={voteError} />
      {ballot.motions.length === 0 && <p className="text-xs text-[#334B68]">No motions on this meeting yet.</p>}
      {ballot.motions.map((mo) => (
        <div key={mo.id} className="p-4 rounded-xl border border-slate-200 bg-[#F8FAFC] space-y-2">
          <div>
            <span className="text-[10px] font-bold uppercase text-[#008F87]">
              {mo.resolutionType} resolution{mo.secretBallot ? ' · secret ballot' : ''} · {mo.status}
            </span>
            <div className="text-xs font-extrabold text-[#102747] mt-0.5">
              Motion {mo.number}: {mo.title}
            </div>
            {mo.body && <p className="text-[11px] text-[#334B68] whitespace-pre-wrap mt-1">{mo.body}</p>}
          </div>
          {mo.myVotes.map((v) => {
            const lot = ballot.lots.find((l) => l.lotId === v.lotId);
            const canVoteNow = open && mo.status === 'open';
            return (
              <div key={v.lotId} className="flex flex-wrap items-center gap-1.5">
                {ballot.lots.length > 1 && <span className="text-[11px] font-bold text-[#334B68] mr-1">Lot {lot?.lotNumber}</span>}
                {canVoteNow ? (
                  CHOICES.map(([choice, label, on]) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={v.choice === choice}
                      disabled={busy !== null}
                      onClick={() => void vote(mo.id, v.lotId, choice)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border disabled:opacity-50 ${v.choice === choice ? on : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                    >
                      {label}
                    </button>
                  ))
                ) : (
                  <span className="text-[11px] text-[#71849A]">Your vote: {v.choice ?? 'none'}</span>
                )}
              </div>
            );
          })}
          {mo.result && <p className="text-[11px] font-bold text-[#102747]">Result: {mo.status}</p>}
        </div>
      ))}
    </div>
  );
};

// ---- committee approvals --------------------------------------------------------------------------------------------------------

const ApprovalsTab: React.FC = () => {
  const [items, setItems] = useState<ApprovalRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    fetchMyPendingApprovals()
      .then((a) => active && setItems(a))
      .catch((e) => active && setError(apiErrorMessage(e, 'Your approvals could not be loaded.')));
    return () => {
      active = false;
    };
  }, [tick]);

  const decide = async (a: ApprovalRequest, decision: 'approve' | 'reject') => {
    setBusy(a.id);
    setActionError(null);
    setNotice(null);
    try {
      await decideApproval(a.id, decision, comments[a.id]?.trim() || undefined);
      setNotice(`${a.title}: ${decision === 'approve' ? 'approved' : 'rejected'}.`);
      setTick((n) => n + 1);
    } catch (err) {
      setActionError(unkeyedWriteError(err, 'The decision could not be recorded.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={card + ' space-y-4'}>
      <div className="border-b border-[#F0F5FA] pb-2">
        <h2 className="text-sm font-black text-[#102747]">Awaiting your decision</h2>
        <p className="text-[11px] text-[#71849A]">Requests routed to you as a committee member. The API checks your committee seat and approval limit for each one.</p>
      </div>
      <Notice text={notice} />
      <Alert text={actionError} />
      <Alert text={error} />
      {!items && !error && <Loading />}
      {items && items.length === 0 && <p className="text-xs text-[#334B68]">Nothing is waiting for your decision.</p>}
      {items?.map((a) => (
        <div key={a.id} className="p-4 bg-[#F8FAFC] rounded-xl border border-[#E5EEF5] space-y-3 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-sm text-[#102747]">{a.title}</h3>
              <span className="text-slate-400 text-[11px]">
                {a.subjectType.replace(/_/g, ' ')} · requested {dateTimeText(a.createdAt)}
                {a.expiresAt ? ` · expires ${dateTimeText(a.expiresAt)}` : ''}
              </span>
            </div>
            <strong className="font-mono font-black text-base text-slate-900">
              <MoneyText cents={a.amount.amountCents} currency={a.amount.currency} />
            </strong>
          </div>
          <div>
            <label htmlFor={`ap-${a.id}`} className={labelCls}>
              Comment (optional)
            </label>
            <input id={`ap-${a.id}`} maxLength={2000} className={input} value={comments[a.id] ?? ''} onChange={(e) => setComments((c) => ({ ...c, [a.id]: e.target.value }))} />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy !== null} onClick={() => void decide(a, 'reject')} className={small + ' text-rose-600 border-rose-200'}>
              Reject
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void decide(a, 'approve')} className={primary}>
              Approve
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
