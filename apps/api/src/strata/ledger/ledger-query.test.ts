/** QA-D16 (probe QA-125): GET /strata/lots/{id}/ledger (and FM analytics) refuse `from` later than `to` with 422 on /to. */
import { describe, expect, it } from 'vitest';
import { analyticsQuery } from '../../fm/analytics/fm-analytics.controller';
import { AppError } from '../../core/errors';
import { ZodPipe } from '../../core/validation';
import { ledgerQuery } from './ledger.controller';

const errorsOf = (pipe: ZodPipe<unknown>, value: unknown) => {
  try {
    pipe.transform(value);
    return [];
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).errors ?? [];
  }
};

describe.each([
  ['lot ledger', new ZodPipe(ledgerQuery) as ZodPipe<unknown>],
  ['FM analytics', new ZodPipe(analyticsQuery) as ZodPipe<unknown>],
])('QA-D16: %s date window', (_name, pipe) => {
  it('refuses from later than to, naming /to', () => {
    expect(errorsOf(pipe, { from: '2026-12-01', to: '2026-01-01' })).toEqual([{ path: '/to', code: 'CUSTOM', message: 'from must not be after to' }]);
  });
  it('accepts an equal day, an ordered window and open ends', () => {
    for (const q of [{ from: '2026-01-01', to: '2026-01-01' }, { from: '2026-01-01', to: '2026-12-31' }, { from: '2026-01-01' }, { to: '2026-01-01' }, {}]) expect(errorsOf(pipe, q), JSON.stringify(q)).toEqual([]);
  });
});
