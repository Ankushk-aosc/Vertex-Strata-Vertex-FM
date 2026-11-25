import { describe, expect, it } from 'vitest';
import { renderTextPdf } from './pdf';

describe('renderTextPdf', () => {
  it('renders a valid %PDF-1.4 document with xref and EOF', () => {
    const buf = renderTextPdf('Aged Debtors', ['Scheme: Harbour View', 'Grand Total: $500.00']);
    const text = buf.toString('utf8');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('Aged Debtors - Page 1 of 1');
    expect(text).toContain('Grand Total: $500.00');
    expect(text).toContain('xref\n');
    expect(text.endsWith('%%EOF\n')).toBe(true);
  });
});
