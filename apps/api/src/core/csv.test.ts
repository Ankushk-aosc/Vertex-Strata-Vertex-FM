/**
 * QA-337 (APISEC-25, CSV formula injection): text a user typed must never reach a spreadsheet as a formula. Before the
 * fix the aged-debtors CSV and the FM CAPEX plan export wrote owner names, unit labels and asset codes as typed, so a
 * contact named =HYPERLINK("http://evil","Pay here") became a live link in Excel.
 */
import { describe, expect, it } from 'vitest';
import { StrataReportsService } from '../strata/reports/strata-reports.service';
import { csvCell, csvQuoted, csvRow } from './csv';

const FORMULAS = ['=HYPERLINK("http://evil.example","Pay here")', '+1+1', '-2+3', '@SUM(A1:A2)', '\t=1', '\r=1'];

describe('csvCell / csvQuoted (QA-337)', () => {
  it.each(FORMULAS)('neutralises %j so it is text, not a formula', (f) => {
    for (const out of [csvCell(f), csvQuoted(f)]) {
      const unquoted = out.startsWith('"') ? out.slice(1, -1).replace(/""/g, '"') : out;
      expect(unquoted.startsWith("'"), out).toBe(true);
    }
  });
  it('leaves numbers (negative cents included) and plain text alone', () => {
    expect(csvRow([-1500, 0, 42, 'Unit 1', null, undefined])).toBe('-1500,0,42,Unit 1,,');
  });
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('Smith, J')).toBe('"Smith, J"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvQuoted(null)).toBe('""');
  });
});

describe('aged-debtors CSV (QA-337 regression)', () => {
  it('writes a formula-looking owner name, unit and building as text, keeping the column layout', () => {
    const svc = Object.create(StrataReportsService.prototype) as StrataReportsService;
    const row = { chargeGroup: 'Levy', buildingName: '=cmd|"/c calc"!A1', floorLabel: null, lotNumber: '1', unitLabel: '+SUM(1)', ownerName: '=HYPERLINK("http://evil.example","Pay here")', debtorLevel: 'L1', days1to30: 100, days31to60: 0, days61to90: 0, days91plus: 0, totalCents: 100 };
    const csv = svc.agedDebtorsCsv({ levyRows: [row], sundryRows: [] } as never);
    const line = csv.split('\n')[1]!;
    expect(line).toBe(`Levy,"'=cmd|""/c calc""!A1","",1,"'+SUM(1)","'=HYPERLINK(""http://evil.example"",""Pay here"")",L1,100,0,0,0,100`);
    // No cell starts with a formula character.
    expect(line.split(',').some((c) => /^"?[=+@]/.test(c))).toBe(false);
  });
});
