import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CreditCard, CheckCircle2, ShieldCheck, Lock } from 'lucide-react';

export const PublicPayLink: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [paid, setPaid] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const handlePay = (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      setPaid(true);
    }, 1200);
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="text-center space-y-1">
          <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold mx-auto mb-2 shadow">
            S
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Horizon Strata Pay</h2>
          <p className="text-xs text-slate-500">The Pacific Heights • Unit 102 (Lot 2)</p>
        </div>

        {paid ? (
          <div className="text-center py-6 space-y-3">
            <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Payment Successful!
            </h3>
            <p className="text-xs text-slate-500">
              $3,450.00 has been received and credited to Lot 2. Receipt reference: <strong>REC-202611-88912</strong>
            </p>
          </div>
        ) : (
          <form onSubmit={handlePay} className="space-y-4 text-xs">
            <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-xl space-y-2">
              <div className="flex justify-between text-slate-500">
                <span>Levy Notice Q1 & Q2 FY27</span>
                <span className="font-mono">$2,950.00</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Statutory Overdue Penalty & Admin Fee</span>
                <span className="font-mono">$500.00</span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 dark:text-slate-100 border-t pt-2 border-slate-200 dark:border-slate-700">
                <span>Total to Pay:</span>
                <span className="font-mono text-sky-600">$3,450.00</span>
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Cardholder Name *</label>
              <input
                type="text"
                required
                defaultValue="Elena Rostova"
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-medium"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Card Number *</label>
              <input
                type="text"
                required
                defaultValue="•••• •••• •••• 4242"
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Expiry *</label>
                <input
                  type="text"
                  required
                  defaultValue="12/28"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">CVC *</label>
                <input
                  type="text"
                  required
                  defaultValue="•••"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isProcessing}
              className="w-full py-3 bg-sky-600 text-white font-bold rounded-xl text-xs hover:bg-sky-700 shadow-lg transition flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{isProcessing ? 'Processing Securely...' : 'Pay $3,450.00 Securely'}</span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>256-bit SSL encrypted PCI DSS Level 1 certified</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
