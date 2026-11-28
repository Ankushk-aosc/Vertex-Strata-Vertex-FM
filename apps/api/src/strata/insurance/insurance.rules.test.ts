import { describe, expect, it } from 'vitest';
import { complianceReminderDue, complianceStatus, daysBetween, minusDays, policyStatus, renewalTaskDue, windowDays } from './insurance.rules';

describe('BACKEND_AUDIT M5: insurance & compliance rules', () => {
  it('counts calendar days across months and years', () => {
    expect(daysBetween('2026-11-28', '2027-01-27')).toBe(60);
    expect(daysBetween('2026-11-28', '2026-11-27')).toBe(-1);
    expect(minusDays('2027-01-27', 60)).toBe('2026-11-28');
  });

  it('BR-ST-22 / FT-ST-30: a renewal is due inside 60 days of the end, not before, and never once renewed', () => {
    expect(renewalTaskDue({ endDate: '2027-01-26', renewed: false }, '2026-11-28', 60)).toBe(true); // 59 days
    expect(renewalTaskDue({ endDate: '2027-01-27', renewed: false }, '2026-11-28', 60)).toBe(true); // 60 days
    expect(renewalTaskDue({ endDate: '2027-01-28', renewed: false }, '2026-11-28', 60)).toBe(false); // 61 days
    expect(renewalTaskDue({ endDate: '2026-11-01', renewed: false }, '2026-11-28', 60)).toBe(true); // lapsed
    expect(renewalTaskDue({ endDate: '2027-01-26', renewed: true }, '2026-11-28', 60)).toBe(false);
  });

  it('derives the policy status from its dates', () => {
    const today = '2026-11-28';
    expect(policyStatus({ startDate: '2026-12-01', endDate: '2027-12-01', renewed: false }, today, 60)).toBe('pending');
    expect(policyStatus({ startDate: '2026-01-01', endDate: '2027-06-01', renewed: false }, today, 60)).toBe('active');
    expect(policyStatus({ startDate: '2026-01-01', endDate: '2027-01-26', renewed: false }, today, 60)).toBe('expiring');
    expect(policyStatus({ startDate: '2026-01-01', endDate: today, renewed: false }, today, 60)).toBe('expiring'); // last day still covered
    expect(policyStatus({ startDate: '2025-01-01', endDate: '2026-11-27', renewed: false }, today, 60)).toBe('expired');
    expect(policyStatus({ startDate: '2025-01-01', endDate: '2026-11-27', renewed: true }, today, 60)).toBe('renewed');
  });

  it('derives the compliance status and reminder from the due date', () => {
    const today = '2026-11-28';
    expect(complianceStatus({ dueDate: '2027-06-01', completed: false }, today, 60)).toBe('open');
    expect(complianceStatus({ dueDate: '2026-12-15', completed: false }, today, 60)).toBe('due_soon');
    expect(complianceStatus({ dueDate: '2026-11-27', completed: false }, today, 60)).toBe('overdue');
    expect(complianceStatus({ dueDate: '2026-11-27', completed: true }, today, 60)).toBe('completed');
    expect(complianceReminderDue({ dueDate: '2026-12-15', completed: false }, today, 60)).toBe(true);
    expect(complianceReminderDue({ dueDate: '2026-12-15', completed: false }, today, 7)).toBe(false);
    expect(complianceReminderDue({ dueDate: '2026-12-15', completed: true }, today, 60)).toBe(false);
  });

  it('uses the scheme window only when it is a whole number of days from 1 to 365', () => {
    expect(windowDays(90, 60)).toBe(90);
    expect(windowDays('30', 60)).toBe(30);
    for (const bad of [undefined, null, 0, -5, 1.5, 400, 'soon']) expect(windowDays(bad, 60)).toBe(60);
  });
});
