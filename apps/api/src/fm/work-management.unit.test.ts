import { calculateAdjustedSlaTarget, calculateSlaTarget, validateWorkOrderTransition } from '@vertex/domain-kit';
import { describe, expect, it } from 'vitest';

describe('Work Order Lifecycle & SLA Operations (VX-043 / FT-FM-06, FT-FM-10)', () => {
  it('calculates SLA targets for P1 through P4', () => {
    const now = new Date('2026-11-23T00:00:00.000Z');
    const p1 = calculateSlaTarget(now, 'P1');
    expect(p1.responseDue.getTime()).toBe(now.getTime() + 2 * 3600 * 1000);
    expect(p1.resolutionDue.getTime()).toBe(now.getTime() + 4 * 3600 * 1000);

    const p3 = calculateSlaTarget(now, 'P3');
    expect(p3.resolutionDue.getTime()).toBeGreaterThan(p3.responseDue.getTime());
  });

  it('FT-FM-10: Pauses SLA clock while on hold and extends due date', () => {
    const due = new Date('2026-11-25T17:00:00.000Z');
    const onHoldStart = new Date('2026-11-24T09:00:00.000Z');
    const onHoldResume = new Date('2026-11-24T12:00:00.000Z'); // 3 hours paused

    const adjusted = calculateAdjustedSlaTarget(due, onHoldStart, onHoldResume);
    expect(adjusted.getTime() - due.getTime()).toBe(3 * 3600 * 1000);
  });

  it('enforces SM-17 transition rules and guards', () => {
    // Valid: draft -> new
    expect(validateWorkOrderTransition('draft', 'new').allowed).toBe(true);

    // Invalid: draft -> completed
    const invalid = validateWorkOrderTransition('draft', 'completed');
    expect(invalid.allowed).toBe(false);
    expect(invalid.errorCode).toBe('INVALID_STATE_TRANSITION');

    // Assigned requires supplier
    expect(validateWorkOrderTransition('new', 'assigned').errorCode).toBe('SUPPLIER_REQUIRED');

    // In progress requires check in
    expect(validateWorkOrderTransition('accepted', 'in_progress').errorCode).toBe('CHECK_IN_REQUIRED');

    // Completed requires completion notes
    expect(validateWorkOrderTransition('in_progress', 'completed').errorCode).toBe('COMPLETION_NOTES_REQUIRED');
  });
});
