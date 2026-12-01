import { describe, expect, it } from 'vitest';
import { type ApiApproval, approvalBudgetCents, approvalRef, type ApiTechnician, technicianState } from './fmWorkApi';
import { type ApiWorkOrder } from './fmApi';
import { currentJobs, unassignedOf } from '../features/fm/DispatchBoard';
import { requestDescription } from '../features/fm/modals/LogServiceRequestModal';

const wo = (over: Partial<ApiWorkOrder>): ApiWorkOrder => ({ id: 'w', number: 'WO-1', status: 'new', priority: 'P3', description: 'x', propertyId: 'p', ...over });

describe('dispatch helpers', () => {
  it('queues only new work orders with nobody assigned', () => {
    const list = [wo({ id: 'a' }), wo({ id: 'b', assignment: { assigneeName: 'Tara' } }), wo({ id: 'c', status: 'assigned' })];
    expect(unassignedOf(list).map((w) => w.id)).toEqual(['a']);
  });

  it('finds each technician’s current job by id or by name, preferring work in progress', () => {
    const techs = [
      { id: 't1', name: 'Tara Tech' },
      { id: 't2', name: 'Tom Tech' },
    ];
    const jobs = currentJobs(
      [
        wo({ id: 'a', status: 'assigned', assignment: { assigneeName: 'Tara Tech' } }),
        wo({ id: 'b', status: 'in_progress', assignment: { assigneeName: 'Tara Tech' } }),
        wo({ id: 'c', status: 'accepted', assignment: { technicianId: 't2' } }),
        wo({ id: 'd', status: 'completed', assignment: { assigneeName: 'Tom Tech' } }),
      ],
      techs,
    );
    expect(jobs.t1?.id).toBe('b');
    expect(jobs.t2?.id).toBe('c');
  });

  it('reads a technician as busy, available or not working from the API workload and calendar', () => {
    const t = (over: Partial<ApiTechnician>) =>
      ({ workload: { openAssignments: 0, inProgress: 0 }, availability: { date: '2026-12-01', workingMinutes: 480, bookedMinutes: 0, available: true }, ...over }) as ApiTechnician;
    expect(technicianState(t({}))).toBe('available');
    expect(technicianState(t({ workload: { openAssignments: 0, inProgress: 1 } }))).toBe('busy');
    expect(technicianState(t({ availability: { date: '2026-12-01', workingMinutes: 0, bookedMinutes: 0, available: false } }))).toBe('off');
  });
});

describe('approval helpers', () => {
  const base = { id: 'a', subjectType: 'work_order_variation', subjectId: 's', amount: null, status: 'pending', decidedBy: null, decidedAt: null, title: 'Variation', comment: null, expiresAt: '', createdAt: '' } as ApiApproval;

  it('shows the work order or invoice number as the reference, else the subject type', () => {
    expect(approvalRef({ ...base, context: { workOrderNumber: 'WO-000123' } })).toBe('WO-000123');
    expect(approvalRef({ ...base, context: { invoiceNo: 'INV-9' } })).toBe('INV-9');
    expect(approvalRef(base)).toBe('work order variation');
  });

  it('shows the NTE of a variation or the budget remaining of an invoice, and nothing invented otherwise', () => {
    expect(approvalBudgetCents({ ...base, context: { nteCents: 120000 } })).toBe(120000);
    expect(approvalBudgetCents({ ...base, context: { budgetRemaining: { remainingCents: 5000 } } })).toBe(5000);
    expect(approvalBudgetCents(base)).toBeNull();
  });
});

describe('service request intake', () => {
  it('keeps the caller’s name and phone in the description, since the API has no field for them', () => {
    expect(requestDescription(' Leak in lobby ', 'Elena', '0412 000 000')).toBe('Leak in lobby\n\nReported by: Elena, 0412 000 000');
    expect(requestDescription('Leak', '', '')).toBe('Leak');
  });
});
