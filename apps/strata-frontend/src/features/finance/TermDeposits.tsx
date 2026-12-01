import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from './StrataFinanceActions';
import { useCan } from '../../services/api/myPermissions';
import { answerLost, apiErrorMessage, apiWriteErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import { centsFromText, newIdempotencyKey } from '../../services/api/strataFinanceWrites';
import { bpsFromPercentText, fetchTermDeposits, matureTermDeposit, percentText, placeTermDeposit, type TermDeposit, type TermDepositList } from '../../services/api/termDepositsApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const labelCls = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';
const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2 px-2 text-xs text-[#334B68] whitespace-nowrap';
const today = () => new Date().toISOString().slice(0, 10);
const fundText = (f: string) => (f === 'capital_works' ? 'Capital works' : 'Admin');

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

/**
 * Term deposits of a scheme (TD-01, FE-08): GET /strata/schemes/{id}/term-deposits. Placing and maturing a deposit
 * post to the trust ledger (strata.journal.post; hidden for other roles) with an Idempotency-Key per attempt.
 */
export const TermDeposits: React.FC = () => {
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [schemeId, setSchemeId] = useState('');
  const [list, setList] = useState<TermDepositList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [maturing, setMaturing] = useState<TermDeposit | null>(null);
  const [tick, setTick] = useState(0);
  const { can, loaded } = useCan();
  const canPost = can('strata.journal.post');

  useEffect(() => {
    fetchSchemes()
      .then((s) => {
        setSchemes(s);
        setSchemeId((cur) => cur || s[0]?.id || '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, []);

  useEffect(() => {
    if (!schemeId) return;
    let active = true;
    setList(null);
    setError(null);
    fetchTermDeposits(schemeId)
      .then((l) => active && setList(l))
      .catch((e) => active && setError(apiErrorMessage(e, 'The term deposits could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, tick]);

  const currency = list?.totals.activePrincipal.currency;
  const active = list?.data.filter((d) => d.status === 'active') ?? [];
  const nextMaturity = active.length ? active.reduce((a, b) => (a.maturesOn <= b.maturesOn ? a : b)) : null;

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102747]">Term Deposits</h2>
            <p className="text-xs text-[#71849A] mt-0.5">Scheme funds invested at a bank. Placing a deposit moves trust cash to investments; maturing it brings the money and interest back.</p>
          </div>
          {canPost ? (
            <button type="button" className={primary} disabled={!schemeId} onClick={() => setPlacing(true)}>
              <Plus className="w-4 h-4" /> Place Deposit
            </button>
          ) : (
            loaded && <p role="note" className="text-[11px] text-[#71849A]">View only: your role cannot place or mature deposits.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 text-xs">
          <label htmlFor="td-scheme" className="font-bold text-[#334B68]">
            Scheme
          </label>
          <select id="td-scheme" className={input + ' w-72'} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.registrationNo})
              </option>
            ))}
          </select>
        </div>

        <div className="pt-3 space-y-3">
          <Alert text={error} />
          {!list && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
          {list && (
            <>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[#E5EEF5] p-3">
                  <dt className="text-[11px] font-semibold text-[#71849A]">Active deposits</dt>
                  <dd className="text-xl font-black text-[#102747] font-mono">{active.length}</dd>
                </div>
                <div className="rounded-xl border border-[#E5EEF5] p-3">
                  <dt className="text-[11px] font-semibold text-[#71849A]">Invested</dt>
                  <dd className="text-xl font-black text-[#102747]">
                    <MoneyText cents={list.totals.activePrincipal.amountCents} currency={currency} />
                  </dd>
                </div>
                <div className="rounded-xl border border-[#E5EEF5] p-3">
                  <dt className="text-[11px] font-semibold text-[#71849A]">Expected interest</dt>
                  <dd className="text-xl font-black text-[#102747]">
                    <MoneyText cents={list.totals.expectedInterest.amountCents} currency={currency} />
                  </dd>
                </div>
                <div className="rounded-xl border border-[#E5EEF5] p-3">
                  <dt className="text-[11px] font-semibold text-[#71849A]">Next maturity</dt>
                  <dd className="text-sm font-black text-[#102747]">{nextMaturity ? `${nextMaturity.maturesOn} (${nextMaturity.daysToMaturity} days)` : '—'}</dd>
                </div>
              </dl>
              {list.data.length === 0 ? (
                <p className="text-xs text-[#334B68]">No term deposits for this scheme.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                        {['Bank', 'Account', 'Fund', 'Principal', 'Rate', 'Placed', 'Matures', 'Expected interest', 'Status', 'Interest received', ''].map((h) => (
                          <th key={h} className={th}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F5FA]">
                      {list.data.map((d) => (
                        <tr key={d.id}>
                          <td className={td + ' font-bold text-[#102747]'}>{d.bank}</td>
                          <td className={td + ' font-mono'}>{d.accountRef}</td>
                          <td className={td}>{fundText(d.fund)}</td>
                          <td className={td}>
                            <MoneyText cents={d.principal.amountCents} currency={d.principal.currency} />
                          </td>
                          <td className={td}>{percentText(d.rateBps)}</td>
                          <td className={td}>{d.placedOn}</td>
                          <td className={td}>
                            {d.maturesOn}
                            {d.status === 'active' && <div className={`text-[10px] ${d.daysToMaturity <= 0 ? 'text-amber-700 font-bold' : 'text-[#71849A]'}`}>{d.daysToMaturity <= 0 ? 'due now' : `in ${d.daysToMaturity} days`}</div>}
                          </td>
                          <td className={td}>
                            <MoneyText cents={d.expectedInterest.amountCents} currency={d.expectedInterest.currency} />
                          </td>
                          <td className={td}>
                            <StatusBadge status={d.status === 'active' ? 'Active' : 'Matured'} family={d.status === 'active' ? 'active' : 'done'} />
                          </td>
                          <td className={td}>{d.interest ? <MoneyText cents={d.interest.amountCents} currency={d.interest.currency} /> : '—'}</td>
                          <td className={td}>
                            {canPost && d.status === 'active' && (
                              <button type="button" className={small} onClick={() => setMaturing(d)}>
                                Mature
                              </button>
                            )}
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
      </div>
      {placing && schemeId && <PlaceModal schemeId={schemeId} onClose={() => setPlacing(false)} onDone={() => { setPlacing(false); setTick((n) => n + 1); }} />}
      {maturing && <MatureModal deposit={maturing} onClose={() => setMaturing(null)} onDone={() => { setMaturing(null); setTick((n) => n + 1); }} />}
    </div>
  );
};

const PlaceModal: React.FC<{ schemeId: string; onClose: () => void; onDone: () => void }> = ({ schemeId, onClose, onDone }) => {
  const [f, setF] = useState({ fund: 'admin' as 'admin' | 'capital_works', bank: '', accountRef: '', principal: '', rate: '', placedOn: today(), maturesOn: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    keyRef.current = null; // a changed form is a new attempt
    setF((x) => ({ ...x, [k]: e.target.value }));
  };
  const principalCents = centsFromText(f.principal);
  const rateBps = bpsFromPercentText(f.rate);
  const valid = f.bank.trim() && f.accountRef.trim() && principalCents !== null && principalCents > 0 && rateBps !== null && f.maturesOn > f.placedOn;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    keyRef.current ??= newIdempotencyKey();
    try {
      await placeTermDeposit(schemeId, { fund: f.fund, bank: f.bank.trim(), accountRef: f.accountRef.trim(), principalCents: principalCents!, rateBps: rateBps!, placedOn: f.placedOn, maturesOn: f.maturesOn, notes: f.notes.trim() || undefined }, keyRef.current);
      onDone();
    } catch (err) {
      if (!answerLost(err)) keyRef.current = null;
      setError(apiWriteErrorMessage(err, 'The deposit could not be placed.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="Place a term deposit" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pd-fund" className={labelCls}>
              Fund
            </label>
            <select id="pd-fund" className={input} value={f.fund} onChange={set('fund')}>
              <option value="admin">Admin</option>
              <option value="capital_works">Capital works</option>
            </select>
          </div>
          <div>
            <label htmlFor="pd-bank" className={labelCls}>
              Bank
            </label>
            <input id="pd-bank" required maxLength={100} className={input} value={f.bank} onChange={set('bank')} />
          </div>
          <div>
            <label htmlFor="pd-acct" className={labelCls}>
              Deposit account / reference
            </label>
            <input id="pd-acct" required maxLength={60} className={input} value={f.accountRef} onChange={set('accountRef')} />
          </div>
          <div>
            <label htmlFor="pd-principal" className={labelCls}>
              Principal ($)
            </label>
            <input id="pd-principal" required inputMode="decimal" className={input} value={f.principal} onChange={set('principal')} />
          </div>
          <div>
            <label htmlFor="pd-rate" className={labelCls}>
              Interest rate (% a year)
            </label>
            <input id="pd-rate" required inputMode="decimal" placeholder="4.85" className={input} value={f.rate} onChange={set('rate')} />
          </div>
          <div />
          <div>
            <label htmlFor="pd-placed" className={labelCls}>
              Placed on
            </label>
            <input id="pd-placed" type="date" required className={input} value={f.placedOn} onChange={set('placedOn')} />
          </div>
          <div>
            <label htmlFor="pd-matures" className={labelCls}>
              Matures on
            </label>
            <input id="pd-matures" type="date" required className={input} value={f.maturesOn} onChange={set('maturesOn')} />
          </div>
        </div>
        <div>
          <label htmlFor="pd-notes" className={labelCls}>
            Notes (optional)
          </label>
          <input id="pd-notes" maxLength={1000} className={input} value={f.notes} onChange={set('notes')} />
        </div>
        <p className="text-[11px] text-[#71849A]">Posts to the trust ledger: debit 1010 Investments, credit 1000 Trust bank, on the chosen fund. Refused if the scheme&apos;s trust cash is less than the principal.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !valid}>
            {busy ? 'Placing…' : 'Place deposit'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const MatureModal: React.FC<{ deposit: TermDeposit; onClose: () => void; onDone: () => void }> = ({ deposit, onClose, onDone }) => {
  const [maturedOn, setMaturedOn] = useState(deposit.maturesOn <= today() ? deposit.maturesOn : today());
  const [interest, setInterest] = useState((deposit.expectedInterest.amountCents / 100).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);
  const interestCents = centsFromText(interest);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (interestCents === null) return;
    setBusy(true);
    setError(null);
    keyRef.current ??= newIdempotencyKey();
    try {
      await matureTermDeposit(deposit.id, { maturedOn, interestCents }, keyRef.current);
      onDone();
    } catch (err) {
      if (!answerLost(err)) keyRef.current = null;
      setError(apiWriteErrorMessage(err, 'The deposit could not be matured.'));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Mature ${deposit.bank} ${deposit.accountRef}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <p className="text-xs text-[#334B68]">
          Principal <MoneyText cents={deposit.principal.amountCents} currency={deposit.principal.currency} /> at {percentText(deposit.rateBps)}, placed {deposit.placedOn}. Expected interest{' '}
          <MoneyText cents={deposit.expectedInterest.amountCents} currency={deposit.expectedInterest.currency} />; enter what the bank actually paid.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="md-date" className={labelCls}>
              Matured on
            </label>
            <input id="md-date" type="date" required className={input} value={maturedOn} onChange={(e) => { keyRef.current = null; setMaturedOn(e.target.value); }} />
          </div>
          <div>
            <label htmlFor="md-interest" className={labelCls}>
              Interest received ($)
            </label>
            <input id="md-interest" required inputMode="decimal" className={input} value={interest} onChange={(e) => { keyRef.current = null; setInterest(e.target.value); }} />
          </div>
        </div>
        <p className="text-[11px] text-[#71849A]">Posts: debit 1000 Trust bank (principal + interest), credit 1010 Investments (principal), credit 4100 Interest income (interest).</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || interestCents === null || maturedOn < deposit.placedOn}>
            {busy ? 'Posting…' : 'Mature deposit'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
