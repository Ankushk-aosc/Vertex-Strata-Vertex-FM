import { getAccessToken } from '../auth/oidc';
import { ApiProblemError, apiGet, getApiBaseUrl, type ProblemBody } from './vertexApi';

/**
 * Strata financial reports (RPT-ST-02..10; apps/api/src/strata/reports/strata-reports.controller.ts). Every report
 * needs strata.report.run and returns the common StrataReport shape as JSON, or the same report as CSV or PDF.
 * Aged debtors (RPT-ST-01) has its own shape and its own page (/app/reports/aged-debtors).
 */

export type ReportKey =
  | 'levy-register'
  | 'owner-statement'
  | 'trial-balance'
  | 'income-expenditure'
  | 'balance-sheet'
  | 'budget-vs-actual'
  | 'bank-reconciliation'
  | 'creditors-aged'
  | 'strata-roll';

/** Which parameters a report takes (the API's query schemas). */
export type ReportParams = 'period' | 'statement' | 'asAt' | 'fiscalYear' | 'reconciliation';

export interface ReportDef {
  key: ReportKey;
  code: string;
  name: string;
  params: ReportParams;
}

export const REPORTS: ReportDef[] = [
  { key: 'levy-register', code: 'RPT-ST-02', name: 'Levy Register', params: 'period' },
  { key: 'owner-statement', code: 'RPT-ST-03', name: 'Owner Statement (per lot)', params: 'statement' },
  { key: 'trial-balance', code: 'RPT-ST-04', name: 'Trial Balance', params: 'asAt' },
  { key: 'income-expenditure', code: 'RPT-ST-05', name: 'Income & Expenditure', params: 'fiscalYear' },
  { key: 'balance-sheet', code: 'RPT-ST-06', name: 'Balance Sheet', params: 'asAt' },
  { key: 'budget-vs-actual', code: 'RPT-ST-07', name: 'Budget vs Actual', params: 'fiscalYear' },
  { key: 'bank-reconciliation', code: 'RPT-ST-08', name: 'Bank Reconciliation', params: 'reconciliation' },
  { key: 'creditors-aged', code: 'RPT-ST-09', name: 'Creditors Aged', params: 'asAt' },
  { key: 'strata-roll', code: 'RPT-ST-10', name: 'Strata Roll', params: 'asAt' },
];

export type ColumnKind = 'text' | 'money' | 'number' | 'date';
export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;

export interface StrataReport {
  key: string;
  title: string;
  schemeId: string;
  schemeName: string;
  registrationNo: string;
  address: string;
  currency: string;
  printedAt: string;
  parameters: Record<string, string | number | boolean | null>;
  columns: Array<{ key: string; label: string; kind: ColumnKind }>;
  sections: Array<{ title: string | null; rows: ReportRow[]; total: ReportRow | null }>;
  total: ReportRow | null;
  notes: string[];
}

export interface ReportInput {
  schemeId: string;
  lotId?: string;
  bankAccountId?: string;
  from?: string;
  to?: string;
  asAt?: string;
  fiscalYear?: string;
  period?: string;
}

/** The query string the API accepts for a report: only the keys its schema allows, blanks left out. */
export function reportQuery(def: ReportDef, input: ReportInput): Record<string, string> {
  const pick: Record<ReportParams, Array<keyof ReportInput>> = {
    period: ['schemeId', 'from', 'to'],
    statement: ['lotId', 'from', 'to'],
    asAt: ['schemeId', 'asAt'],
    fiscalYear: ['schemeId', 'fiscalYear'],
    reconciliation: ['bankAccountId', 'period'],
  };
  const out: Record<string, string> = {};
  for (const k of pick[def.params]) {
    const v = input[k]?.trim();
    if (v) out[k] = v;
  }
  return out;
}

/** What is still missing before the report can run, or null. */
export function missingInput(def: ReportDef, input: ReportInput): string | null {
  if (def.params === 'statement') return input.lotId ? null : 'Choose a lot.';
  if (def.params === 'reconciliation') {
    if (!input.bankAccountId) return 'Choose a bank account.';
    return /^\d{4}-\d{2}$/.test(input.period ?? '') ? null : 'Choose a month.';
  }
  if (!input.schemeId) return 'Choose a scheme.';
  if (def.params === 'period' && input.from && input.to && input.from > input.to) return 'From must not be after To.';
  return null;
}

export function runReport(def: ReportDef, input: ReportInput): Promise<StrataReport> {
  return apiGet<StrataReport>(`/strata/reports/${def.key}`, { ...reportQuery(def, input), format: 'json' });
}

/** The report as a CSV or PDF file (signed-in fetch; the browser saves it under the API's file name). */
export async function downloadReport(def: ReportDef, input: ReportInput, format: 'csv' | 'pdf'): Promise<void> {
  const url = new URL(`${getApiBaseUrl().replace(/\/+$/, '')}/strata/reports/${def.key}`);
  for (const [k, v] of Object.entries(reportQuery(def, input))) url.searchParams.set(k, v);
  url.searchParams.set('format', format);
  const token = await getAccessToken();
  const accept = format === 'pdf' ? 'application/pdf' : 'text/csv';
  const res = await fetch(url.toString(), { headers: token ? { Authorization: `Bearer ${token}`, Accept: accept } : { Accept: accept } });
  if (!res.ok) {
    const problem: ProblemBody = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiProblemError(res.status, problem);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${def.key}.${format}`;
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export interface BankAccount {
  id: string;
  bank: string;
  bsb: string | null;
  accountLast4: string | null;
}

/** GET /strata/schemes/{id}/bank-accounts (strata.bank.reconcile). */
export async function fetchBankAccounts(schemeId: string): Promise<BankAccount[]> {
  return (await apiGet<{ data?: BankAccount[] }>(`/strata/schemes/${encodeURIComponent(schemeId)}/bank-accounts`)).data ?? [];
}
