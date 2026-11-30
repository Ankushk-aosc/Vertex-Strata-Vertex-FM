import { apiGet, apiPost } from './apiClient';
import { tradeLabel } from './fmRegistersApi';
import { type WOPriority } from '../types/fm';

// ---- Maintenance plans (GET/POST /fm/maintenance-plans, POST /fm/maintenance-plans/{id}/generate) ---------------------

export type PlanTargetType = 'asset' | 'asset_type_at_property' | 'location';

export interface ApiPlan {
  id: string;
  name: string;
  targetType: PlanTargetType | string;
  targetId: string;
  propertyId: string;
  rrule: string;
  startDate: string;
  leadDays: number;
  durationMinutes: number;
  checklist: string[];
  defaultAssignee: { type: string; userId: string } | null;
  priority: WOPriority | string;
  trade: string | null;
  isStatutory: boolean;
  skipIfOpen: boolean;
  active: boolean;
}

export interface PlanCreate {
  name: string;
  targetType: PlanTargetType;
  targetId: string;
  propertyId: string;
  rrule: string;
  leadDays?: number;
  durationMinutes?: number;
  checklist?: string[];
  priority?: WOPriority;
  trade?: string;
  isStatutory?: boolean;
  skipIfOpen?: boolean;
  startDate?: string;
}

export async function fetchPlans(propertyId?: string): Promise<ApiPlan[]> {
  const res = await apiGet<{ items?: ApiPlan[] }>('/fm/maintenance-plans', { propertyId });
  return res.items ?? [];
}

export function createPlan(body: PlanCreate): Promise<ApiPlan> {
  return apiPost<ApiPlan>('/fm/maintenance-plans', body);
}

export interface GenerateResult {
  planId: string;
  schedulesCreated: number;
  workOrdersCreated: number;
  skipped: number;
}

/** Creates the work orders that are due within the plan's lead time (and the schedule rows). */
export function generatePlan(id: string): Promise<GenerateResult> {
  return apiPost<GenerateResult>(`/fm/maintenance-plans/${id}/generate`, {});
}

// ---- 52-week planner (GET /fm/planner/52-week) ------------------------------------------------------------------------

export interface PlannerItem {
  scheduleId: string;
  planId: string;
  planName: string;
  propertyId: string;
  dueDate: string;
  /** planned | generated (work order created) | skipped (an earlier job of the plan was still open) */
  status: string;
  workOrderId: string | null;
  durationMinutes: number;
  priority: string;
  trade: string | null;
  isStatutory: boolean;
}

export interface Planner52 {
  from: string;
  to: string;
  weeks: Array<{ weekIndex: number; weekStart: string; weekEnd: string; totalMinutes: number; totalHours: number; items: PlannerItem[] }>;
  items: PlannerItem[];
}

export function fetchPlanner(propertyId?: string): Promise<Planner52> {
  return apiGet<Planner52>('/fm/planner/52-week', { propertyId });
}

/** The next due dates of each plan within the planner window, earliest first. */
export function nextDatesByPlan(planner: Planner52 | null): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const it of planner?.items ?? []) (out[it.planId] ??= []).push(it.dueDate);
  for (const k of Object.keys(out)) out[k]!.sort();
  return out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface PlannerMonth {
  id: number;
  name: string;
  short: string;
  span: number;
  /** 1-based planner weeks whose start date falls in this month. */
  weeks: number[];
  /** Quarter of the planner window (weeks 1-13 = Q1 ...), by the month's first week. */
  quarter: string;
}

/** The planner's weeks grouped by the calendar month of their start date, in window order. */
export function plannerMonths(planner: Planner52 | null): PlannerMonth[] {
  const out: PlannerMonth[] = [];
  for (const w of planner?.weeks ?? []) {
    const [y, m] = w.weekStart.split('-').map(Number) as [number, number];
    const name = `${MONTHS[m - 1]} ${y}`;
    let month = out[out.length - 1];
    if (!month || month.name !== name) {
      month = { id: out.length + 1, name, short: MONTHS[m - 1]!.slice(0, 3), span: 0, weeks: [], quarter: `Q${Math.min(4, Math.floor(w.weekIndex / 13) + 1)}` };
      out.push(month);
    }
    month.weeks.push(w.weekIndex + 1);
    month.span++;
  }
  return out;
}

const NO_TRADE = 'No trade set';

function tradeOf(it: PlannerItem): string {
  return it.trade ? tradeLabel(it.trade) : NO_TRADE;
}

/** The trades that have planned work in the window, by name. */
export function tradeNamesOf(planner: Planner52 | null): string[] {
  return [...new Set((planner?.items ?? []).map(tradeOf))].sort();
}

export interface PlannerCell {
  trade: string;
  tIdx: number;
  week: number;
  monthName: string;
  monthShort: string;
  quarter: string;
  hours: number;
  status: 'completed' | 'upcoming' | 'delayed' | 'in_progress' | 'none';
  planName: string;
  contractor: string;
  statutory: boolean;
  priority: string;
}

/**
 * One cell per trade and week: the hours of that trade's occurrences in the week. Status: any skipped -> delayed,
 * else any generated -> in_progress, else upcoming. The planner has no contractor, so it is "—".
 */
export function plannerCells(planner: Planner52 | null, months: PlannerMonth[], trades: string[]): Record<string, Record<number, PlannerCell>> {
  const matrix: Record<string, Record<number, PlannerCell>> = {};
  trades.forEach((trade, tIdx) => {
    matrix[trade] = {};
    for (const w of planner?.weeks ?? []) {
      const week = w.weekIndex + 1;
      const m = months.find((x) => x.weeks.includes(week));
      const items = w.items.filter((it) => tradeOf(it) === trade);
      const status: PlannerCell['status'] = items.length === 0
        ? 'none'
        : items.some((it) => it.status === 'skipped')
          ? 'delayed'
          : items.some((it) => it.status === 'generated')
            ? 'in_progress'
            : 'upcoming';
      matrix[trade]![week] = {
        trade,
        tIdx,
        week,
        monthName: m?.name ?? '',
        monthShort: m?.short ?? '',
        quarter: m?.quarter ?? '',
        hours: Math.round((items.reduce((n, it) => n + it.durationMinutes, 0) / 60) * 10) / 10,
        status,
        planName: items.length === 0 ? 'No scheduled maintenance' : items.length === 1 ? items[0]!.planName : `${items[0]!.planName} +${items.length - 1} more`,
        contractor: '—',
        statutory: items.some((it) => it.isStatutory),
        priority: items.map((it) => it.priority).sort()[0] ?? 'P3',
      };
    }
  });
  return matrix;
}
