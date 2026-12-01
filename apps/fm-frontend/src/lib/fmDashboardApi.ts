import { apiGet } from './apiClient';

/** GET /fm/dashboard (FE-06): the FM home screen figures in the caller's reach. */
export interface FmDashboardData {
  asAt: string;
  currency: string;
  kpis: {
    properties: number;
    /** null when the caller may not read assets (fm.asset.read). */
    assets: number | null;
    openWorkOrders: number;
    openP1: number;
    /** Cost of work orders created in the last 12 months; null without fm.analytics.read. */
    spendLast12MonthsCents: number | null;
  };
  /** Condition rating 1-2 good, 3 fair, 4-5 poor; null without fm.asset.read. */
  assetCondition: { good: number; fair: number; poor: number; unrated: number } | null;
  monthly: Array<{ month: string; created: number; completed: number }>;
  properties: Array<{ propertyId: string; name: string; suburb: string | null; openWorkOrders: number; assets: number | null }>;
  recentWorkOrders: Array<{ id: string; number: string; description: string; priority: string; status: string; propertyName: string | null }>;
  upcomingMaintenance: Array<{ scheduleId: string; planName: string; propertyName: string; dueDate: string; trade: string | null; statutory: boolean }>;
}

export function fetchFmDashboard(): Promise<FmDashboardData> {
  return apiGet<FmDashboardData>('/fm/dashboard');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12" -> "Dec" (or "Dec '26"). */
export function monthLabel(ym: string, withYear = false): string {
  const name = MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;
  return withYear ? `${name} '${ym.slice(2, 4)}` : name;
}

/** Cents to a short dollar figure: $950, $12K, $1.2M. */
export function compactMoney(cents: number, currency = 'AUD'): string {
  const d = cents / 100;
  const sign = currency === 'AUD' || currency === 'USD' || currency === 'NZD' ? '$' : `${currency} `;
  if (Math.abs(d) >= 1_000_000) return `${sign}${(d / 1_000_000).toFixed(1)}M`;
  if (Math.abs(d) >= 1_000) return `${sign}${Math.round(d / 1_000)}K`;
  return `${sign}${Math.round(d)}`;
}

/** Share of rated assets in good condition (1-2), or null when none is rated. */
export function goodConditionPct(c: FmDashboardData['assetCondition']): number | null {
  if (!c) return null;
  const rated = c.good + c.fair + c.poor;
  return rated ? Math.round((c.good / rated) * 100) : null;
}
