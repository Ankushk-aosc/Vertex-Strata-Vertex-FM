/**
 * @vertex/domain-kit — shared pure domain helpers: money (VX-020), calendar dates (VX-020), business time,
 * RRULE and state machines (VX-040). No I/O, no clock: callers pass every input.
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

/** a / b rounded half-up (away from zero for .5), exact for integers via BigInt. b must be > 0. */
export function divRoundHalfUp(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new RangeError('divisor must be positive');
  const neg = a < 0n;
  const abs = neg ? -a : a;
  const q = (abs * 2n + b) / (2n * b);
  return neg ? -q : q;
}

/** Luhn (mod 10) check digit for a string of digits. */
export function luhnCheckDigit(digits: string): number {
  if (!/^\d+$/.test(digits)) throw new RangeError('Luhn input must be digits');
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

export const luhnValid = (digitsWithCheck: string) =>
  /^\d{2,}$/.test(digitsWithCheck) && luhnCheckDigit(digitsWithCheck.slice(0, -1)) === Number(digitsWithCheck.at(-1));

// ---- Calendar dates as ISO strings (YYYY-MM-DD), no time zone: due dates are calendar dates. ----

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(d: string): Date {
  const m = DATE.exec(d);
  if (!m) throw new RangeError(`not an ISO date: ${d}`);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (dt.toISOString().slice(0, 10) !== d) throw new RangeError(`invalid date: ${d}`);
  return dt;
}

export const formatIsoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Whole days from `from` to `to` (positive when `to` is later). */
export const daysBetween = (from: string, to: string) => Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / 86_400_000);

export function addDays(d: string, days: number): string {
  const dt = parseIsoDate(d);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatIsoDate(dt);
}

/** Adds calendar months, clamping to the month's last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(d: string, months: number): string {
  const dt = parseIsoDate(d);
  const day = dt.getUTCDate();
  const target = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return formatIsoDate(target);
}

export * from './business-time';
export * from './recurrence';
export * from './state-machine';
