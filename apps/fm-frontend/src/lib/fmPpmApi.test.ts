import { describe, expect, it } from 'vitest';
import { nextDatesByPlan, type Planner52, type PlannerItem, plannerCells, plannerMonths, tradeNamesOf } from './fmPpmApi';
import { addressText, countsByProperty, locationTree, type ApiLocation } from './fmPropertiesApi';
import { type ApiAsset } from './fmRegistersApi';
import { type ApiWorkOrder } from './fmApi';
import { previewDates, rruleOf } from '../features/fm/modals/CreatePPMPlanModal';

const item = (over: Partial<PlannerItem>): PlannerItem => ({
  scheduleId: 's',
  planId: 'p1',
  planName: 'Chiller service',
  propertyId: 'prop',
  dueDate: '2026-12-03',
  status: 'planned',
  workOrderId: null,
  durationMinutes: 90,
  priority: 'P3',
  trade: 'hvac',
  isStatutory: false,
  ...over,
});

function planner(items: PlannerItem[]): Planner52 {
  const start = Date.parse('2026-12-01T00:00:00Z');
  const day = (n: number) => new Date(start + n * 86_400_000).toISOString().slice(0, 10);
  const weeks = Array.from({ length: 52 }, (_, i) => ({ weekIndex: i, weekStart: day(i * 7), weekEnd: day(i * 7 + 6), totalMinutes: 0, totalHours: 0, items: [] as PlannerItem[] }));
  for (const it of items) {
    const w = weeks[Math.floor((Date.parse(`${it.dueDate}T00:00:00Z`) - start) / (7 * 86_400_000))]!;
    w.items.push(it);
    w.totalMinutes += it.durationMinutes;
  }
  return { from: day(0), to: day(364), weeks, items };
}

describe('52-week planner mapping', () => {
  const p = planner([
    item({ scheduleId: 'a', dueDate: '2026-12-03' }),
    item({ scheduleId: 'b', dueDate: '2026-12-04', planName: 'Fan coil clean', durationMinutes: 30, status: 'generated', priority: 'P2' }),
    item({ scheduleId: 'c', planId: 'p2', dueDate: '2027-01-10', trade: null, status: 'skipped', isStatutory: true }),
  ]);

  it('groups the weeks by the month they start in, in window order, with window quarters', () => {
    const months = plannerMonths(p);
    expect(months[0]).toMatchObject({ name: 'December 2026', short: 'Dec', weeks: [1, 2, 3, 4, 5], quarter: 'Q1' });
    expect(months.flatMap((m) => m.weeks)).toEqual(Array.from({ length: 52 }, (_, i) => i + 1));
    expect(months.at(-1)!.quarter).toBe('Q4');
  });

  it('builds one cell per trade and week from the occurrences, without inventing work', () => {
    const months = plannerMonths(p);
    const trades = tradeNamesOf(p);
    expect(trades).toEqual(['HVAC & Mechanical', 'No trade set']);
    const cells = plannerCells(p, months, trades);
    expect(cells['HVAC & Mechanical']![1]).toMatchObject({ hours: 2, status: 'in_progress', planName: 'Chiller service +1 more', priority: 'P2', contractor: '—' });
    expect(cells['HVAC & Mechanical']![2]).toMatchObject({ hours: 0, status: 'none' });
    expect(cells['No trade set']![6]).toMatchObject({ status: 'delayed', statutory: true, hours: 1.5 });
  });

  it('lists each plan’s next due dates in order', () => {
    expect(nextDatesByPlan(p)).toEqual({ p1: ['2026-12-03', '2026-12-04'], p2: ['2027-01-10'] });
    expect(nextDatesByPlan(null)).toEqual({});
  });
});

describe('PPM form helpers', () => {
  it('writes the RRULE for each frequency', () => {
    expect(rruleOf('QUARTERLY', 15)).toBe('FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=15');
    expect(rruleOf('ANNUAL', 1)).toBe('FREQ=YEARLY;BYMONTHDAY=1');
  });

  it('previews the next five dates from today', () => {
    expect(previewDates('MONTHLY', 1, new Date('2026-12-01T09:00:00Z'))).toEqual(['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01']);
    expect(previewDates('QUARTERLY', 1, new Date('2026-12-02T09:00:00Z'))[0]).toBe('2027-01-01');
  });
});

describe('property helpers', () => {
  const asset = (over: Partial<ApiAsset>) => ({ id: 'a', propertyId: 'p1', locationId: null, ...over }) as ApiAsset;
  const wo = (over: Partial<ApiWorkOrder>) => ({ id: 'w', propertyId: 'p1', status: 'new', ...over }) as ApiWorkOrder;

  it('counts assets and work orders that are still open, per property', () => {
    const c = countsByProperty([asset({}), asset({ id: 'b' }), asset({ id: 'c', propertyId: 'p2' })], [wo({}), wo({ status: 'closed' }), wo({ status: 'in_progress', propertyId: 'p2' })]);
    expect(c).toEqual({ p1: { assets: 2, openWorkOrders: 1 }, p2: { assets: 1, openWorkOrders: 1 } });
  });

  it('builds the location tree by parent and counts the assets placed at each location', () => {
    const loc = (id: string, parentId: string | null, path: string): ApiLocation => ({ id, propertyId: 'p1', parentId, name: id, type: 'room', path, depth: path.split('.').length - 1 });
    const tree = locationTree([loc('floor1', 'bldg', 'bldg.floor1'), loc('bldg', null, 'bldg'), loc('room', 'floor1', 'bldg.floor1.room')], [asset({ locationId: 'room' }), asset({ id: 'x', locationId: 'room' })]);
    expect(tree.map((n) => n.id)).toEqual(['bldg']);
    expect(tree[0]!.children[0]!.children[0]).toMatchObject({ id: 'room', assetCount: 2 });
  });

  it('writes an address in street, suburb, state, postcode order', () => {
    expect(addressText({ postcode: '2000', line1: '1 George St', state: 'NSW', suburb: 'Sydney' })).toBe('1 George St, Sydney, NSW, 2000');
    expect(addressText(null)).toBe('');
  });
});
