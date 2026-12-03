import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Info, RefreshCw, Send, XCircle } from 'lucide-react';
import { MoneyText } from '../../components/common/MoneyText';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';
import { INVOICE_STATUS_TEXT, fetchInvoices, submitInvoice, type SupplierInvoice } from '../../services/api/strataFinanceMore';
import { approvalFor, decideApproval, fetchMyApprovals, invoiceNextStep, invoicesToDo, type Approval } from '../../services/api/myWorkApi';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50 inline-flex items-center gap-1';
const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2 px-2 text-xs text-[#334B68] whitespace-nowrap';
const link = 'text-[11px] font-bold text-[#00B5A4] hover:underline';

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

/**
 * Invoice review queue. There is no extraction API, so this lists the scheme's supplier invoices that still need a
 * person (GET /strata/schemes/{id}/invoices; strata.invoice.code): code them on the Invoices screen, submit coded ones
 * (POST /strata/invoices/{id}/submit), and approve or reject those awaiting this user's approval
 * (POST /approvals/{id}/decision; strata.invoice.approve).
 */
export const InvoiceExtractionReview: React.FC = () => {
  const { can, loaded } = useCan();
  const canCode = can('strata.invoice.code');
  const canApprove = can('strata.invoice.approve');
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [schemeId, setSchemeId] = useState('');
  const [rows, setRows] = useState<SupplierInvoice[] | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!canCode) return;
    fetchSchemes()
      .then((s) => {
        setSchemes(s);
        setSchemeId((cur) => cur || s[0]?.id || '');
        if (!s.length) setRows([]);
      })
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, [canCode]);

  useEffect(() => {
    if (!schemeId || !canCode) return;
    let active = true;
    setRows(null);
    setError(null);
    Promise.all([fetchInvoices(schemeId), canApprove ? fetchMyApprovals() : Promise.resolve([] as Approval[])])
      .then(([inv, appr]) => {
        if (!active) return;
        setRows(invoicesToDo(inv));
        setApprovals(appr);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'The invoices could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, canCode, canApprove, tick]);

  const run = async (key: string, action: () => Promise<string>, fallback: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      setNotice(await action());
      setTick((t) => t + 1);
    } catch (e) {
      setError(unkeyedWriteError(e, fallback));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <div>
      <h1 className="text-xl font-extrabold text-[#102747]">Invoice Review Queue</h1>
      <p className="text-xs text-slate-500 mt-0.5">Supplier invoices that still need coding, submitting or an approval decision.</p>
    </div>
  );
  const extractionNote = (
    <p role="note" className="flex items-start gap-2 p-2.5 rounded-lg border border-sky-200 bg-sky-50 text-xs text-sky-800">
      <Info className="w-4 h-4 shrink-0 mt-px" />
      Automatic invoice extraction (reading fields from the supplier&apos;s PDF) is not available yet. Invoices are entered and coded by hand on the Invoices screen.
    </p>
  );

  if (loaded && !canCode) {
    return (
      <div className={card + ' space-y-3'}>
        {header}
        {extractionNote}
        <p role="note" className="text-xs text-[#71849A]">
          Your role does not work on supplier invoices.
        </p>
      </div>
    );
  }

  return (
    <div className={card + ' space-y-3 font-sans'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {header}
        <Link to="/app/finance/invoices" className={link}>
          Go to Invoices
        </Link>
      </div>
      {extractionNote}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label htmlFor="ir-scheme" className="font-bold text-[#334B68]">
          Scheme
        </label>
        <select id="ir-scheme" className={input + ' w-72'} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
          {schemes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.registrationNo})
            </option>
          ))}
        </select>
        <button type="button" className={small} onClick={() => setTick((t) => t + 1)} disabled={!schemeId}>
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>
      <Alert text={error} />
      {notice && (
        <p role="status" className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
          {notice}
        </p>
      )}
      {!rows && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
      {rows?.length === 0 && <p className="py-8 text-center text-xs text-[#71849A]">No invoices in this scheme need review.</p>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-[#E5EEF5]">
              <tr>
                <th className={th}>Invoice</th>
                <th className={th}>Invoice date</th>
                <th className={th}>Due</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th}>Status</th>
                <th className={th}>Next step</th>
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {rows.map((i) => {
                const approval = i.status === 'pending_approval' && canApprove ? approvalFor(i.id, approvals) : undefined;
                return (
                  <tr key={i.id}>
                    <td className={`${td} font-bold font-mono text-[#102747]`}>{i.invoiceNo}</td>
                    <td className={td}>{i.invoiceDate}</td>
                    <td className={td}>{i.dueDate ?? ''}</td>
                    <td className={`${td} text-right`}>
                      <MoneyText cents={i.amountCents} />
                    </td>
                    <td className={td}>{INVOICE_STATUS_TEXT[i.status] ?? i.status}</td>
                    <td className={td}>{invoiceNextStep(i.status)}</td>
                    <td className={`${td} text-right space-x-1.5`}>
                      {i.status === 'received' && (
                        <Link to="/app/finance/invoices" className={link}>
                          Code on Invoices
                        </Link>
                      )}
                      {i.status === 'coded' && (
                        <button
                          type="button"
                          className={small}
                          disabled={busy !== null}
                          onClick={() => {
                            if (!window.confirm(`Submit invoice ${i.invoiceNo} for approval? If it falls within the auto-approval limit it is approved and posted to the ledger straight away.`)) return;
                            void run(
                              i.id,
                              async () => {
                                const r = await submitInvoice(i.id);
                                return r.route === 'auto' ? `Invoice ${i.invoiceNo} auto-approved and posted.` : `Invoice ${i.invoiceNo} sent for approval (${r.route}).`;
                              },
                              'The invoice could not be submitted.',
                            );
                          }}
                        >
                          <Send className="w-3 h-3" /> Submit
                        </button>
                      )}
                      {approval && (
                        <>
                          <button
                            type="button"
                            className={small}
                            disabled={busy !== null}
                            onClick={() => {
                              if (!window.confirm(`Approve invoice ${i.invoiceNo}? It is posted to the ledger.`)) return;
                              void run(approval.id, async () => (await decideApproval(approval.id, 'approve'), `Invoice ${i.invoiceNo} approved.`), 'The approval could not be recorded.');
                            }}
                          >
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </button>
                          <button
                            type="button"
                            className={small}
                            disabled={busy !== null}
                            onClick={() => {
                              if (!window.confirm(`Reject invoice ${i.invoiceNo}?`)) return;
                              void run(approval.id, async () => (await decideApproval(approval.id, 'reject'), `Invoice ${i.invoiceNo} rejected.`), 'The rejection could not be recorded.');
                            }}
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default InvoiceExtractionReview;
