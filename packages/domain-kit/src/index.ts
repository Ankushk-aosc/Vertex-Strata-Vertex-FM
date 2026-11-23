/**
 * @vertex/domain-kit — shared pure domain helpers.
 *
 * Provides money, business-time/SLA calculation, RRULE preventive maintenance scheduling,
 * 10-year asset lifecycle modeling, and Work Order state machine guards (VX-040).
 */

export type Cents = number & { readonly __brand: 'Cents' };

/** Converts an integer to Cents, rejecting fractions and unsafe integers. */
export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Money must be a safe integer number of cents, got ${value}`);
  }
  return value as Cents;
}

export * from './business-time.js';
export * from './rrule.js';
export * from './lifecycle.js';
export * from './work-order-state-machine.js';
