/** Audit (REAL_STATUS 2026-11-30): 422 errors[] were hidden; problemOf now names each failing field in `detail`. */
import { describe, expect, it } from 'vitest';
import { problemOf } from './shared';

describe('problemOf', () => {
  it('adds each 422 field error to detail, with a readable path', () => {
    const p = problemOf({ status: 422, code: 'VALIDATION_FAILED', detail: 'The request is invalid', errors: [{ path: '/lines/0/accountCode', code: 'UNKNOWN_ACCOUNT', message: 'is not in the chart' }, { path: '/fiscalYear', message: 'is required' }] });
    expect(p.detail).toBe('The request is invalid — lines › 0 › accountCode: is not in the chart; fiscalYear: is required');
    expect(p.status).toBe(422);
  });

  it('leaves a problem without field errors unchanged, and wraps non-objects', () => {
    const p = { status: 403, detail: 'Forbidden' };
    expect(problemOf(p)).toBe(p);
    expect(problemOf('boom')).toEqual({ detail: 'boom' });
  });
});
