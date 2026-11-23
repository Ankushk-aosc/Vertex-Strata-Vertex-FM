import React, { useState } from 'react';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { MoneyText } from '../../components/ui/MoneyText';
import { mockLots } from '../../lib/mockData';
import { CreditCard, Check, Search, Receipt } from 'lucide-react';

export const ReceiptsConsole: React.FC = () => {
  const [selectedLotId, setSelectedLotId] = useState(mockLots[1].id);
  const [amountCents, setAmountCents] = useState(150000);
  const [method, setMethod] = useState<'EFT' | 'DEFT' | 'BPay' | 'CreditCard'>('EFT');
  const [reference, setReference] = useState('EFT-REF-202611');
  const [successMsg, setSuccessMsg] = useState('');

  const selectedLot = mockLots.find((l) => l.id === selectedLotId) || mockLots[0];

  const handlePostReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(
      `Receipt posted: $${(amountCents / 100).toFixed(2)} allocated to Lot ${selectedLot.lotNumber} (${selectedLot.ownerName}). New balance: $${Math.max(0, (selectedLot.balanceCents - amountCents) / 100).toFixed(2)}.`
    );
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Receipts & Cash Allocations
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Rapid entry for EFT, DEFT, and credit card payments with automatic statutory allocation
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Fast-Entry Form */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-sky-600" />
            <span>Process Payment Inward</span>
          </h3>

          <form onSubmit={handlePostReceipt} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Target Lot / Debtor *</label>
              <select
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-medium"
              >
                {mockLots.map((l) => (
                  <option key={l.id} value={l.id}>
                    Lot {l.lotNumber} - {l.unitLabel} ({l.ownerName}) - Balance: ${(l.balanceCents / 100).toFixed(2)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Payment Amount *</label>
                <MoneyInput valueCents={amountCents} onChangeCents={setAmountCents} />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Payment Method</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as any)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="EFT">EFT / Direct Deposit</option>
                  <option value="DEFT">DEFT Payment</option>
                  <option value="BPay">BPAY</option>
                  <option value="CreditCard">Credit Card</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Bank Reference / Payment Trace *</label>
              <input
                type="text"
                required
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-2.5 bg-sky-600 text-white font-semibold rounded-lg hover:bg-sky-700 shadow-soft transition"
              >
                Post Payment & Issue Receipt
              </button>
            </div>
          </form>

          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200 font-medium">
              {successMsg}
            </div>
          )}
        </div>

        {/* Real-Time Allocation Preview */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Statutory Waterfall Allocation
          </h3>
          <p className="text-xs text-slate-400">
            Order: 1. Legal / Recovery Fees → 2. Interest → 3. Admin Fund → 4. Capital Works Fund
          </p>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg">
              <span>Outstanding Interest / Penalties:</span>
              <span className="font-mono font-semibold">$72.50</span>
            </div>
            <div className="flex justify-between p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg">
              <span>Admin Fund Levy Arrears:</span>
              <span className="font-mono font-semibold">$1,850.00</span>
            </div>
            <div className="flex justify-between p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg">
              <span>Capital Works Levy Arrears:</span>
              <span className="font-mono font-semibold">$1,100.00</span>
            </div>
            <div className="flex justify-between p-3 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 rounded-lg font-bold border border-sky-200/80 dark:border-sky-800">
              <span>Projected Balance After Payment:</span>
              <span className="font-mono">
                <MoneyText cents={Math.max(0, selectedLot.balanceCents - amountCents)} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
