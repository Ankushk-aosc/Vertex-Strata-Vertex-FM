import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download, Receipt } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage } from '../../services/api/vertexApi';
import {
  downloadOwnerStatement,
  fetchAllSchemes,
  fetchLot,
  fetchLotLedger,
  fetchLots,
  fetchScheme,
  lotLabel,
  type Lot,
  type LotLedger,
  type Scheme,
} from '../../services/api/strataPropertyApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const secondary = 'px-3 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs flex items-center gap-1.5 disabled:opacity-50';
const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2 px-2 text-xs text-[#334B68]';
const TYPE_TEXT: Record<string, string> = { levy: 'Levy', sundry: 'Sundry', penalty: 'Interest', fee: 'Fee', discount: 'Discount', receipt: 'Receipt', reversal: 'Reversal' };

/** /app/property/lot-ledger with no lot: pick a scheme and lot, then open its ledger. */
const LotPicker: React.FC = () => {
  const navigate = useNavigate();
  const [schemes, setSchemes] = useState<Scheme[] | null>(null);
  const [schemeId, setSchemeId] = useState('');
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchAllSchemes()
      .then((s) => {
        const sorted = s.sort((a, b) => a.name.localeCompare(b.name));
        setSchemes(sorted);
        setSchemeId(sorted[0]?.id ?? '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, []);
  useEffect(() => {
    if (!schemeId) return;
    setLots(null);
    fetchLots(schemeId)
      .then((l) => setLots(l.sort((a, b) => a.lotNumber.localeCompare(b.lotNumber, 'en', { numeric: true }))))
      .catch((e) => setError(apiErrorMessage(e, 'The lots could not be loaded.')));
  }, [schemeId]);
  return (
    <div className={card + ' space-y-3'}>
      <div>
        <h2 className="text-base sm:text-lg font-bold text-[#102747]">Lot Detail & Ledger</h2>
        <p className="text-xs text-[#71849A] mt-0.5">Choose a scheme and a lot to see its levy ledger and owner statement.</p>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      {!schemes && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
      {schemes && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-72">
            <label htmlFor="lp-scheme" className="block text-[11px] font-bold text-[#334B68] mb-1">
              Scheme
            </label>
            <select id="lp-scheme" className={input} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
              {schemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.registrationNo})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {lots && lots.length === 0 && <p className="text-xs text-[#334B68]">This scheme has no lots yet.</p>}
      {lots && lots.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {lots.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => navigate(`/app/property/lots/${l.id}/ledger`)} className="w-full text-left rounded-lg border border-[#E5EEF5] px-3 py-2 hover:border-[#00B5A4]/50">
                <span className="block text-xs font-bold text-[#102747]">{lotLabel(l)}</span>
                <span className="block text-[10px] text-[#71849A] truncate">{l.owners.map((o) => o.name).join(', ') || 'No owner recorded'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Lot detail and levy ledger (FE-07): GET /strata/lots/{id}, its scheme and GET /strata/lots/{id}/ledger. */
export const LotLedgerLive: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useCan();
  const [lot, setLot] = useState<Lot | null>(null);
  const [scheme, setScheme] = useState<Scheme | null>(null);
  const [ledger, setLedger] = useState<LotLedger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setError(null);
    (async () => {
      try {
        const l = await fetchLot(id);
        const [s, g] = await Promise.all([fetchScheme(l.schemeId), fetchLotLedger(id)]);
        if (!active) return;
        setLot(l);
        setScheme(s);
        setLedger(g);
      } catch (e) {
        if (active) setError(apiErrorMessage(e, 'The lot could not be loaded.'));
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  if (!id) return <LotPicker />;
  if (error) return <p role="alert" className={card + ' text-xs text-red-700'}>{error}</p>;
  if (!lot || !ledger || !scheme) return <p role="status" className={card + ' text-xs text-[#334B68]'}>Loading…</p>;

  const currency = ledger.closingBalance.currency;
  const balance = ledger.closingBalance.amountCents;
  const statement = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadOwnerStatement(lot.id, `owner-statement-${scheme.registrationNo.replace(/\s+/g, '')}-lot-${lot.lotNumber}.pdf`);
    } catch (e) {
      setDownloadError(apiErrorMessage(e, 'The statement could not be produced.'));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-[11px] text-[#71849A]">
              <Link to={`/app/property/roll?scheme=${scheme.id}`} className="hover:underline">
                {scheme.name} ({scheme.registrationNo})
              </Link>
            </p>
            <h2 className="text-lg font-bold text-[#102747]">{lotLabel(lot)}</h2>
            <p className="text-xs text-[#334B68] mt-0.5">
              Owner{lot.owners.length === 1 ? '' : 's'}: {lot.owners.map((o) => `${o.name}${o.sharePct < 100 ? ` (${o.sharePct}%)` : ''}`).join(', ') || 'none recorded'}
            </p>
            <p className="text-[11px] text-[#71849A] mt-0.5">
              Entitlement {lot.entitlement}
              {scheme.totalEntitlement ? ` of ${scheme.totalEntitlement}` : ''} · CRN <span className="font-mono">{lot.crn}</span> · {lot.lotType}
              {lot.floorLabel ? ` · floor ${lot.floorLabel}` : ''}
            </p>
          </div>
          <div className="flex flex-col items-start sm:items-end gap-2">
            <div className="text-right">
              <div className="text-[11px] text-[#71849A]">{balance > 0 ? 'Owing' : balance < 0 ? 'In credit' : 'Balance'}</div>
              <div className={`text-2xl font-black ${balance > 0 ? 'text-rose-700' : 'text-[#102747]'}`}>
                <MoneyText cents={Math.abs(balance)} currency={currency} />
              </div>
            </div>
            <div className="flex gap-2">
              {can('strata.report.run') && (
                <button type="button" className={secondary} disabled={downloading} onClick={() => void statement()}>
                  <Download className="w-3.5 h-3.5" /> {downloading ? 'Preparing…' : 'Owner statement (PDF)'}
                </button>
              )}
              {can('strata.payment.create') && (
                <button type="button" className={secondary} onClick={() => navigate(`/app/finance/receipts?scheme=${scheme.id}`)}>
                  <Receipt className="w-3.5 h-3.5" /> Record receipt
                </button>
              )}
            </div>
            {downloadError && <p role="alert" className="text-[11px] text-red-700">{downloadError}</p>}
          </div>
        </div>
      </div>

      <div className={card}>
        <h3 className="text-sm font-bold text-[#102747] pb-2">Levy ledger</h3>
        {ledger.lines.length === 0 ? (
          <p className="text-xs text-[#334B68]">No levies, charges or receipts have been recorded for this lot yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  {['Date', 'Type', 'Description', 'Fund', 'Debit', 'Credit', 'Balance'].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {ledger.lines.map((l, i) => (
                  <tr key={i}>
                    <td className={td + ' whitespace-nowrap'}>{l.date.slice(0, 10)}</td>
                    <td className={td}>{TYPE_TEXT[l.type] ?? l.type}</td>
                    <td className={td}>{l.description}</td>
                    <td className={td}>{l.fund === 'capital_works' ? 'Capital works' : l.fund === 'admin' ? 'Admin' : '—'}</td>
                    <td className={td + ' text-right'}>{l.debit.amountCents ? <MoneyText cents={l.debit.amountCents} currency={currency} /> : ''}</td>
                    <td className={td + ' text-right'}>{l.credit.amountCents ? <MoneyText cents={l.credit.amountCents} currency={currency} /> : ''}</td>
                    <td className={td + ' text-right'}>
                      <MoneyText cents={l.runningBalance.amountCents} currency={currency} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
