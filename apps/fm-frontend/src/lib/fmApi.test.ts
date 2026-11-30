import { describe, expect, it } from 'vitest';
import { mapApiWorkOrderToUI, slaPercentUsed, type ApiWorkOrder } from './fmApi';
import { periodRange } from '../features/fm/FMAnalytics';
import { safeReturnTo } from './oidc';

const base: ApiWorkOrder = {
  id: 'wo-1',
  number: 'WO-000123',
  status: 'assigned',
  priority: 'P2',
  category: 'HVAC',
  description: 'Chiller fault',
  propertyId: 'p-1',
  slaState: 'ok',
  createdAt: '2026-11-30T00:00:00.000Z',
  completeDueAt: '2026-11-30T10:00:00.000Z',
  nte: { amountCents: 125000, currency: 'AUD' },
  assignment: { assigneeType: 'supplier', assigneeName: 'Bright Electrical', status: 'pending' },
  checklist: [{ id: 'c1', label: 'Isolate power', required: true, done: true }],
};

describe('mapApiWorkOrderToUI', () => {
  it('reads the API fields (nte object, status, assignee type, checklist) instead of inventing values', () => {
    const wo = mapApiWorkOrderToUI(base, { 'p-1': 'Harbour Tower' });
    expect(wo.nteAmountCents).toBe(125000);
    expect(wo.status).toBe('assigned');
    expect(wo.assigneeName).toBe('Bright Electrical');
    expect(wo.assigneeType).toBe('contractor');
    expect(wo.propertyName).toBe('Harbour Tower');
    expect(wo.slaDue).toBe('2026-11-30T10:00:00.000Z');
    expect(wo.checklist).toEqual([{ id: 'c1', label: 'Isolate power', checked: true }]);
  });

  it('keeps missing values missing: no NTE, no due date, no assignee', () => {
    const wo = mapApiWorkOrderToUI({ ...base, nte: null, completeDueAt: null, assignment: null, status: 'new' });
    expect(wo.nteAmountCents).toBeNull();
    expect(wo.slaDue).toBe('');
    expect(wo.slaPercentUsed).toBe(0);
    expect(wo.assigneeName).toBe('Unassigned');
    expect(wo.status).toBe('new');
  });

  it('maps every API status as itself', () => {
    for (const s of ['new', 'assigned', 'accepted', 'declined', 'awaiting_approval', 'in_progress', 'on_hold', 'completed', 'verified', 'closed', 'cancelled']) {
      expect(mapApiWorkOrderToUI({ ...base, status: s }).status).toBe(s);
    }
  });
});

describe('slaPercentUsed', () => {
  it('is the share of the createdAt -> completeDueAt window used so far', () => {
    const now = Date.parse('2026-11-30T05:00:00.000Z');
    expect(slaPercentUsed(base.createdAt, base.completeDueAt, false, now)).toBe(50);
    expect(slaPercentUsed(base.createdAt, base.completeDueAt, true, now)).toBe(100);
    expect(slaPercentUsed(base.createdAt, null, false, now)).toBe(0);
  });
});

describe('periodRange', () => {
  const today = new Date('2026-11-30T12:00:00.000Z');
  it('FY to date starts on 1 July', () => expect(periodRange('fy27', today)).toEqual({ from: '2026-07-01', to: '2026-11-30' }));
  it('current quarter starts on the first day of the quarter', () => expect(periodRange('q4', today)).toEqual({ from: '2026-10-01', to: '2026-11-30' }));
  it('last 90 days includes today', () => expect(periodRange('90d', today)).toEqual({ from: '2026-09-02', to: '2026-11-30' }));
});

describe('safeReturnTo', () => {
  it('allows same-origin paths only', () => {
    expect(safeReturnTo('/app/fm/work-orders')).toBe('/app/fm/work-orders');
    expect(safeReturnTo('https://evil.example')).toBe('/app/fm/dashboard');
    expect(safeReturnTo('//evil.example')).toBe('/app/fm/dashboard');
    expect(safeReturnTo('/auth/callback')).toBe('/app/fm/dashboard');
  });
});
