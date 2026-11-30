/** QA-D14 (probes QA-91, QA-92): GET /search q is 2..100 characters as in OPENAPI (was 1..200). */
import { describe, expect, it } from 'vitest';
import { AppError } from '../../core/errors';
import { ZodPipe } from '../../core/validation';
import { searchQuerySchema } from './search.controller';

const pipe = new ZodPipe(searchQuerySchema);
const fieldOf = (q: string) => {
  try {
    pipe.transform({ q });
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).errors?.[0]?.path ?? null;
  }
};

describe('QA-D14: search q length', () => {
  it('refuses 0, 1 and 101 characters (after trimming) with 422 on /q', () => {
    for (const q of ['', 'a', '  a  ', 'b'.repeat(101)]) expect(fieldOf(q), JSON.stringify(q)).toBe('/q');
  });

  it('accepts 2 and 100 characters, trimmed', () => {
    for (const q of ['ab', 'c'.repeat(100), '  Harbourview  ']) expect(fieldOf(q), q).toBeNull();
    expect(pipe.transform({ q: '  Harbourview  ' }).q).toBe('Harbourview');
  });
});
