import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { mockInvoices } from '../../lib/mockData';
import { SupplierInvoice } from '../../types/strata';
import { formatDate } from '../../lib/utils';
import { FileText, Sparkles, Check, Send, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const SupplierInvoices: React.FC = () => {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState<SupplierInvoice[]>(mockInvoices);
  const [selectedInvoice, setSelectedInvoice] = useState<SupplierInvoice | null>(invoices[0]);

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Supplier Invoices & Accounts Payable
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated OCR field extraction, GL coding verification, and committee approval workflows
          </p>
        </div>

        <button
          onClick={() => alert('Document uploaded. Extracting invoice fields...')}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
        >
          <Sparkles className="w-4 h-4" />
          <span>Upload New Invoice</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Table of Invoices */}
        <div className="lg:col-span-2 space-y-2">
          <DataTable
            data={invoices}
            keyExtractor={(inv) => inv.id}
            onRowClick={(inv) => setSelectedInvoice(inv)}
            columns={[
              { key: 'invoiceNo', header: 'Invoice #' },
              { key: 'supplierName', header: 'Contractor' },
              { key: 'schemeName', header: 'Scheme' },
              {
                key: 'amountCents',
                header: 'Amount',
                align: 'right',
                render: (inv) => <MoneyText cents={inv.amountCents} />,
              },
              {
                key: 'dueDate',
                header: 'Due Date',
                render: (inv) => formatDate(inv.dueDate),
              },
              {
                key: 'status',
                header: 'Status',
                render: (inv) => <StatusBadge status={inv.status} />,
              },
            ]}
          />
        </div>

        {/* Invoice Extraction & Coding Review Panel */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
          <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Invoice Extraction Review
              </h3>
            </div>
            {selectedInvoice?.aiConfidence && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-200/70">
                {Math.round(selectedInvoice.aiConfidence * 100)}% Confidence
              </span>
            )}
          </div>

          {selectedInvoice ? (
            <div className="space-y-3.5 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg space-y-1">
                <div className="text-[10px] uppercase font-bold text-slate-400">Extracted Header</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{selectedInvoice.supplierName}</div>
                <div className="flex justify-between text-slate-500 text-[11px]">
                  <span>Inv: {selectedInvoice.invoiceNo}</span>
                  <span>Due: {formatDate(selectedInvoice.dueDate)}</span>
                </div>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Gross Invoice Total (incl. GST)</label>
                <div className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                  <MoneyText cents={selectedInvoice.amountCents} />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Fund Allocation</label>
                <select
                  value={selectedInvoice.fund}
                  onChange={() => {}}
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 capitalize"
                >
                  <option value="administrative">Administrative Fund</option>
                  <option value="capital_works">Capital Works Fund</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">GL Account Code</label>
                <input
                  type="text"
                  value={selectedInvoice.accountCode}
                  onChange={() => {}}
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono"
                />
              </div>

              <div className="pt-2 flex flex-col gap-2">
                <button
                  onClick={() => navigate(`/app/strata/invoices/${selectedInvoice.id}`)}
                  className="w-full py-2.5 bg-sky-600 text-white rounded-lg font-semibold hover:bg-sky-700 text-center transition shadow-soft"
                >
                  Inspect Approval Decision Flow
                </button>
                <button
                  onClick={() => alert('Invoice coded and routed for treasurer authorization.')}
                  className="w-full py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg font-semibold hover:bg-slate-200 text-center transition"
                >
                  Confirm & Route for Authorization
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center text-slate-400 text-xs py-8">Select an invoice from the table</div>
          )}
        </div>
      </div>
    </div>
  );
};
