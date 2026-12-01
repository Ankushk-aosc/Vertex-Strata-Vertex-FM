import { describe, expect, it } from 'vitest';
import { abnDigits, type ApiSlaPolicy, conditionText, criticalityText, daysUntil, mapApiSupplierToUI, slaRowProblems, slaRowsOf, targetsOf } from './fmRegistersApi';
import { problemText, ApiProblemError } from './apiClient';

const policy: ApiSlaPolicy = {
  id: 'pol-1',
  name: 'Standard',
  calendar: { id: 'cal-1', name: 'Sydney office hours' },
  isDefault: true,
  propertyCount: 3,
  // deliberately out of order: the screen shows P1..P4
  targets: [
    { priority: 'P3', responseMinutes: 480, completionMinutes: 2880, clock: 'business' },
    { priority: 'P1', responseMinutes: 60, completionMinutes: 240, clock: '24x7' },
    { priority: 'P4', responseMinutes: 2400, completionMinutes: 9600, clock: 'business' },
    { priority: 'P2', responseMinutes: 240, completionMinutes: 1440, clock: '24x7' },
  ],
};

describe('SLA policy rows', () => {
  it('shows one row per priority, P1..P4, from the policy targets', () => {
    const rows = slaRowsOf(policy);
    expect(rows.map((r) => r.priority)).toEqual(['P1', 'P2', 'P3', 'P4']);
    expect(rows[0]).toEqual({ id: 'pol-1:P1', name: 'Standard · P1', priority: 'P1', responseMinutes: 60, resolutionMinutes: 240, businessHoursOnly: false });
    expect(rows[2]!.businessHoursOnly).toBe(true);
  });

  it('round-trips the rows into the PATCH targets unchanged', () => {
    const sorted = ['P1', 'P2', 'P3', 'P4'].map((p) => policy.targets.find((t) => t.priority === p));
    expect(targetsOf(slaRowsOf(policy))).toEqual(sorted);
  });

  it('checks the API rules before saving', () => {
    const rows = slaRowsOf(policy);
    expect(slaRowProblems(rows)).toEqual([]);
    const bad = rows.map((r) => (r.priority === 'P2' ? { ...r, resolutionMinutes: 100 } : r.priority === 'P3' ? { ...r, responseMinutes: 0 } : r));
    const problems = slaRowProblems(bad);
    expect(problems.some((p) => p.startsWith('P2 resolution target cannot be shorter'))).toBe(true);
    expect(problems.some((p) => p.startsWith('P3 response target must be'))).toBe(true);
  });
});

describe('mapApiSupplierToUI', () => {
  it('maps the API supplier and leaves values the API does not give empty', () => {
    const s = mapApiSupplierToUI({
      id: 's-1',
      name: 'Bright Electrical',
      taxId: '12345678901',
      trades: ['electrical', 'scaffolding'],
      email: null,
      phone: '02 9000 0000',
      address: { line1: '1 George St', suburb: 'Sydney' },
      status: 'active',
      complianceStatus: 'expiring',
    });
    expect(s).toEqual({
      id: 's-1',
      name: 'Bright Electrical',
      taxId: '12345678901',
      trades: ['Electrical & Automation', 'scaffolding'],
      email: '',
      phone: '02 9000 0000',
      address: '1 George St, Sydney',
      complianceStatus: 'warning',
      expiringNext: undefined,
      openWOsCount: null,
    });
  });
});

describe('abnDigits', () => {
  it('accepts 11 digits with spaces and refuses anything else', () => {
    expect(abnDigits('38 901 245 771')).toBe('38901245771');
    expect(abnDigits('3890124577')).toBeNull();
    expect(abnDigits('3890124577A')).toBeNull();
  });
});

describe('problemText', () => {
  it('adds the field messages of a 422 to the detail', () => {
    const e = new ApiProblemError(422, { detail: 'Validation failed.', errors: [{ path: '/targets/0', message: 'completionMinutes must not be less than responseMinutes' }] });
    expect(problemText(e, 'x')).toBe('Validation failed. targets/0: completionMinutes must not be less than responseMinutes');
    expect(problemText(new ApiProblemError(403, {}), 'x')).toBe('You do not have permission for this.');
    expect(problemText(new ApiProblemError(403, { detail: 'You are not an approver for this request' }), 'x')).toBe('You are not an approver for this request');
    expect(problemText(new TypeError('fetch failed'), 'x')).toMatch(/could not be reached/);
  });
});

describe('asset helpers', () => {
  it('shows condition and criticality as the API numbers, and "Not rated" without one', () => {
    expect(conditionText(1)).toBe('1 · Excellent');
    expect(conditionText(5)).toBe('5 · Very poor');
    expect(conditionText(null)).toBe('Not rated');
    expect(criticalityText(4)).toBe('4 of 5');
    expect(criticalityText(null)).toBe('Not rated');
  });

  it('counts whole days to a date, negative once past, null without one', () => {
    const now = new Date('2026-12-01T15:00:00Z');
    expect(daysUntil('2026-12-31', now)).toBe(30);
    expect(daysUntil('2026-11-30', now)).toBe(-1);
    expect(daysUntil(null, now)).toBeNull();
  });
});
