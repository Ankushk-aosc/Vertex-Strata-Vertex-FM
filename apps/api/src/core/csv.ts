/**
 * One CSV cell, safe to open in a spreadsheet (OWASP "CSV injection"): text a spreadsheet would evaluate as a formula
 * (starting = + - @, or a tab or carriage return) is prefixed with an apostrophe, and anything containing a quote,
 * comma, newline or apostrophe is quoted. Numbers are written as they are (negative cents stay numbers).
 * Every CSV export that writes user-entered text (names, codes, addresses) must go through this (QA-337).
 */
export type CsvValue = string | number | boolean | null | undefined;

export function csvCell(v: CsvValue): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Like csvCell, but always quoted (for columns whose existing format quotes every value, e.g. names). */
export function csvQuoted(v: string | null | undefined): string {
  let s = v ?? '';
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function csvRow(values: CsvValue[]): string {
  return values.map(csvCell).join(',');
}
