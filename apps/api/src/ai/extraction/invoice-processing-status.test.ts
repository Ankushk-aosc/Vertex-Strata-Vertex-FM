import { describe, expect, it } from 'vitest';
import {
  PROCESSING_STATUSES,
  assertValidTransition,
  canTransition,
} from './invoice-processing-status';

describe('FX-12 Invoice Processing Status Transitions', () => {
  it('contains all required lifecycle processing statuses', () => {
    expect(PROCESSING_STATUSES).toEqual([
      'UPLOADED',
      'PROCESSING',
      'EXTRACTED',
      'REVIEW_REQUIRED',
      'VALIDATION_FAILED',
      'CONFIRMED',
      'POSTED',
      'FAILED',
    ]);
  });

  it('permits identical transition as no-op', () => {
    for (const status of PROCESSING_STATUSES) {
      expect(canTransition(status, status)).toBe(true);
      expect(() => assertValidTransition(status, status)).not.toThrow();
    }
  });

  it('permits valid lifecycle forward transitions', () => {
    // Normal happy path: UPLOADED -> PROCESSING -> EXTRACTED -> CONFIRMED -> POSTED
    expect(canTransition('UPLOADED', 'PROCESSING')).toBe(true);
    expect(canTransition('PROCESSING', 'EXTRACTED')).toBe(true);
    expect(canTransition('EXTRACTED', 'CONFIRMED')).toBe(true);
    expect(canTransition('CONFIRMED', 'POSTED')).toBe(true);

    // Review & warning paths
    expect(canTransition('PROCESSING', 'REVIEW_REQUIRED')).toBe(true);
    expect(canTransition('REVIEW_REQUIRED', 'CONFIRMED')).toBe(true);

    // Validation failure & correction paths
    expect(canTransition('PROCESSING', 'VALIDATION_FAILED')).toBe(true);
    expect(canTransition('VALIDATION_FAILED', 'CONFIRMED')).toBe(true);
    expect(canTransition('VALIDATION_FAILED', 'REVIEW_REQUIRED')).toBe(true);

    // Failure & retry paths
    expect(canTransition('UPLOADED', 'FAILED')).toBe(true);
    expect(canTransition('PROCESSING', 'FAILED')).toBe(true);
    expect(canTransition('EXTRACTED', 'FAILED')).toBe(true);
    expect(canTransition('FAILED', 'PROCESSING')).toBe(true);
  });

  it('rejects invalid state transitions with AppError(409)', () => {
    // Cannot skip straight from UPLOADED to POSTED
    expect(canTransition('UPLOADED', 'POSTED')).toBe(false);
    expect(() => assertValidTransition('UPLOADED', 'POSTED')).toThrowError(/Cannot transition invoice processing status from UPLOADED to POSTED/);

    // Cannot transition from POSTED back to anything (POSTED is terminal)
    expect(canTransition('POSTED', 'UPLOADED')).toBe(false);
    expect(canTransition('POSTED', 'PROCESSING')).toBe(false);
    expect(canTransition('POSTED', 'CONFIRMED')).toBe(false);
    expect(() => assertValidTransition('POSTED', 'CONFIRMED')).toThrowError(/Cannot transition/);

    // Cannot jump from EXTRACTED straight to POSTED without human confirmation
    expect(canTransition('EXTRACTED', 'POSTED')).toBe(false);
    expect(() => assertValidTransition('EXTRACTED', 'POSTED')).toThrowError(/Cannot transition/);

    // Cannot jump backwards from CONFIRMED to PROCESSING
    expect(canTransition('CONFIRMED', 'PROCESSING')).toBe(false);
  });
});
