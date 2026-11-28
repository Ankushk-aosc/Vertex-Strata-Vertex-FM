/**
 * The common shape of the Strata financial reports (BACKEND_AUDIT M8; docs/11-reporting/REPORT_SPECIFICATION.md
 * RPT-ST-02..10) and its CSV and PDF renderings (RR-01: on-screen, PDF and CSV for every report; RR-08: footer with
 * report, scheme, printed date and page x of y). Pure, so the service and the unit tests share it.
 *
 * Money is integer cents in the JSON and CSV (as everywhere in the API); the PDF prints it in the report's currency.
 */
import { renderTextPdf } from '../../core/pdf';

export type ColumnKind = 'text' | 'money' | 'number' | 'date';
export interface ReportColumn {
  key: string;
  label: string;
  kind: ColumnKind;
}
export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;
export interface ReportSection {
  title: string | null;
  rows: ReportRow[];
  /** The section's total row (same keys as the columns), or null. */
  total: ReportRow | null;
}
export interface StrataReport {
  key: string;
  title: string;
  schemeId: string;
  schemeName: string;
  registrationNo: string;
  address: string;
  currency: string;
  printedAt: string;
  /** The parameters the report was run with, resolved (e.g. the fiscal year's dates). */
  parameters: Record<string, string | number | boolean | null>;
  columns: ReportColumn[];
  sections: ReportSection[];
  /** The grand total row, or null. */
  total: ReportRow | null;
  /** Statements about how figures were derived and what they leave out. */
  notes: string[];
}

/** A money amount for print: "AUD 1,234.50", negatives as "-AUD 1,234.50". */
export function printMoney(cents: number, currency: string): string {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString('en-AU');
  return `${cents < 0 ? '-' : ''}${currency} ${whole}.${String(abs % 100).padStart(2, '0')}`;
}

const csvCell = (v: Cell): string => {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // Text a spreadsheet would evaluate as a formula is neutralised; numbers (e.g. negative cents) are left alone.
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * CSV: a `section` column then one column per report column (money columns are suffixed _cents and hold integer
 * cents); section totals and the grand total are rows with row_type "total". Text that a spreadsheet would run as a
 * formula (starting = + - @) is prefixed with an apostrophe.
 */
export function reportCsv(r: StrataReport): string {
  const header = ['row_type', 'section', ...r.columns.map((c) => (c.kind === 'money' ? `${c.key}_cents` : c.key))];
  const line = (type: string, section: string | null, row: ReportRow) => [type, section ?? '', ...r.columns.map((c) => row[c.key] ?? null)].map(csvCell).join(',');
  const out = [header.join(',')];
  for (const s of r.sections) {
    for (const row of s.rows) out.push(line('row', s.title, row));
    if (s.total) out.push(line('total', s.title, s.total));
  }
  if (r.total) out.push(line('grand_total', null, r.total));
  return `${out.join('\n')}\n`;
}

/** PDF: header block, then per section its rows and total, then the grand total and the notes. */
export function reportPdf(r: StrataReport): Buffer {
  const cell = (c: ReportColumn, v: Cell) => (v === null || v === undefined || v === '' ? '-' : c.kind === 'money' && typeof v === 'number' ? printMoney(v, r.currency) : String(v));
  const row = (x: ReportRow) => r.columns.map((c) => cell(c, x[c.key] ?? null)).join(' | ');
  const rule = '-'.repeat(100);
  const params = Object.entries(r.parameters)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
  const lines = [`${r.schemeName} ${r.registrationNo}`, ...(r.address ? [r.address] : []), r.title.toUpperCase(), params, rule, r.columns.map((c) => c.label).join(' | '), rule];
  for (const s of r.sections) {
    if (s.title) lines.push(s.title.toUpperCase());
    if (!s.rows.length) lines.push('(none)');
    for (const x of s.rows) lines.push(row(x));
    if (s.total) lines.push(`${s.title ? `${s.title} total` : 'Total'}: ${row(s.total)}`);
    lines.push('');
  }
  if (r.total) lines.push(rule, `Grand total: ${row(r.total)}`, rule);
  for (const n of r.notes) lines.push(`Note: ${n}`);
  return renderTextPdf(`${r.title} - ${r.schemeName}`, lines, { footer: `${r.title} - ${r.schemeName} ${r.registrationNo} - Printed ${r.printedAt}` });
}
