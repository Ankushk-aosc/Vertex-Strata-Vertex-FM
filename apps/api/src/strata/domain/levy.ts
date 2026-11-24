import { addMonths } from '@vertex/domain-kit';

/**
 * Levy apportionment (docs/03-strata/LEVY_ENGINE.md, BR-ST-03 ⚖). Budget-driven levies are CONFIRMED (EV-020);
 * the formula is UNKNOWN (U-20), so this is the PROPOSED, configurable default pending decision D-01:
 *  - per fund and instalment: I_i = floor(T / n), and the remainder T − n·floor(T/n) goes to the last instalment;
 *  - per lot: floor(I_i × entitlement / E);
 *  - leftover cents go one at a time to lots by descending fractional part, ties to the lowest lot number.
 * Invariant (FIN-01): the items of a fund sum to its target exactly.
 */

export type LevyFrequency = 'monthly' | 'quarterly' | 'half_yearly' | 'annual';

export interface LotEntitlement {
  lotId: string;
  lotNumber: number;
  entitlement: number;
}

export interface ScheduleItem {
  lotId: string;
  instalment: number;
  dueDate: string;
  amountCents: number;
}

const PER_YEAR: Record<LevyFrequency, number> = { monthly: 12, quarterly: 4, half_yearly: 2, annual: 1 };

export const instalmentsPerYear = (f: LevyFrequency) => PER_YEAR[f];

/** Due dates: first_due + (i − 1) × period. */
export function instalmentDueDates(firstDueDate: string, frequency: LevyFrequency): string[] {
  const n = PER_YEAR[frequency];
  return Array.from({ length: n }, (_, i) => addMonths(firstDueDate, (i * 12) / n));
}

/** Splits one instalment amount across lots by entitlement with the largest-remainder rule. */
export function apportionInstalment(amountCents: number, lots: readonly LotEntitlement[]): Map<string, number> {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) throw new RangeError('amount must be a non-negative integer number of cents');
  if (lots.length === 0) throw new RangeError('at least one lot is required');
  const total = lots.reduce((s, l) => {
    if (!Number.isSafeInteger(l.entitlement) || l.entitlement <= 0) throw new RangeError(`lot ${l.lotNumber}: entitlement must be a positive integer`);
    return s + BigInt(l.entitlement);
  }, 0n);
  const amount = BigInt(amountCents);
  const shares = lots.map((l) => {
    const exact = amount * BigInt(l.entitlement);
    return { lot: l, base: exact / total, frac: exact % total };
  });
  let leftover = amount - shares.reduce((s, x) => s + x.base, 0n);
  const order = [...shares].sort((a, b) => (b.frac > a.frac ? 1 : b.frac < a.frac ? -1 : a.lot.lotNumber - b.lot.lotNumber));
  for (const s of order) {
    if (leftover === 0n) break;
    s.base += 1n;
    leftover -= 1n;
  }
  return new Map(shares.map((s) => [s.lot.lotId, Number(s.base)]));
}

/** Generates a fund's levy schedule for a financial year. */
export function apportionLevy(input: {
  targetCents: number;
  frequency: LevyFrequency;
  firstDueDate: string;
  lots: readonly LotEntitlement[];
}): ScheduleItem[] {
  const { targetCents, frequency, firstDueDate, lots } = input;
  if (!Number.isSafeInteger(targetCents) || targetCents < 0) throw new RangeError('target must be a non-negative integer number of cents');
  const n = PER_YEAR[frequency];
  const base = Math.floor(targetCents / n);
  const dates = instalmentDueDates(firstDueDate, frequency);
  const items: ScheduleItem[] = [];
  for (let i = 1; i <= n; i++) {
    const instalment = i === n ? targetCents - base * (n - 1) : base;
    const split = apportionInstalment(instalment, lots);
    for (const lot of [...lots].sort((a, b) => a.lotNumber - b.lotNumber)) {
      items.push({ lotId: lot.lotId, instalment: i, dueDate: dates[i - 1]!, amountCents: split.get(lot.lotId)! });
    }
  }
  return items;
}
