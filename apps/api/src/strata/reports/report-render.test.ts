import { describe, expect, it } from 'vitest';
import { type StrataReport, printMoney, reportCsv, reportPdf } from './report-render';

const report: StrataReport = {
  key: 'creditors-aged',
  title: 'Creditors aged',
  schemeId: 's1',
  schemeName: 'Harbour View',
  registrationNo: 'SP 100',
  address: '1 Beach Rd, Manly, NSW, 2095',
  currency: 'AUD',
  printedAt: '2026-11-28',
  parameters: { asAt: '2026-11-28', unused: null },
  columns: [
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'due', label: 'Due', kind: 'date' },
    { key: 'amount', label: 'Amount', kind: 'money' },
  ],
  sections: [
    { title: 'Ace, Plumbing', rows: [{ name: 'INV-1', due: '2026-10-01', amount: 123_456 }, { name: '=SUM(A1)', due: null, amount: -500 }], total: { name: 'Supplier total', due: null, amount: 122_956 } },
    { title: 'Empty', rows: [], total: null },
  ],
  total: { name: 'Grand total', due: null, amount: 122_956 },
  notes: ['Amounts include GST.'],
};

describe('BACKEND_AUDIT M8: report rendering', () => {
  it('prints money in the report currency with thousands separators and a sign', () => {
    expect(printMoney(123_456, 'AUD')).toBe('AUD 1,234.56');
    expect(printMoney(-5, 'NZD')).toBe('-NZD 0.05');
    expect(printMoney(0, 'AUD')).toBe('AUD 0.00');
  });

  it('writes CSV with integer cents, quoted text, totals marked, and formula text neutralised', () => {
    const lines = reportCsv(report).trimEnd().split('\n');
    expect(lines[0]).toBe('row_type,section,name,due,amount_cents');
    expect(lines[1]).toBe('row,"Ace, Plumbing",INV-1,2026-10-01,123456');
    expect(lines[2]).toBe(`row,"Ace, Plumbing","'=SUM(A1)",,-500`); // negative cents stay numbers; formula text is not run
    expect(lines[3]).toBe('total,"Ace, Plumbing",Supplier total,,122956');
    expect(lines[4]).toBe('grand_total,,Grand total,,122956');
    expect(lines).toHaveLength(5);
  });

  it('renders a PDF with the scheme, the report, the rows, the totals and the notes', () => {
    const pdf = reportPdf(report);
    const text = pdf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    for (const s of ['Harbour View SP 100', 'CREDITORS AGED', 'asAt: 2026-11-28', 'INV-1 | 2026-10-01 | AUD 1,234.56', 'Ace, Plumbing total: Supplier total | - | AUD 1,229.56', '(none)', 'Grand total: Grand total | - | AUD 1,229.56', 'Note: Amounts include GST.']) {
      expect(text).toContain(s.replace(/\(/g, '\\(').replace(/\)/g, '\\)'));
    }
    expect(text).not.toContain('unused');
  });
});
