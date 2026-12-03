import { apiGet, apiSend } from './vertexApi';
import type { SupplierInvoice } from './strataFinanceMore';

/**
 * "My Work & Tasks" for Strata. There is no tasks API: the board is built from records the user can act on:
 * - GET /approvals?status=pending&mine=true: requests this user may decide (POST /approvals/{id}/decision).
 * - GET /strata/schemes/{id}/invoices (strata.invoice.code): invoices still to code or submit, or awaiting approval.
 * - GET /strata/work-orders (strata.workorder.manage): works orders not yet closed or cancelled.
 */

export interface Approval {
  id: string;
  subjectType: string;
  subjectId: string;
  title: string;
  amount: { amountCents: number; currency: string } | null;
  status: string;
  requestedBy: string | null;
  expiresAt: string;
  createdAt: string;
  context?: { invoiceNo?: string; schemeId?: string; reason?: string; budgetRemaining?: { remainingCents: number } | null } | null;
}

/** The permission the API checks before a decision on each subject (apps/api/src/common/approvals SUBJECT_PERMISSION). */
export const DECIDE_PERMISSION: Record<string, string> = {
  supplier_invoice: 'strata.invoice.approve',
  quote: 'strata.invoice.approve',
  budget: 'strata.budget.approve',
  variation: 'fm.approval.decide',
  supplier_bank_change: 'supplier.manage',
};

export const SUBJECT_TEXT: Record<string, string> = {
  supplier_invoice: 'Supplier invoice',
  quote: 'Quote',
  budget: 'Budget',
  variation: 'Variation',
  supplier_bank_change: 'Supplier bank change',
};

/** Where each subject is worked on in the Strata app. */
export const SUBJECT_LINK: Record<string, string> = {
  supplier_invoice: '/app/finance/invoices',
  quote: '/app/operations/works',
  budget: '/app/finance/budgets',
  supplier_bank_change: '/app/operations/suppliers',
};

export interface StrataWorkOrder {
  id: string;
  number: string;
  schemeId: string;
  supplierName: string | null;
  scope: string;
  approvedAmount: { amountCents: number; currency: string } | null;
  status: string;
  createdAt: string;
}

export const OPEN_WORK_STATUSES = ['draft', 'issued', 'accepted', 'completed'] as const;

export async function fetchMyApprovals(): Promise<Approval[]> {
  return (await apiGet<{ data?: Approval[] }>('/approvals', { status: 'pending', mine: 'true' })).data ?? [];
}

export function decideApproval(id: string, decision: 'approve' | 'reject', comment?: string): Promise<Approval> {
  return apiSend<Approval>('POST', `/approvals/${encodeURIComponent(id)}/decision`, comment ? { decision, comment } : { decision });
}

/** Works orders in reach that still need someone to move them on. */
export async function fetchOpenWorks(): Promise<StrataWorkOrder[]> {
  const rows = (await apiGet<{ data?: StrataWorkOrder[] }>('/strata/work-orders')).data ?? [];
  return rows.filter((w) => (OPEN_WORK_STATUSES as readonly string[]).includes(w.status));
}

/** Invoice statuses that still need a person: coding, submitting, or an approval decision. */
export const INVOICE_TODO_STATUSES = ['received', 'coded', 'pending_approval'] as const;

export function invoicesToDo(invoices: SupplierInvoice[]): SupplierInvoice[] {
  return invoices.filter((i) => (INVOICE_TODO_STATUSES as readonly string[]).includes(i.status));
}

/** The next step for an invoice, in words. */
export function invoiceNextStep(status: string): string {
  if (status === 'received') return 'Code to a fund and account';
  if (status === 'coded') return 'Submit for approval';
  if (status === 'pending_approval') return 'Awaiting approval';
  return status;
}

/** The pending approval for an invoice, when this user is one of its approvers. */
export function approvalFor(invoiceId: string, approvals: Approval[]): Approval | undefined {
  return approvals.find((a) => a.subjectType === 'supplier_invoice' && a.subjectId === invoiceId);
}
