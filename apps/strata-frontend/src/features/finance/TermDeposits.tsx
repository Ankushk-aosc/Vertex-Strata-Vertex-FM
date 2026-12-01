import React, { useState } from 'react';
import { Landmark, Plus, RefreshCw, TrendingUp, Calendar, ShieldCheck, X } from 'lucide-react';

interface TermDeposit {
  id: string;
  scheme: string;
  fund: 'Capital Works Fund' | 'Admin Fund';
  bank: 'NAB' | 'Macquarie Bank';
  accountNo: string;
  principal: number;
  ratePct: number;
  startDate: string;
  maturityDate: string;
  status: 'Active' | 'Maturing Soon' | 'Matured';
}

const MOCK_DEPOSITS: TermDeposit[] = [
  { id: 'TD-01', scheme: 'SP-52891 Pacific Heights', fund: 'Capital Works Fund', bank: 'NAB', accountNo: 'NAB-TD-884120', principal: 250000, ratePct: 4.85, startDate: '01 Jun 2026', maturityDate: '01 Dec 2026', status: 'Maturing Soon' },
  { id: 'TD-02', scheme: 'CTS-41920 Aria Victoria', fund: 'Capital Works Fund', bank: 'Macquarie Bank', accountNo: 'MAC-TD-441902', principal: 420000, ratePct: 4.95, startDate: '15 Aug 2026', maturityDate: '15 Feb 2027', status: 'Active' },
  { id: 'TD-03', scheme: 'SP-77410 Harbourview', fund: 'Capital Works Fund', bank: 'NAB', accountNo: 'NAB-TD-910443', principal: 180000, ratePct: 4.75, startDate: '01 Sep 2026', maturityDate: '01 Mar 2027', status: 'Active' },
  { id: 'TD-04', scheme: 'SP-52891 Pacific Heights', fund: 'Admin Fund', bank: 'Macquarie Bank', accountNo: 'MAC-TD-112904', principal: 75000, ratePct: 4.6, startDate: '20 May 2026', maturityDate: '20 Nov 2026', status: 'Matured' },
];

export const TermDeposits: React.FC = () => {
  const [bankFilter, setBankFilter] = useState<'All' | 'NAB' | 'Macquarie Bank'>('All');
  const [showNewModal, setShowNewModal] = useState(false);

  const filtered = MOCK_DEPOSITS.filter(
    (td) => bankFilter === 'All' || td.bank === bankFilter
  );

  const totalPrincipal = MOCK_DEPOSITS.reduce((sum, td) => sum + td.principal, 0);

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102747]">Trust Term Deposits (NAB &amp; Macquarie)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage Capital Works &amp; Admin Fund fixed-term investments, interest yields, and maturity rollovers.
          </p>
        </div>
        <button
          onClick={() => setShowNewModal(true)}
          className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> New Term Deposit
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Invested Principal</span>
            <Landmark className="w-4 h-4 text-[#00B5A4]" />
          </div>
          <div className="text-2xl font-black text-[#102747] font-mono mt-2">
            ${totalPrincipal.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-1">
            Across 4 active &amp; maturing deposits
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Weighted Avg. Yield</span>
            <TrendingUp className="w-4 h-4 text-[#00B5A4]" />
          </div>
          <div className="text-2xl font-black text-[#102747] font-mono mt-2">4.84% p.a.</div>
          <div className="text-[11px] text-slate-500 mt-1">Est. annual interest: $44,770</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Maturing Within 30 Days</span>
            <Calendar className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-[#102747] font-mono mt-2">$325,000</div>
          <div className="text-[11px] text-amber-700 font-semibold mt-1">
            2 deposits require rollover decision
          </div>
        </div>
      </div>

      {/* Bank Filter */}
      <div className="flex items-center gap-2">
        {(['All', 'NAB', 'Macquarie Bank'] as const).map((b) => (
          <button
            key={b}
            onClick={() => setBankFilter(b)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              bankFilter === b
                ? 'bg-[#08294A] text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {b}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                <th className="py-3 px-4">Scheme &amp; Fund</th>
                <th className="py-3 px-4">Bank / Account</th>
                <th className="py-3 px-4 text-right">Principal</th>
                <th className="py-3 px-4 text-right">Rate</th>
                <th className="py-3 px-4">Maturity Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((td) => (
                <tr key={td.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#102747]">{td.scheme}</div>
                    <div className="text-[11px] text-slate-500">{td.fund}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#102747]">{td.bank}</div>
                    <div className="text-[11px] font-mono text-slate-400">{td.accountNo}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-[#102747]">
                    ${td.principal.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                    {td.ratePct.toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-slate-600">{td.maturityDate}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        td.status === 'Active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : td.status === 'Maturing Soon'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {td.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => alert(`Rollover instruction prepared for ${td.accountNo}`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#102747] cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3 text-[#00B5A4]" /> Rollover
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="p-4 bg-[#08294A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00B5A4]" />
                <h3 className="text-sm font-extrabold">Open New Trust Term Deposit</h3>
              </div>
              <button onClick={() => setShowNewModal(false)} className="text-white/70 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#102747] mb-1">Scheme</label>
                <select className="w-full px-3 py-2 rounded-lg border border-slate-200">
                  <option>SP-52891 Pacific Heights</option>
                  <option>CTS-41920 Aria Victoria</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#102747] mb-1">Partner Bank</label>
                  <select className="w-full px-3 py-2 rounded-lg border border-slate-200">
                    <option>NAB (4.85% p.a.)</option>
                    <option>Macquarie Bank (4.95% p.a.)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#102747] mb-1">Principal (AUD)</label>
                  <input defaultValue="150000" className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg bg-[#00B5A4] text-white font-bold cursor-pointer"
                >
                  Submit Instruction
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TermDeposits;
