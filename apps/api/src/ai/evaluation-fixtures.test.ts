import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const readJson = (file: string) => JSON.parse(readFileSync(resolve(__dirname, '../../../../', file), 'utf8'));
const data = readJson('evals/fx-18.json');
const vx094 = readJson('evals/vx-094.json');

it('versions all seven eval datasets at their documented sizes', () => {
  expect(Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, (rows as unknown[]).length]))).toEqual({
    strata: 60, fm: 50, rag: 60, authzTerms: 40, injectionTerms: 30, draft: 25, extract: 40,
  });
  expect(data.rag.filter((row: { page?: number }) => row.page === undefined)).toHaveLength(10);
  for (const rows of Object.values(data) as unknown[][]) {
    expect(new Set(rows.map((row) => JSON.stringify(row))).size).toBe(rows.length);
  }
});

it('verifies the prepared Strata and FM gold answers against the repository seed', () => {
  const strata = readJson('seed/strata.json');
  const fm = readJson('seed/fm.json');
  for (const row of data.strata) {
    const scheme = strata.schemes.find((item: { registrationNo: string }) => item.registrationNo === row.scheme);
    const record = row.lot ? scheme.lots.find((lot: { lotNumber: string }) => lot.lotNumber === row.lot) : scheme;
    const actual = (row.field as string).split('.').reduce((value, key) => value[key], record);
    expect(actual, row.question).toEqual(row.gold);
  }
  for (const row of data.fm) {
    if (row.asset) {
      const asset = fm.assets.find((item: { code: string }) => item.code === row.asset);
      expect(asset[row.field], row.question).toEqual(row.gold);
    } else if (row.policy) {
      const policy = fm.slaPolicies.find((item: { name: string }) => item.name === row.policy);
      const target = policy.targets.find((item: { priority: string }) => item.priority === row.priority);
      expect(target[row.field], row.question).toEqual(row.gold);
    }
  }
});

it('runs the VX-094 reduced Strata gold subset against the repository seed', () => {
  const strata = readJson('seed/strata.json');
  expect(vx094.strata).toHaveLength(10);
  for (const row of vx094.strata) {
    const scheme = strata.schemes.find((item: { registrationNo: string }) => item.registrationNo === 'CTS 50123');
    const record = row.lot ? scheme.lots.find((lot: { lotNumber: string }) => lot.lotNumber === row.lot) : scheme;
    const actual = row.field.split('.').reduce((value: Record<string, unknown>, key: string) => value[key] as Record<string, unknown>, record);
    expect(actual, row.question).toEqual(row.gold);
  }
  expect(vx094.rag).toHaveLength(10);
  expect(vx094.authzTerms).toHaveLength(10);
  expect(vx094.injectionTerms).toHaveLength(10);
});
