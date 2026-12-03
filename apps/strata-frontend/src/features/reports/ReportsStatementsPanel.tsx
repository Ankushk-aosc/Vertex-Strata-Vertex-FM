import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Play } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import { fetchLotOptions, lotText, type LotOption } from '../../services/api/strataFinanceWrites';
import { downloadReport, fetchBankAccounts, missingInput, REPORTS, runReport, type BankAccount, type Cell, type ColumnKind, type ReportInput, type StrataReport } from '../../services/api/strataReportsApi';
import { Alert, NoAccess, adminCls } from './adminUi';

const { input, labelCls, primary, secondary, th, td } = adminCls;

const CellText: React.FC<{ v: Cell; kind: ColumnKind; currency: string }> = ({ v, kind, currency }) => {
  if (v === null || v === '') return <span className="text-slate-300">-</span>;
  if (kind === 'money' && typeof v === 'number') return <MoneyText cents={v} currency={currency} />;
  return <>{String(v)}</>;
};

/** The report on screen: sections, their totals and the grand total, then the API's notes. */
const ReportView: React.FC<{ report: StrataReport }> = ({ report }) => {
  const right = (k: ColumnKind) => (k === 'money' || k === 'number' ? 'text-right' : '');
  const rows = report.sections.reduce((n, s) => n + s.rows.length, 0);
  return (
    <div className="space-y-3">
      <div className="text-xs text-[#334B68]">
        <div className="font-bold text-[#102747] text-sm">{report.title}</div>
        <div>
          {report.schemeName} · {report.registrationNo} · printed {report.printedAt}
        </div>
      </div>
      {rows === 0 ? (
        <p className="p-4 text-center text-xs text-[#71849A] border border-dashed border-[#D5E5F2] rounded-xl">This report has no rows for the chosen parameters.</p>
      ) : (
        <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
                {report.columns.map((c) => (
                  <th key={c.key} className={`${th} ${right(c.kind)}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            {report.sections.map((s, i) => (
              <tbody key={i} className="divide-y divide-[#F0F5FA]">
                {s.title ? (
                  <tr className="bg-[#F4F8FC]">
                    <td colSpan={report.columns.length} className={`${td} font-bold text-[#102747]`}>
                      {s.title}
                    </td>
                  </tr>
                ) : null}
                {s.rows.map((r, j) => (
                  <tr key={j}>
                    {report.columns.map((c) => (
                      <td key={c.key} className={`${td} ${right(c.kind)}`}>
                        <CellText v={r[c.key] ?? null} kind={c.kind} currency={report.currency} />
                      </td>
                    ))}
                  </tr>
                ))}
                {s.total ? (
                  <tr className="font-bold">
                    {report.columns.map((c) => (
                      <td key={c.key} className={`${td} ${right(c.kind)} font-bold`}>
                        <CellText v={s.total![c.key] ?? null} kind={c.kind} currency={report.currency} />
                      </td>
                    ))}
                  </tr>
                ) : null}
              </tbody>
            ))}
            {report.total ? (
              <tfoot>
                <tr className="bg-[#F8FAFC] border-t-2 border-[#D5E5F2]">
                  {report.columns.map((c) => (
                    <td key={c.key} className={`${td} ${right(c.kind)} font-extrabold text-[#102747]`}>
                      <CellText v={report.total![c.key] ?? null} kind={c.kind} currency={report.currency} />
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
      {report.notes.length ? (
        <ul className="list-disc pl-5 text-[11px] text-[#71849A] space-y-0.5">
          {report.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

/**
 * Reports & Financial Statements: run any RPT-ST-02..10 report for a scheme on the real API (strata.report.run),
 * show it on screen, and download it as CSV or PDF. Aged debtors (RPT-ST-01) has its own page.
 */
export const ReportsStatementsPanel: React.FC = () => {
  const navigate = useNavigate();
  const { can, loaded } = useCan();
  const allowed = can('strata.report.run');
  const [schemes, setSchemes] = useState<ApiSchemeItem[] | null>(null);
  const [key, setKey] = useState(REPORTS[0].key);
  const def = REPORTS.find((r) => r.key === key) ?? REPORTS[0];
  const [form, setForm] = useState<ReportInput>({ schemeId: '' });
  const [lots, setLots] = useState<LotOption[] | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[] | null>(null);
  const [report, setReport] = useState<StrataReport | null>(null);
  const [busy, setBusy] = useState<'run' | 'csv' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) return;
    fetchSchemes()
      .then((s) => {
        setSchemes(s);
        setForm((f) => ({ ...f, schemeId: f.schemeId || s[0]?.id || '' }));
      })
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, [allowed]);

  // Lots for an owner statement, bank accounts for a reconciliation: only when that report is chosen.
  useEffect(() => {
    if (!form.schemeId) return;
    let active = true;
    if (def.params === 'statement') {
      setLots(null);
      fetchLotOptions(form.schemeId)
        .then((l) => active && setLots(l))
        .catch((e) => active && setError(apiErrorMessage(e, 'The lots could not be loaded.')));
    }
    if (def.params === 'reconciliation') {
      setAccounts(null);
      fetchBankAccounts(form.schemeId)
        .then((a) => active && setAccounts(a))
        .catch((e) => active && setError(apiErrorMessage(e, 'The bank accounts could not be loaded.')));
    }
    return () => {
      active = false;
    };
  }, [form.schemeId, def.params]);

  if (!loaded) return <p className="p-4 text-xs text-[#71849A]">Loading…</p>;
  if (!allowed) return <NoAccess />;

  const set = (patch: Partial<ReportInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setReport(null);
  };
  const missing = missingInput(def, form);

  const run = async () => {
    setBusy('run');
    setError(null);
    try {
      setReport(await runReport(def, form));
    } catch (e) {
      setReport(null);
      setError(apiErrorMessage(e, 'The report could not be run.'));
    } finally {
      setBusy(null);
    }
  };
  const download = async (format: 'csv' | 'pdf') => {
    setBusy(format);
    setError(null);
    try {
      await downloadReport(def, form, format);
    } catch (e) {
      setError(apiErrorMessage(e, 'The file could not be downloaded.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4 pt-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className={labelCls} htmlFor="rpt-report">
            Report
          </label>
          <select id="rpt-report" className={input} value={key} onChange={(e) => { setKey(e.target.value as typeof key); setReport(null); }}>
            {REPORTS.map((r) => (
              <option key={r.key} value={r.key}>
                {r.code} · {r.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="rpt-scheme">
            Scheme
          </label>
          <select id="rpt-scheme" className={input} value={form.schemeId} onChange={(e) => set({ schemeId: e.target.value, lotId: undefined, bankAccountId: undefined })} disabled={!schemes?.length}>
            {schemes === null ? <option value="">Loading…</option> : null}
            {schemes?.length === 0 ? <option value="">No schemes</option> : null}
            {schemes?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.registrationNo})
              </option>
            ))}
          </select>
        </div>
        {def.params === 'statement' ? (
          <div>
            <label className={labelCls} htmlFor="rpt-lot">
              Lot
            </label>
            <select id="rpt-lot" className={input} value={form.lotId ?? ''} onChange={(e) => set({ lotId: e.target.value || undefined })}>
              <option value="">{lots === null ? 'Loading…' : lots.length ? 'Choose a lot' : 'No lots in this scheme'}</option>
              {lots?.map((l) => (
                <option key={l.id} value={l.id}>
                  {lotText(l)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {def.params === 'reconciliation' ? (
          <>
            <div>
              <label className={labelCls} htmlFor="rpt-account">
                Bank account
              </label>
              <select id="rpt-account" className={input} value={form.bankAccountId ?? ''} onChange={(e) => set({ bankAccountId: e.target.value || undefined })}>
                <option value="">{accounts === null ? 'Loading…' : accounts.length ? 'Choose an account' : 'No bank accounts'}</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.bank} {a.bsb ?? ''} ···{a.accountLast4 ?? ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="rpt-period">
                Month
              </label>
              <input id="rpt-period" type="month" className={input} value={form.period ?? ''} onChange={(e) => set({ period: e.target.value })} />
            </div>
          </>
        ) : null}
        {def.params === 'period' || def.params === 'statement' ? (
          <>
            <div>
              <label className={labelCls} htmlFor="rpt-from">
                From (optional)
              </label>
              <input id="rpt-from" type="date" className={input} value={form.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
            </div>
            <div>
              <label className={labelCls} htmlFor="rpt-to">
                To (optional)
              </label>
              <input id="rpt-to" type="date" className={input} value={form.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
            </div>
          </>
        ) : null}
        {def.params === 'asAt' ? (
          <div>
            <label className={labelCls} htmlFor="rpt-asat">
              As at (optional, default today)
            </label>
            <input id="rpt-asat" type="date" className={input} value={form.asAt ?? ''} onChange={(e) => set({ asAt: e.target.value })} />
          </div>
        ) : null}
        {def.params === 'fiscalYear' ? (
          <div>
            <label className={labelCls} htmlFor="rpt-fy">
              Fiscal year (optional, default current)
            </label>
            <input id="rpt-fy" type="number" min={2000} max={2100} className={input} value={form.fiscalYear ?? ''} onChange={(e) => set({ fiscalYear: e.target.value })} />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={primary} disabled={!!missing || busy !== null} onClick={run}>
          <Play className="w-4 h-4" /> {busy === 'run' ? 'Running…' : 'Run Report'}
        </button>
        <button type="button" className={secondary} disabled={!!missing || busy !== null} onClick={() => download('csv')}>
          <Download className="w-4 h-4 inline mr-1 text-[#00B5A4]" />
          {busy === 'csv' ? 'Downloading…' : 'CSV'}
        </button>
        <button type="button" className={secondary} disabled={!!missing || busy !== null} onClick={() => download('pdf')}>
          <Download className="w-4 h-4 inline mr-1 text-[#00B5A4]" />
          {busy === 'pdf' ? 'Downloading…' : 'PDF'}
        </button>
        <button type="button" className="text-xs font-bold text-[#008F87] hover:underline ml-auto" onClick={() => navigate('/app/reports/aged-debtors')}>
          RPT-ST-01 Aged Debtors →
        </button>
      </div>
      {missing && schemes?.length ? <p className="text-[11px] text-[#71849A]">{missing}</p> : null}
      {schemes?.length === 0 ? <p className="p-4 text-center text-xs text-[#71849A] border border-dashed border-[#D5E5F2] rounded-xl">There are no schemes in your reach yet, so there is nothing to report on.</p> : null}
      <Alert text={error} />
      {report ? <ReportView report={report} /> : null}
    </div>
  );
};
