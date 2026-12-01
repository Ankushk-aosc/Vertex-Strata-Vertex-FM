import { type Asset } from '../types/fm';

export const DEFAULT_USEFUL_LIFE_YEARS: Record<Asset['type'], number> = {
  HVAC: 15,
  Lift: 25,
  'Fire Safety': 15,
  Electrical: 20,
  Plumbing: 15,
  Security: 10,
};

const CONDITION_SCORE: Record<Asset['condition'], number> = {
  excellent: 1,
  good: 2,
  fair: 3,
  poor: 4,
  critical: 5,
};

const CONDITION_FACTOR: Record<number, number> = {
  1: 1.2,
  2: 1.0,
  3: 0.8,
  4: 0.6,
  5: 0.4,
};

const CRITICALITY_SCORE: Record<Asset['criticality'], number> = {
  low: 1,
  medium: 2,
  high: 4,
  critical: 5,
};

export interface GeneratedLifecycleLine {
  id: string;
  year: number;
  propertyId: string;
  propertyName: string;
  assetId: string;
  asset: string;
  category: string;
  action: 'replace' | 'refurbish';
  baseCostCents: number;
  escalatedCostCents: number;
  priority: 'mandatory' | 'recommended' | 'optional';
  priorityScore: number;
}

/**
 * Implements docs/03-fm/ASSET_LIFECYCLE.md 10-year lifecycle formula:
 * base_remaining = max(0, install_year + useful_life - plan_start_year)
 * adj_remaining = round(base_remaining * condition_factor)
 * replacement_year = plan_start_year + adj_remaining
 * cost_in_year(y) = replacement_cost * (1 + escalation)^(y - plan_start_year)
 */
export function generateTenYearLifecyclePlan(
  assets: Asset[],
  escalationPct: number,
  planStartYear = 2026
): GeneratedLifecycleLine[] {
  const horizonEnd = planStartYear + 10;
  const escalationRate = escalationPct / 100;
  const lines: GeneratedLifecycleLine[] = [];

  for (const asset of assets) {
    const installYear = new Date(asset.installDate).getFullYear() || planStartYear - 5;
    const usefulLife = DEFAULT_USEFUL_LIFE_YEARS[asset.type] ?? 15;
    const baseRemaining = Math.max(0, installYear + usefulLife - planStartYear);
    const condScore = CONDITION_SCORE[asset.condition] ?? 3;
    const adjRemaining = Math.round(baseRemaining * (CONDITION_FACTOR[condScore] ?? 0.8));
    let replacementYear = planStartYear + adjRemaining;

    // Clamp overdue assets to first plan year
    if (replacementYear < planStartYear) replacementYear = planStartYear;

    if (replacementYear <= horizonEnd) {
      const yearsAhead = replacementYear - planStartYear;
      const escalatedCostCents = Math.round(
        asset.replacementCostCents * Math.pow(1 + escalationRate, yearsAhead)
      );
      const critScore = CRITICALITY_SCORE[asset.criticality] ?? 2;
      const clampedRem = Math.min(5, Math.max(0, adjRemaining));
      const priorityScore = critScore * (6 - clampedRem);

      const priority: GeneratedLifecycleLine['priority'] =
        priorityScore >= 15 || asset.criticality === 'critical'
          ? 'mandatory'
          : priorityScore >= 8
            ? 'recommended'
            : 'optional';

      lines.push({
        id: `apl-${asset.id}-${replacementYear}`,
        year: replacementYear,
        propertyId: asset.propertyId,
        propertyName: asset.propertyName,
        assetId: asset.id,
        asset: `${asset.code} — ${asset.name}`,
        category: asset.type,
        action: asset.condition === 'fair' ? 'refurbish' : 'replace',
        baseCostCents: asset.replacementCostCents,
        escalatedCostCents,
        priority,
        priorityScore,
      });
    }
  }

  return lines.sort((a, b) => a.year - b.year || b.priorityScore - a.priorityScore);
}

/**
 * Computes SLA due timestamp by adding business minutes within operating hours.
 */
export function calculateBusinessDueTimestamp(
  createdAt: Date,
  targetMinutes: number,
  startHour = 8,
  endHour = 18
): Date {
  const result = new Date(createdAt.getTime());
  let remaining = Math.max(0, targetMinutes);

  while (remaining > 0) {
    const day = result.getDay();
    if (day === 0 || day === 6) {
      result.setDate(result.getDate() + 1);
      result.setHours(startHour, 0, 0, 0);
      continue;
    }
    const hour = result.getHours();
    if (hour < startHour) {
      result.setHours(startHour, 0, 0, 0);
    } else if (hour >= endHour) {
      result.setDate(result.getDate() + 1);
      result.setHours(startHour, 0, 0, 0);
      continue;
    }
    const minsLeftToday = (endHour - result.getHours()) * 60 - result.getMinutes();
    const step = Math.min(remaining, Math.max(1, minsLeftToday));
    result.setMinutes(result.getMinutes() + step);
    remaining -= step;
  }

  return result;
}
