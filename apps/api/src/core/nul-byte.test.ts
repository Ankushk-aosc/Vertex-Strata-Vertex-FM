/**
 * QA audit 2026-11-29: a contact named "a\u0000b" returned 500 INTERNAL (PostgreSQL text cannot hold U+0000, the
 * driver error fell through the problem filter). It must be a 422 that names the field, at any depth, and a database
 * "invalid character" error that slips past the pipe must still be a client error, never a 500.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from './errors';
import { toAppError } from './problem.filter';
import { ZodPipe, nulBytePaths } from './validation';

describe('NUL bytes in input', () => {
  const pipe = new ZodPipe(z.object({ firstName: z.string(), tags: z.array(z.string()).optional(), address: z.object({ line1: z.string() }).optional() }).strict());

  it('are refused by the validation pipe with 422 and the field path', () => {
    const fail = (body: unknown) => {
      try {
        pipe.transform(body);
      } catch (e) {
        return e as AppError;
      }
      throw new Error('expected a validation error');
    };
    const err = fail({ firstName: 'a\u0000b', tags: ['ok', 'x\u0000'], address: { line1: '\u0000' } });
    expect(err.status).toBe(422);
    expect(err.code).toBe('VALIDATION_FAILED');
    expect(err.errors?.map((e) => [e.path, e.code])).toEqual([['/firstName', 'INVALID_CHARACTER'], ['/tags/1', 'INVALID_CHARACTER'], ['/address/line1', 'INVALID_CHARACTER']]);
    expect(nulBytePaths({ firstName: 'a\u0000b', tags: ['ok', 'x\u0000'], address: { line1: '\u0000' } })).toEqual(['/firstName', '/tags/1', '/address/line1']);
  });

  it('let ordinary text, including other control characters and emoji, through unchanged', () => {
    expect(pipe.transform({ firstName: 'Zoë 🏠\tTab' })).toEqual({ firstName: 'Zoë 🏠\tTab' });
  });

  it('map a database "invalid character" error to 422, never 500', () => {
    for (const code of ['22P05', '22021']) {
      const e = toAppError(Object.assign(new Error('invalid byte sequence for encoding "UTF8": 0x00'), { severity: 'ERROR', code }));
      expect(e.status, code).toBe(422);
      expect(e.code).toBe('VALIDATION_FAILED');
    }
  });
});
