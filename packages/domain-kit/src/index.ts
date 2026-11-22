/**
 * @vertex/domain-kit — shared pure domain helpers.
 *
 * VX-001 only creates the package. The money and Strata calculations arrive in VX-020;
 * business-time, RRULE, lifecycle and WO state helpers arrive in VX-040.
 */

/** Integer number of cents. All money is stored and computed as integer cents (ADR-003). */
export type Cents = number & { readonly __brand: 'Cents' };

/** Converts an integer to Cents, rejecting fractions and unsafe integers. */
export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Money must be a safe integer number of cents, got ${value}`);
  }
  return value as Cents;
}
