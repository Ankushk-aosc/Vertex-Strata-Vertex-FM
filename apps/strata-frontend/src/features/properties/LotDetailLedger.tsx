import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Plus,
  DollarSign,
  Building2,
  User,
  FileText,
  X,
} from 'lucide-react';

interface LedgerRow {
  id: string;
  date: string;
  type: 'Levy' | 'Interest' | 'Sundry' | 'Receipt';
  reference: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

const MOCK_LEDGER: LedgerRow[] = [
  { id: 'L-01', date: '01 Jul 2026', type: 'Levy', reference: 'LEV-2026-Q3', description: 'Q3 Admin & Capital Works Levy', debit: 1850.0, credit: 0, balance: 1850.0 },
  { id: 'L-02', date: '14 Jul 2026', type: 'Receipt', reference: 'BPAY-99210', description: 'BPAY Payment Received — Thank You', debit: 0, credit: 1850.0, balance: 0.0 },
  { id: 'L-03', date: '01 Oct 2026', type: 'Levy', reference: 'LEV-2026-Q4', description: 'Q4 Admin & Capital Works Levy', debit: 1920.0, credit: 0, balance: 1920.0 },
  { id: 'L-04', date: '05 Nov 2026', type: 'Interest', reference: 'INT-10PA', description: 'Statutory Interest (10% p.a. simple)', debit: 18.45, credit: 0, balance: 1938.45 },
  { id: 'L-05', date: '12 Nov 2026', type: 'Sundry', reference: 'SND-FOB-02', description: 'Replacement Security Swipe Key Fob', debit: 85.0, credit: 0, balance: 2023.45 },
];

export const LotDetailLedger: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [showChargeModal, setShowChargeModal] = useState(false);

  const lotLabel = id ? `Lot ${id}` : 'Lot 2 (Unit 102)';

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/app/property/roll')}
            className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#102747] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-extrabold text-[#102747]">{lotLabel} — Owner Ledger</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              SP-52891 The Pacific Heights Complex · Entitlement: 24 / 1,000
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowChargeModal(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#102747] flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#00B5A4]" /> Add Sundry Charge
          </button>
          <button
            onClick={() => navigate('/app/finance/receipts')}
            className="px-3.5 py-2 rounded-xl bg-[#00B5A4] hover:bg-[#008F87] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <DollarSign className="w-3.5 h-3.5" /> Quick Receipt
          </button>
          <button
            onClick={() => alert('Generating Lot Statement PDF...')}
            className="px-3.5 py-2 rounded-xl bg-[#08294A] hover:bg-[#0D4775] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Statement PDF
          </button>
        </div>
      </div>

      {/* Owner & Lot Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#DDF5F4] text-[#008F87] flex items-center justify-center">
            <User className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Registered Owner</div>
            <div className="text-xs font-extrabold text-[#102747]">Claire Henderson</div>
            <div className="text-[11px] text-slate-500">BPAY Ref: 99210 002</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Unit Entitlement</div>
            <div className="text-xs font-extrabold text-[#102747] font-mono">24 / 1,000 (2.40%)</div>
            <div className="text-[11px] text-slate-500">Residential · Owner-Occupied</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Arrears Status</div>
            <div className="text-xs font-extrabold text-amber-700">Level 1 Reminder</div>
            <div className="text-[11px] text-slate-500">35 days overdue</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-rose-200 bg-rose-50/40">
          <div className="text-[10px] uppercase font-bold text-rose-500">Current Balance Due</div>
          <div className="text-2xl font-black text-rose-700 font-mono mt-1">$2,023.45</div>
          <div className="text-[11px] text-rose-600">Includes $18.45 statutory interest</div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4 text-right">Debit</th>
                <th className="py-3 px-4 text-right">Credit</th>
                <th className="py-3 px-4 text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {MOCK_LEDGER.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{row.date}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.type === 'Receipt'
                          ? 'bg-emerald-50 text-emerald-700'
                          : row.type === 'Interest'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-[#102747]'
                      }`}
                    >
                      {row.type}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500">{row.reference}</td>
                  <td className="py-3 px-4 font-medium text-[#102747]">{row.description}</td>
                  <td className="py-3 px-4 text-right font-mono text-[#102747]">
                    {row.debit > 0 ? `$${row.debit.toFixed(2)}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-emerald-700 font-bold">
                    {row.credit > 0 ? `$${row.credit.toFixed(2)}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-[#102747]">
                    ${row.balance.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showChargeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="p-4 bg-[#08294A] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Post Sundry Charge to {lotLabel}</h3>
              <button onClick={() => setShowChargeModal(false)} className="text-white/70 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#102747] mb-1">Description</label>
                <input defaultValue="Additional Garage Remote Key" className="w-full px-3 py-2 rounded-lg border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold text-[#102747] mb-1">Amount (AUD, Inc GST)</label>
                <input defaultValue="95.00" className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  onClick={() => setShowChargeModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => setShowChargeModal(false)}
                  className="px-4 py-2 rounded-lg bg-[#00B5A4] text-white font-bold cursor-pointer"
                >
                  Post Charge
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LotDetailLedger;
