import { apiGet } from './vertexApi';

/** docs/07-api/OPENAPI.yaml Money. */
export interface Money {
  amountCents: number;
  currency: string;
}

export interface Page<T> {
  data: T[];
  nextCursor: string | null;
}

// ---- Receipts (GET /strata/schemes/{id}/payments, strata.ledger.read) -------------------------------------------------

export type ReceiptMethod = 'pay_link' | 'bank_transfer' | 'bpay_like' | 'manual' | 'direct_debit';
export type ReceiptStatus = 'pending' | 'succeeded' | 'failed' | 'reconciled' | 'refunded' | 'reversed';

export interface Receipt {
  id: string;
  schemeId: string;
  lotId: string | null;
  lotNumber: string | null;
  payerContactId: string | null;
  amount: Money;
  allocated: Money;
  method: ReceiptMethod;
  provider: string | null;
  providerRef: string | null;
  status: ReceiptStatus;
  receivedAt: string;
  createdAt: string;
}

export async function fetchReceipts(schemeId: string, cursor?: string): Promise<Page<Receipt>> {
  const r = await apiGet<{ data?: Receipt[]; nextCursor?: string | null }>(`/strata/schemes/${schemeId}/payments`, { limit: '50', cursor });
  return { data: r.data ?? [], nextCursor: r.nextCursor ?? null };
}

export const METHOD_TEXT: Record<string, string> = {
  pay_link: 'Pay link',
  bank_transfer: 'Bank transfer',
  bpay_like: 'BPAY-style',
  manual: 'Manual',
  direct_debit: 'Direct debit',
};

/** The part of a receipt not yet allocated to charges (owner credit), in cents; never negative. */
export function unallocatedCents(r: Receipt): number {
  return Math.max(0, r.amount.amountCents - r.allocated.amountCents);
}

// ---- Journals and trial balance (strata.ledger.read) -------------------------------------------------------------------

export interface JournalEntrySummary {
  id: string;
  entryDate: string;
  period: string;
  sourceType: string;
  sourceId: string | null;
  memo: string | null;
  reversalOf: string | null;
  reversed: boolean;
  postedBy: string;
  postedAt: string;
  total: Money;
  lineCount: number;
}

export async function fetchJournals(schemeId: string, cursor?: string): Promise<Page<JournalEntrySummary>> {
  const r = await apiGet<{ data?: JournalEntrySummary[]; nextCursor?: string | null }>(`/strata/schemes/${schemeId}/journals`, { limit: '50', cursor });
  return { data: r.data ?? [], nextCursor: r.nextCursor ?? null };
}

export interface TrialBalance {
  schemeId: string;
  /** null when no asAt was asked for: every posted journal to date. */
  asAt: string | null;
  accounts: Array<{ code: string; name: string; type: string; debitCents: number; creditCents: number }>;
  totalDebitCents: number;
  totalCreditCents: number;
  balanced: boolean;
}

export function fetchTrialBalance(schemeId: string): Promise<TrialBalance> {
  return apiGet<TrialBalance>(`/strata/schemes/${schemeId}/trial-balance`);
}

// ---- Levy runs (strata.ledger.read) -------------------------------------------------------------------------------------

export interface LevyRunSummary {
  id: string;
  schemeId: string;
  periodDueDate: string;
  status: string;
  stats: Record<string, number> | null;
  startedAt: string | null;
  finishedAt: string | null;
  chargeCount: number;
  charged: Money;
  outstanding: Money;
}

export interface LevyNotice {
  id: string;
  lotId: string;
  lotNumber: string;
  crn: string | null;
  total: Money;
  payLinkUrl: string | null;
  documentId: string | null;
}

export async function fetchLevyRuns(schemeId: string): Promise<LevyRunSummary[]> {
  return (await apiGet<{ data?: LevyRunSummary[] }>(`/strata/schemes/${schemeId}/levy-runs`)).data ?? [];
}

export async function fetchLevyRunNotices(runId: string): Promise<LevyNotice[]> {
  return (await apiGet<{ notices?: LevyNotice[] }>(`/strata/levy-runs/${runId}`)).notices ?? [];
}

// ---- Bank accounts and reconciliations (strata.bank.reconcile) ---------------------------------------------------------

export interface BankAccount {
  id: string;
  bank: string;
  bsb: string;
  accountLast4: string;
}

export interface Reconciliation {
  id: string;
  bankAccountId: string;
  period: string;
  status: 'draft' | 'balanced' | 'locked' | string;
  statementBalanceCents: number;
  ledgerMovementCents: number;
  outstandingDepositsCents: number;
  lockedAt: string | null;
}

export async function fetchBankAccounts(schemeId: string): Promise<BankAccount[]> {
  return (await apiGet<{ data?: BankAccount[] }>(`/strata/schemes/${schemeId}/bank-accounts`)).data ?? [];
}

export async function fetchReconciliations(bankAccountId: string): Promise<Reconciliation[]> {
  return (await apiGet<{ data?: Reconciliation[] }>(`/strata/bank-accounts/${bankAccountId}/reconciliations`)).data ?? [];
}

export function accountText(a: BankAccount): string {
  return `${a.bank} · BSB ${a.bsb} · ••••${a.accountLast4}`;
}

/** "2026-11" from the API's period date ("2026-11-01"). */
export function periodText(period: string): string {
  return period.slice(0, 7);
}
