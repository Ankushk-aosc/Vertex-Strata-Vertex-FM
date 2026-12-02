import { apiGet, apiSend } from './vertexApi';
import type { Money } from './strataFinanceApi';

/**
 * FE-11: Budgets, Arrears and Invoices (docs/07-api/OPENAPI.yaml). Reads plus the writes these tabs offer. Only
 * refer carries an Idempotency-Key in the API; the others are guarded by their state checks (409), so the screens
 * lock their buttons while a request is in flight and never retry on their own.
 */

// ---- Budgets (strata.budget.edit / strata.budget.approve) -------------------------------------------------------------

export type Fund = 'admin' | 'capital_works';

export interface BudgetLine {
  id: string;
  fund: Fund;
  accountCode: string;
  amount: Money;
  note: string | null;
}

export interface Budget {
  id: string;
  schemeId: string;
  fiscalYear: number;
  version: number;
  /** draft -> proposed -> approved (an approved budget is superseded by the next approval) */
  status: string;
  totals: { admin?: Money; capital_works?: Money } | Record<string, Money>;
  approvedBy: string | null;
  approvedAt: string | null;
  lines: BudgetLine[];
}

export interface BudgetLineInput {
  fund: Fund;
  accountCode: string;
  amountCents: number;
  note?: string;
}

export interface LevyPreview {
  budgetId: string;
  frequency: string;
  firstDueDate: string;
  funds: Array<{ fund: string; total: Money; items: Array<{ lotId: string; lotNumber: string; instalment: number; dueDate: string; amount: Money }> }>;
}

export async function fetchBudgets(schemeId: string): Promise<Budget[]> {
  return (await apiGet<{ data?: Budget[] }>(`/strata/schemes/${schemeId}/budgets`)).data ?? [];
}

export function createBudget(schemeId: string, body: { fiscalYear: number; lines: BudgetLineInput[] }): Promise<Budget> {
  return apiSend<Budget>('POST', `/strata/schemes/${schemeId}/budgets`, body);
}

export function proposeBudget(id: string): Promise<Budget> {
  return apiSend<Budget>('POST', `/strata/budgets/${id}/propose`);
}

/** Approves a proposed budget: it supersedes the scheme's approved budget and creates the levy schedule. */
export function approveBudget(id: string): Promise<{ budget: Budget; scheduleId: string }> {
  return apiSend('POST', `/strata/budgets/${id}/approve`, {});
}

export function fetchLevyPreview(id: string): Promise<LevyPreview> {
  return apiGet<LevyPreview>(`/strata/budgets/${id}/levy-preview`);
}

/** Sum of a budget's lines per fund, in cents, from the lines themselves. */
export function fundTotals(lines: Array<{ fund: string; amount: Money }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of lines) out[l.fund] = (out[l.fund] ?? 0) + l.amount.amountCents;
  return out;
}

export const FUND_TEXT: Record<string, string> = { admin: 'Admin Fund', capital_works: 'Capital Works Fund' };

// ---- Arrears (strata.arrears.manage / strata.arrears.refer) -----------------------------------------------------------

export interface ArrearsCase {
  id: string;
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  level: number;
  /** open | on_hold | referred | resolved */
  status: string;
  holdReason: string | null;
  balanceCents: number;
  updatedAt: string;
}

export interface ArrearsPolicy {
  isDefault: boolean;
  levels: Array<{ level: number; daysOverdue: number; minBalanceCents: number; feeCents: number; templateKey: string; action: string }>;
}

export async function fetchArrearsCases(schemeId: string): Promise<ArrearsCase[]> {
  return (await apiGet<{ items?: ArrearsCase[] }>(`/strata/schemes/${schemeId}/arrears-cases`)).items ?? [];
}

export function fetchArrearsPolicy(schemeId: string): Promise<ArrearsPolicy> {
  return apiGet<ArrearsPolicy>(`/strata/schemes/${schemeId}/arrears-policy`);
}

/** Re-evaluates every lot of the scheme against the policy (escalates, resolves; may raise policy fees). */
export function evaluateArrears(schemeId: string): Promise<{ schemeId: string; escalated: number; resolved: number }> {
  return apiSend('POST', `/strata/schemes/${schemeId}/arrears/evaluate`);
}

export function holdCase(id: string, reason?: string): Promise<ArrearsCase> {
  return apiSend('POST', `/strata/arrears-cases/${id}/hold`, reason ? { reason } : {});
}

export function releaseCase(id: string): Promise<ArrearsCase> {
  return apiSend('POST', `/strata/arrears-cases/${id}/release`, {});
}

/** Refers an L3 case to the collections provider (the demo runs the mock provider). Idempotent per key. */
export function referCase(id: string, idempotencyKey: string): Promise<{ id: string; caseId: string; externalId: string | null; status: string }> {
  return apiSend('POST', `/strata/arrears-cases/${id}/refer`, {}, { idempotencyKey });
}

export function createPaymentPlan(lotId: string, instalments: Array<{ dueDate: string; amountCents: number }>): Promise<{ id: string; lotId: string; status: string }> {
  return apiSend('POST', `/strata/lots/${lotId}/payment-plans`, { instalments });
}

/** Equal instalments that add up exactly to the total (the remainder goes on the last one), monthly from the first date. */
export function splitInstalments(totalCents: number, count: number, firstDue: string): Array<{ dueDate: string; amountCents: number }> {
  const n = Math.max(1, Math.min(24, Math.floor(count)));
  const base = Math.floor(totalCents / n);
  const [y, m, d] = firstDue.split('-').map(Number) as [number, number, number];
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(y, m - 1 + i, 1));
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(d, last));
    return { dueDate: date.toISOString().slice(0, 10), amountCents: i === n - 1 ? totalCents - base * (n - 1) : base };
  });
}

export const CASE_STATUS_TEXT: Record<string, string> = { open: 'Open', on_hold: 'On hold', referred: 'Referred to collections', resolved: 'Resolved' };

// ---- Invoices (strata.invoice.code) -----------------------------------------------------------------------------------

export interface SupplierInvoice {
  id: string;
  schemeId: string;
  supplierId: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  amountCents: number;
  gstCents: number | null;
  fundId: string | null;
  accountId: string | null;
  workOrderId: string | null;
  documentId: string | null;
  /** received -> coded -> pending_approval -> approved -> paid (or rejected / void) */
  status: string;
  approvalRoute: string | null;
  journalEntryId: string | null;
}

export interface FundRef {
  id: string;
  type: string;
  name: string;
}

export interface SubmitResult {
  invoiceId: string;
  status: string;
  route: string;
  approvalId: string | null;
  budgetRemaining: { fiscalYear: number; budgetCents: number; actualCents: number; remainingCents: number } | null;
}

export async function fetchInvoices(schemeId: string): Promise<SupplierInvoice[]> {
  return (await apiGet<{ items?: SupplierInvoice[] }>(`/strata/schemes/${schemeId}/invoices`)).items ?? [];
}

export async function fetchFunds(schemeId: string): Promise<FundRef[]> {
  return (await apiGet<{ data?: FundRef[] }>(`/strata/schemes/${schemeId}/funds`)).data ?? [];
}

/** Supplier names for the picker; needs supplier.manage. */
export async function fetchSupplierNames(): Promise<Array<{ id: string; name: string; status: string }>> {
  return (await apiGet<{ data?: Array<{ id: string; name: string; status: string }> }>('/suppliers', { limit: '100', sort: 'name' })).data ?? [];
}

export function createInvoice(
  schemeId: string,
  body: { supplierId: string; invoiceNo: string; invoiceDate: string; dueDate?: string; amountCents: number; gstCents?: number },
): Promise<SupplierInvoice> {
  return apiSend<SupplierInvoice>('POST', `/strata/schemes/${schemeId}/invoices`, body);
}

export function codeInvoice(id: string, body: { fundId: string; accountId: string }): Promise<SupplierInvoice> {
  return apiSend<SupplierInvoice>('POST', `/strata/invoices/${id}/code`, body);
}

/** Sends a coded invoice for approval; on the auto route it is approved and posted to the ledger at once. */
export function submitInvoice(id: string): Promise<SubmitResult> {
  return apiSend<SubmitResult>('POST', `/strata/invoices/${id}/submit`);
}

export const INVOICE_STATUS_TEXT: Record<string, string> = {
  received: 'Received',
  coded: 'Coded',
  pending_approval: 'Awaiting approval',
  approved: 'Approved',
  paid: 'Paid',
  rejected: 'Rejected',
  void: 'Void',
};
