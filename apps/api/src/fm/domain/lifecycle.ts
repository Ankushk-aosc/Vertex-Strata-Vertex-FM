/**
 * 10-year lifecycle formula (docs/03-fm/ASSET_LIFECYCLE.md, BR-FM-12). PROPOSED: the method is UNKNOWN (U-27, D-11).
 * Conflict flagged for D-11: WF-22 says "cond 5 → −50% remaining life"; BR-FM-12 and ASSET_LIFECYCLE.md give 0.4
 * (−60%). This follows the formula document (0.4).
 */
import { divRoundHalfUp } from '@vertex/domain-kit';

export type Condition = 1 | 2 | 3 | 4 | 5;
/** Factors in tenths, so the arithmetic is exact. */
const FACTOR_TENTHS: Record<Condition, number> = { 1: 12, 2: 10, 3: 8, 4: 6, 5: 4 };
export const CONDITION_FACTOR: Record<Condition, number> = { 1: 1.2, 2: 1.0, 3: 0.8, 4: 0.6, 5: 0.4 };
export const PLAN_HORIZON_YEARS = 10;

export interface LifecycleAsset {
  assetId: string;
  installYear: number;
  usefulLifeYears: number;
  condition: Condition;
  criticality: 1 | 2 | 3 | 4 | 5;
  replacementCostCents: number;
}

/** round(max(0, install_year + useful_life − plan_start_year) × condition_factor), half-up. */
export function adjustedRemainingLife(a: LifecycleAsset, planStartYear: number): number {
  const base = Math.max(0, a.installYear + a.usefulLifeYears - planStartYear);
  return Number(divRoundHalfUp(BigInt(base * FACTOR_TENTHS[a.condition]), 10n));
}

/** replacement_cost × (1 + escalation)^years in whole cents, half-up. Escalation in basis points (300 = 3 %). */
export function escalatedCost(costCents: number, escalationBasisPoints: number, years: number): number {
  let num = BigInt(costCents);
  let den = 1n;
  for (let i = 0; i < years; i++) {
    num *= BigInt(10_000 + escalationBasisPoints);
    den *= 10_000n;
  }
  return Number(divRoundHalfUp(num, den));
}

export interface AssetPlanLine {
  assetId: string;
  year: number;
  action: 'replace';
  costCents: number;
  priority: number;
}

/**
 * Lines for replacements within the horizon [start, start + 9]; replaced assets recur after useful_life.
 * priority = criticality × (6 − adj_remaining_clamped); the clamp range 0..5 is an assumption (not stated), flagged.
 * Only `replace` lines are produced: when to `refurbish` is not specified in the docs.
 */
export function planLines(assets: readonly LifecycleAsset[], planStartYear: number, escalationBasisPoints: number): AssetPlanLine[] {
  const lastYear = planStartYear + PLAN_HORIZON_YEARS - 1;
  const lines: AssetPlanLine[] = [];
  for (const a of assets) {
    const adj = adjustedRemainingLife(a, planStartYear);
    const priority = a.criticality * (6 - Math.min(5, Math.max(0, adj)));
    for (let year = planStartYear + adj; year <= lastYear; year += Math.max(1, a.usefulLifeYears)) {
      lines.push({ assetId: a.assetId, year, action: 'replace', costCents: escalatedCost(a.replacementCostCents, escalationBasisPoints, year - planStartYear), priority });
    }
  }
  return lines.sort((x, y) => x.year - y.year || y.priority - x.priority || x.assetId.localeCompare(y.assetId));
}
