/**
 * Processing statuses and state transitions for FX-12 invoice lifecycle.
 * Follows approved business workflow and prevents invalid transitions.
 */
import { AppError } from '../../core/errors';

export const PROCESSING_STATUSES = [
  'UPLOADED',
  'PROCESSING',
  'EXTRACTED',
  'REVIEW_REQUIRED',
  'VALIDATION_FAILED',
  'CONFIRMED',
  'POSTED',
  'FAILED',
] as const;

export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const VALID_STATUS_TRANSITIONS: Record<ProcessingStatus, readonly ProcessingStatus[]> = {
  UPLOADED: ['PROCESSING', 'FAILED'],
  PROCESSING: ['EXTRACTED', 'REVIEW_REQUIRED', 'VALIDATION_FAILED', 'FAILED'],
  EXTRACTED: ['CONFIRMED', 'REVIEW_REQUIRED', 'FAILED'],
  REVIEW_REQUIRED: ['CONFIRMED', 'FAILED'],
  VALIDATION_FAILED: ['CONFIRMED', 'REVIEW_REQUIRED', 'FAILED'],
  CONFIRMED: ['POSTED', 'FAILED'],
  POSTED: [],
  FAILED: ['PROCESSING'],
};

export function canTransition(from: ProcessingStatus, to: ProcessingStatus): boolean {
  if (from === to) return true;
  const allowed = VALID_STATUS_TRANSITIONS[from];
  return allowed ? allowed.includes(to) : false;
}

export function assertValidTransition(from: ProcessingStatus, to: ProcessingStatus): void {
  if (!canTransition(from, to)) {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', {
      detail: `Cannot transition invoice processing status from ${from} to ${to}`,
    });
  }
}
