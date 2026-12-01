import React, { useState } from 'react';
import { Sparkles, CheckCircle2, AlertTriangle, FileText, Check } from 'lucide-react';

export const InvoiceExtractionReview: React.FC = () => {
  const [supplier, setSupplier] = useState('KONE Elevators Pty Ltd');
  const [abn, setAbn] = useState('96 000 645 494');
  const [invoiceNo, setInvoiceNo] = useState('INV-88412');
  const [scheme, setScheme] = useState('SP-52891 Pacific Heights');
  const [glCode, setGlCode] = useState('6410 · Lift Maintenance (Admin Fund)');
  const [netAmount, setNetAmount] = useState('3500.00');
  const [gstAmount, setGstAmount] = useState('350.00');
  const [totalAmount, setTotalAmount] = useState('3850.00');
  const [accepted, setAccepted] = useState(false);

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[11px] font-bold mb-1">
            <Sparkles className="w-3.5 h-3.5" /> AI Extraction · SCR-303
          </div>
          <h1 className="text-xl font-extrabold text-[#102747]">Invoice Extraction Review</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Verify OCR &amp; AI-extracted supplier invoice fields against the source PDF before AP coding.
          </p>
        </div>

        <button
          onClick={() => setAccepted(true)}
          className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs cursor-pointer self-start sm:self-auto"
        >
          <Check className="w-4 h-4" />
          {accepted ? 'Accepted & Queued for Approval ✓' : 'Accept & Submit to AP'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Highlighted PDF Mock */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#00B5A4]" />
              <span className="text-xs font-extrabold text-[#102747]">KONE_TaxInvoice_88412.pdf</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">Page 1 of 1</span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-5 text-xs font-mono">
            <div className="flex justify-between items-start">
              <div className="p-2 rounded border-2 border-emerald-400 bg-emerald-50/70">
                <div className="font-bold text-[#102747]">KONE Elevators Pty Ltd</div>
                <div className="text-[11px] text-slate-600">ABN: 96 000 645 494</div>
              </div>
              <div className="text-right p-2 rounded border-2 border-emerald-400 bg-emerald-50/70">
                <div className="font-bold text-[#102747]">TAX INVOICE</div>
                <div className="text-[11px]">No: INV-88412</div>
                <div className="text-[11px]">Date: 24/11/2026</div>
              </div>
            </div>

            <div className="p-2.5 rounded border border-slate-200 bg-white">
              <div className="text-[10px] text-slate-400">BILL TO</div>
              <div className="font-bold text-[#102747]">The Owners — Strata Plan 52891</div>
              <div className="text-[11px] text-slate-600">142 Ocean Parade, Manly NSW 2095</div>
            </div>

            <div className="border-t border-b border-slate-200 py-3 space-y-1.5">
              <div className="flex justify-between">
                <span>Quarterly Lift A Statutory Service &amp; Safety Test</span>
                <span>$3,500.00</span>
              </div>
            </div>

            <div className="flex justify-end">
              <div className="w-56 space-y-1 p-2.5 rounded border-2 border-amber-400 bg-amber-50/70">
                <div className="flex justify-between text-[11px]">
                  <span>Subtotal (Ex GST)</span>
                  <span>$3,500.00</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>GST (10%)</span>
                  <span>$350.00</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-[#102747] pt-1 border-t border-amber-300">
                  <span>TOTAL AUD</span>
                  <span>$3,850.00</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Extracted Fields Form with Confidence Badges */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-[#102747]">Extracted Coding Fields</h3>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold border border-amber-200">
              <AlertTriangle className="w-3 h-3" /> 1 Low-Confidence Field
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#102747]">Supplier Name</label>
                <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3" /> 99%
                </span>
              </div>
              <input
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#102747]">ABN</label>
                <span className="text-[10px] font-bold text-emerald-700">98%</span>
              </div>
              <input
                value={abn}
                onChange={(e) => setAbn(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-[#102747]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#102747]">Invoice Number</label>
                <span className="text-[10px] font-bold text-emerald-700">97%</span>
              </div>
              <input
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-[#102747]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#102747]">Target Scheme</label>
                <span className="text-[10px] font-bold text-emerald-700">95%</span>
              </div>
              <input
                value={scheme}
                onChange={(e) => setScheme(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-[#102747]">Suggested GL Account Code</label>
              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                72% · Review Suggested
              </span>
            </div>
            <select
              value={glCode}
              onChange={(e) => setGlCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border-2 border-amber-300 bg-amber-50/30 text-[#102747] font-medium"
            >
              <option>6410 · Lift Maintenance (Admin Fund)</option>
              <option>7210 · Lift Capital Upgrade (Capital Works Fund)</option>
              <option>6200 · Statutory Fire &amp; Safety</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <div>
              <label className="block font-bold text-[#102747] mb-1">Net (AUD)</label>
              <input
                value={netAmount}
                onChange={(e) => setNetAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-[#102747]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#102747] mb-1">GST (10%)</label>
              <input
                value={gstAmount}
                onChange={(e) => setGstAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-[#102747]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#102747] mb-1">Total (AUD)</label>
              <input
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono font-bold text-[#102747]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InvoiceExtractionReview;
