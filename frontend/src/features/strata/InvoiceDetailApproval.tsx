import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { ApprovalCard } from '../../components/ui/ApprovalCard';
import { StepUpMFADialog } from '../../components/ui/StepUpMFADialog';
import { mockInvoices } from '../../lib/mockData';
import { MoneyText } from '../../components/ui/MoneyText';
import { FileText, CheckCircle, ArrowLeft } from 'lucide-react';

export const InvoiceDetailApproval: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const invoice = mockInvoices.find((i) => i.id === id) || mockInvoices[0];

  const [status, setStatus] = useState(invoice.status);
  const [showMFA, setShowMFA] = useState(false);

  const handleApprove = (invId: string) => {
    // If invoice amount > $2,000, trigger step-up MFA
    if (invoice.amountCents > 200000) {
      setShowMFA(true);
    } else {
      setStatus('approved');
    }
  };

  const handleMFASuccess = () => {
    setStatus('approved');
    alert('Invoice approved with Step-Up MFA authentication!');
  };

  return (
    <div className="space-y-4">
      <button
        onClick={() => navigate('/app/strata/invoices')}
        className="inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline font-semibold"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Invoices Inbox
      </button>

      <EntityHeader
        title={`Invoice ${invoice.invoiceNo} - ${invoice.supplierName}`}
        subtitle={`${invoice.schemeName} • Due ${invoice.dueDate}`}
        status={status}
        keyFacts={[
          { label: 'Amount Due', value: <MoneyText cents={invoice.amountCents} /> },
          { label: 'GST Amount', value: <MoneyText cents={invoice.gstCents} /> },
          { label: 'Fund Type', value: invoice.fund.replace('_', ' ') },
          { label: 'GL Account', value: invoice.accountCode },
          { label: 'Work Order', value: invoice.workOrderId || 'N/A' },
          { label: 'Approver', value: invoice.approver || 'Committee' },
        ]}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Approval Decision Card */}
        <div>
          <ApprovalCard
            id={invoice.id}
            title={`Approve Invoice ${invoice.invoiceNo}`}
            requester={invoice.supplierName}
            amountCents={invoice.amountCents}
            budgetRemainingCents={invoice.budgetRemainingCents || 1850000}
            pdfUrl="/sample-invoice.pdf"
            onApprove={handleApprove}
            onReject={() => setStatus('rejected')}
          />
        </div>

        {/* Right: Mock PDF Viewer */}
        <div className="bg-slate-800 rounded-lg p-6 text-white flex flex-col items-center justify-center min-h-[300px] border border-slate-700">
          <FileText className="w-12 h-12 text-slate-400 mb-2" />
          <h4 className="font-semibold text-sm">PDF Invoice Preview</h4>
          <span className="text-xs text-slate-400 mt-1">{invoice.invoiceNo}.pdf</span>
          <div className="mt-4 p-3 bg-slate-900/60 rounded text-[11px] font-mono text-slate-300 w-full max-w-xs space-y-1">
            <div>Supplier: {invoice.supplierName}</div>
            <div>Tax ID: ABN 96 000 645 494</div>
            <div>Subtotal: ${(invoice.amountCents - invoice.gstCents) / 100}</div>
            <div>GST: ${(invoice.gstCents) / 100}</div>
            <div className="font-bold text-white pt-1">Total: ${(invoice.amountCents) / 100}</div>
          </div>
        </div>
      </div>

      <StepUpMFADialog
        isOpen={showMFA}
        onClose={() => setShowMFA(false)}
        onSuccess={handleMFASuccess}
        operationName={`Approve $${(invoice.amountCents / 100).toFixed(2)} Invoice`}
      />
    </div>
  );
};
