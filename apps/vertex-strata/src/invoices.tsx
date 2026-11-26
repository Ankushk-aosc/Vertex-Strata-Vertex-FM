/**
 * Strata Invoices Screen (VX-026, FX-12; SCR-303, WF-25).
 * Enables strata accountants and managers to upload PDF invoices,
 * review processing statuses, and view invoice records.
 */
import {
  EmptyState,
  ErrorState,
  InvoiceUploader,
  type InvoiceUploadResult,
  PageTitle,
  Skeleton,
  StatusBadge,
  formatMoney,
} from '@vertex/shared-ui';
import { useApi, useQuery } from '@vertex/web-platform';
import { useState } from 'react';

interface SchemeItem {
  id: string;
  name: string;
  registrationNo: string;
}

interface InvoiceItem {
  id: string;
  invoiceNo?: string;
  supplierName?: string;
  amountCents?: number;
  gstCents?: number;
  invoiceDate?: string;
  dueDate?: string;
  status: string;
  processingStatus?: string;
  documentId?: string;
}

const problemOf = (e: unknown) =>
  e && typeof e === 'object'
    ? (e as { detail?: string; title?: string; code?: string })
    : { detail: String(e) };

export function InvoicesPage() {
  const api = useApi();
  const [selectedSchemeId, setSelectedSchemeId] = useState<string>('');
  const [recentUpload, setRecentUpload] = useState<InvoiceUploadResult | null>(null);

  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: SchemeItem[] }).data ?? []) as SchemeItem[];
    },
  });

  const schemeId = selectedSchemeId || schemes.data?.[0]?.id || '';

  const invoices = useQuery({
    queryKey: ['strata', 'invoices', schemeId],
    enabled: Boolean(schemeId),
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (api as any).GET(`/strata/schemes/${schemeId}/invoices`);
      if (error || !data) throw problemOf(error);
      return ((data as { data?: InvoiceItem[] }).data ?? []) as InvoiceItem[];
    },
  });

  const handleUploadSuccess = (result: InvoiceUploadResult) => {
    setRecentUpload(result);
    void invoices.refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Invoices & Payment Batches</PageTitle>

        {/* Scheme Selector */}
        {schemes.data && schemes.data.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="scheme-select" className="text-sm font-medium text-slate-700">
              Scheme:
            </label>
            <select
              id="scheme-select"
              value={schemeId}
              onChange={(e) => setSelectedSchemeId(e.target.value)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow-xs focus:border-blue-500 focus:outline-hidden"
            >
              {schemes.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.registrationNo} — {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Invoice PDF Upload Section (FX-12 Phase 3) */}
      <section
        aria-label="Upload PDF Invoice"
        className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">Upload PDF Invoice (FX-12)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload a supplier invoice PDF for automated AI extraction, arithmetic validation, and coding.
          </p>
        </div>

        <InvoiceUploader
          schemeId={schemeId}
          onSuccess={handleUploadSuccess}
          disabled={!schemeId}
        />
      </section>

      {/* Invoices List Section */}
      <section
        aria-label="Scheme Invoices"
        className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Supplier Invoices</h2>
            <p className="mt-1 text-sm text-slate-600">
              Invoices received and processed for this scheme.
            </p>
          </div>
        </div>

        {invoices.isPending && <Skeleton lines={4} label="Loading invoices" />}
        {invoices.isError && (
          <ErrorState problem={invoices.error as never} onRetry={() => void invoices.refetch()} />
        )}

        {invoices.data && invoices.data.length === 0 && (
          <EmptyState
            title="No invoices found"
            help="Upload an invoice PDF above to begin processing."
          />
        )}

        {invoices.data && invoices.data.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700 font-medium">
                  <th className="px-3 py-2">Invoice No</th>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Due Date</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Processing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.data.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-xs text-slate-900">
                      {inv.invoiceNo || 'Pending extraction'}
                    </td>
                    <td className="px-3 py-2 text-slate-800">{inv.supplierName || '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{inv.invoiceDate || '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{inv.dueDate || '—'}</td>
                    <td className="px-3 py-2 text-right font-medium text-slate-900">
                      {inv.amountCents != null ? formatMoney(inv.amountCents) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-3 py-2">
                      {inv.processingStatus ? (
                        <StatusBadge status={inv.processingStatus} />
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
