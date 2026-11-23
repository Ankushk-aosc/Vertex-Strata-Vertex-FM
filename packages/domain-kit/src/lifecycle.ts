/**
 * 10-Year Asset Lifecycle Renewal Formula (docs/03-fm/ASSET_LIFECYCLE.md, D-11).
 * Calculates adjusted remaining useful life based on condition ratings (1-5) and
 * projects cost with annual inflation/escalation over a 10-year planning horizon.
 */

export type ConditionRating = 1 | 2 | 3 | 4 | 5;

/**
 * Condition Multipliers (D-11):
 * 1 (Excellent): 1.2 (extends remaining life by 20%)
 * 2 (Good): 1.1 (extends remaining life by 10%)
 * 3 (Fair / Average): 1.0 (standard benchmark life)
 * 4 (Poor): 0.7 (accelerates replacement by 30%)
 * 5 (Critical / Failing): 0.4 (requires near-term replacement)
 */
export const CONDITION_FACTORS: Record<ConditionRating, number> = {
  1: 1.2,
  2: 1.1,
  3: 1.0,
  4: 0.7,
  5: 0.4,
};

export interface AssetLifecycleInput {
  assetId: string;
  installYear: number;
  usefulLifeYears: number;
  conditionRating: ConditionRating;
  replacementCostCents: number;
  planStartYear: number;
  annualEscalationRate?: number; // e.g. 0.025 for 2.5%
}

export interface YearlyExpenditure {
  year: number;
  costCents: number;
}

export interface TenYearForecast {
  assetId: string;
  baseRemainingYears: number;
  adjustedRemainingYears: number;
  replacementYear: number;
  isDueInHorizon: boolean;
  projectedCostCents: number;
  yearlyExpenditures: YearlyExpenditure[]; // 10 years
}

export function calculateAssetLifecycle(input: AssetLifecycleInput): TenYearForecast {
  const escalation = input.annualEscalationRate ?? 0.025; // 2.5% default annual escalation
  const conditionFactor = CONDITION_FACTORS[input.conditionRating] ?? 1.0;

  // 1. Calculate unadjusted base remaining years
  const baseRemaining = Math.max(0, input.installYear + input.usefulLifeYears - input.planStartYear);

  // 2. Adjust remaining years based on physical condition rating
  const adjustedRemaining = Math.round(baseRemaining * conditionFactor);

  // 3. Determine planned replacement year
  const replacementYear = input.planStartYear + adjustedRemaining;

  // 4. Calculate escalated replacement cost
  const yearsUntilReplacement = Math.max(0, replacementYear - input.planStartYear);
  const costMultiplier = Math.pow(1 + escalation, yearsUntilReplacement);
  const projectedCostCents = Math.round(input.replacementCostCents * costMultiplier);

  // 5. Build 10-year expenditure timeline
  const yearlyExpenditures: YearlyExpenditure[] = [];
  const isDueInHorizon = replacementYear >= input.planStartYear && replacementYear < input.planStartYear + 10;

  for (let i = 0; i < 10; i++) {
    const yr = input.planStartYear + i;
    const costForYear = yr === replacementYear ? projectedCostCents : 0;
    yearlyExpenditures.push({ year: yr, costCents: costForYear });
  }

  return {
    assetId: input.assetId,
    baseRemainingYears: baseRemaining,
    adjustedRemainingYears: adjustedRemaining,
    replacementYear,
    isDueInHorizon,
    projectedCostCents,
    yearlyExpenditures,
  };
}

/**
 * Aggregates individual 10-year asset forecasts into a portfolio-level CAPEX plan.
 */
export function aggregatePortfolioForecast(forecasts: TenYearForecast[]): {
  total10YearCostCents: number;
  annualTotals: YearlyExpenditure[];
} {
  const annualMap = new Map<number, number>();

  for (const f of forecasts) {
    for (const exp of f.yearlyExpenditures) {
      const cur = annualMap.get(exp.year) ?? 0;
      annualMap.set(exp.year, cur + exp.costCents);
    }
  }

  const annualTotals: YearlyExpenditure[] = Array.from(annualMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([year, costCents]) => ({ year, costCents }));

  const total10YearCostCents = annualTotals.reduce((sum, item) => sum + item.costCents, 0);

  return { total10YearCostCents, annualTotals };
}
