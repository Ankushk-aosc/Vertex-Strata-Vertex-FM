/**
 * QA-D17: error codes as documented (VALIDATION.md, OPENAPI), not the library's names.
 *  - an unknown property is UNKNOWN_FIELD at its own path, one error per property (was UNRECOGNIZED_KEYS on the parent);
 *  - an incomplete required checklist on completion is CHECKLIST_INCOMPLETE (was VALIDATION_FAILED), still 422.
 * Voting for a lot the caller does not hold (403 NOT_ELIGIBLE) is covered by test/db/strata-meetings.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { transitionWorkOrder } from '../fm/domain/work-order';
import { AppError } from './errors';
import { ZodPipe } from './validation';

describe('QA-D17: documented error codes', () => {
  it('unknown properties are UNKNOWN_FIELD at their own paths, nested ones too', () => {
    const pipe = new ZodPipe(z.object({ name: z.string(), address: z.object({ city: z.string() }).strict() }).strict());
    let err: AppError | undefined;
    try {
      pipe.transform({ name: 'a', admin: true, 'we/ird': 1, address: { city: 'x', zip: '1' } });
    } catch (e) {
      err = e as AppError;
    }
    expect(err?.code).toBe('VALIDATION_FAILED');
    expect(err?.errors).toEqual(
      expect.arrayContaining([
        { path: '/admin', code: 'UNKNOWN_FIELD', message: 'is not a known field' },
        { path: '/we~1ird', code: 'UNKNOWN_FIELD', message: 'is not a known field' },
        { path: '/address/zip', code: 'UNKNOWN_FIELD', message: 'is not a known field' },
      ]),
    );
    expect(err?.errors?.some((e) => e.code === 'UNRECOGNIZED_KEYS')).toBe(false);
  });

  it('completing with required checklist items not done is 422 CHECKLIST_INCOMPLETE', () => {
    const tech = { userId: 'u-tech', roles: ['technician'] };
    let err: AppError | undefined;
    try {
      transitionWorkOrder('in_progress', 'completed', { actor: tech, assignee: { kind: 'technician', userId: 'u-tech' }, requiredChecklistItemsDone: false, timeEntryMinutes: 10 });
    } catch (e) {
      err = e as AppError;
    }
    expect(err).toBeInstanceOf(AppError);
    expect([err?.status, err?.code]).toEqual([422, 'CHECKLIST_INCOMPLETE']);
  });
});
