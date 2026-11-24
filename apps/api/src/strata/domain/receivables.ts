import { daysBetween, divRoundHalfUp, luhnCheckDigit, luhnValid } from '@vertex/domain-kit';

/**
 * Receivables calculations (VX-020). All amounts are integer cents.
 * Sources: docs/03-strata/LEVY_ENGINE.md (CRN, penalties), docs/03-strata/ARREARS_AND_DEBT_RECOVERY.md (ageing),
 * docs/02-requirements/BUSINESS_RULES.md (BR-ST-05, 06, 07, 09). Rules marked ⚖ are PROPOSED defaults pending D-02/D-03.
 */

// ---------------------------------------------------------------- CRN
export const CRN_LOT_DIGITS = 4;

/**
 * Payment reference (CRN) = scheme number digits + lot number padded + Luhn check digit (LEVY_ENGINE.md, PROPOSED).
 * The padding width is not specified in the docs; 4 digits is a POC choice (supports lots up to 9999).
 */
export function crn(schemeNumber: string, lotNumber: number): string {
  const scheme = schemeNumber.replace(/\D/g, '');
  if (!scheme) throw new RangeError('scheme number has no digits');
  if (!Number.isInteger(lotNumber) || lotNumber < 1 || lotNumber >= 10 ** CRN_LOT_DIGITS) throw new RangeError('lot number out of range for the CRN');
  const body = scheme + String(lotNumber).padStart(CRN_LOT_DIGITS, '0');
  return body + luhnCheckDigit(body);
}

export const isValidCrn = (value: string) => luhnValid(value.replace(/\s/g, ''));

// ---------------------------------------------------------------- Ageing (BR-ST-07, OBSERVED EV-028)
export interface OpenCharge {
  dueDate: string;
  outstandingCents: number;
}

export interface AgedBalance {
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days91plus: number;
  totalOverdue: number;
}

/** Ages outstanding amounts from their due date. Not-yet-due amounts (0 days or fewer) are excluded. */
export function ageCharges(charges: readonly OpenCharge[], asAt: string): AgedBalance {
  const out: AgedBalance = { days1to30: 0, days31to60: 0, days61to90: 0, days91plus: 0, totalOverdue: 0 };
  for (const c of charges) {
    const days = daysBetween(c.dueDate, asAt);
    if (days < 1 || c.outstandingCents <= 0) continue;
    if (days <= 30) out.days1to30 += c.outstandingCents;
    else if (days <= 60) out.days31to60 += c.outstandingCents;
    else if (days <= 90) out.days61to90 += c.outstandingCents;
    else out.days91plus += c.outstandingCents;
    out.totalOverdue += c.outstandingCents;
  }
  return out;
}

// ---------------------------------------------------------------- Allocation (BR-ST-05 ⚖, BR-ST-06)
/** Charge kinds in allocation priority within one due date (BR-ST-05). */
export type ChargeKind = 'levy_admin' | 'levy_capital_works' | 'sundry' | 'fee' | 'penalty';

/**
 * BR-ST-05 orders levy admin, levy capital works, sundry, penalty last. It does not mention fees;
 * the POC places fees after sundry and before penalty (flagged for decision D-03).
 */
const KIND_ORDER: Record<ChargeKind, number> = { levy_admin: 0, levy_capital_works: 1, sundry: 2, fee: 3, penalty: 4 };

export interface AllocatableCharge {
  chargeId: string;
  dueDate: string;
  kind: ChargeKind;
  outstandingCents: number;
}

export interface Allocation {
  chargeId: string;
  amountCents: number;
}

/** Oldest due date first; within a date by kind; ties by charge id. Any remainder becomes lot credit (BR-ST-06). */
export function allocatePayment(paymentCents: number, charges: readonly AllocatableCharge[]): { allocations: Allocation[]; creditCents: number } {
  if (!Number.isSafeInteger(paymentCents) || paymentCents <= 0) throw new RangeError('payment must be a positive integer number of cents');
  const ordered = [...charges]
    .filter((c) => c.outstandingCents > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.chargeId.localeCompare(b.chargeId));
  let left = paymentCents;
  const allocations: Allocation[] = [];
  for (const c of ordered) {
    if (left === 0) break;
    const amount = Math.min(left, c.outstandingCents);
    allocations.push({ chargeId: c.chargeId, amountCents: amount });
    left -= amount;
  }
  return { allocations, creditCents: left };
}

// ---------------------------------------------------------------- Penalty (BR-ST-09 ⚖)
export interface PenaltyPolicy {
  /** Annual simple-interest rate in basis points (default 10.00% = 1000). */
  rateBasisPoints: number;
  /** Days after the due date before interest accrues (default 0). */
  graceDays: number;
  /** Penalties below this are not charged (default 100 c). */
  minCents: number;
}

export const DEFAULT_PENALTY_POLICY: PenaltyPolicy = { rateBasisPoints: 1000, graceDays: 0, minCents: 100 };

/**
 * Penalty for one overdue levy charge for one calendar month (posted on the 1st for the prior month):
 * round_half_up(principal × rate × days_overdue_in_month / 365), where days count from max(month start, due + grace + 1)
 * to month end inclusive. Returns 0 below minCents.
 */
export function monthlyPenalty(input: {
  principalOutstandingCents: number;
  dueDate: string;
  monthStart: string;
  monthEnd: string;
  policy?: PenaltyPolicy;
}): number {
  const policy = input.policy ?? DEFAULT_PENALTY_POLICY;
  if (input.principalOutstandingCents <= 0) return 0;
  const accrualStartOffset = daysBetween(input.monthStart, input.dueDate) + policy.graceDays + 1; // first accruing day, relative to monthStart
  const firstDay = Math.max(0, accrualStartOffset);
  const lastDay = daysBetween(input.monthStart, input.monthEnd);
  const days = lastDay - firstDay + 1;
  if (days <= 0) return 0;
  const amount = divRoundHalfUp(BigInt(input.principalOutstandingCents) * BigInt(policy.rateBasisPoints) * BigInt(days), 10_000n * 365n);
  return amount < BigInt(policy.minCents) ? 0 : Number(amount);
}
