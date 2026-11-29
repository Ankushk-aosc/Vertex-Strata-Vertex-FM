/**
 * SM-17 WorkOrder state machine (docs/03-fm/WORK_MANAGEMENT.md, docs/05-architecture/STATE_MACHINES.md).
 * Guards are the documented ones; the facts they test are supplied by the caller (the service loads them).
 */
import { type Guard, StateTransitionError, defineMachine } from '@vertex/domain-kit';
import { AppError } from '../../core/errors';

export const WORK_ORDER_STATES = ['new', 'assigned', 'accepted', 'declined', 'in_progress', 'on_hold', 'awaiting_approval', 'completed', 'verified', 'closed', 'cancelled'] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATES)[number];

/** BR-FM-02 hold reasons (the SLA clock pauses). */
export const HOLD_REASONS = ['awaiting_access', 'awaiting_parts', 'awaiting_approval'] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];

export interface WorkOrderTransitionContext {
  actor: { userId: string; roles: readonly string[] };
  assignee?: { kind: 'technician' | 'supplier'; userId?: string; supplierCompliant?: boolean };
  checkInRecorded?: boolean;
  requiredChecklistItemsDone?: boolean;
  evidenceRequired?: boolean;
  photoCount?: number;
  timeEntryMinutes?: number;
  clientVerificationEnabled?: boolean;
  costEstimateCents?: number;
  nteCents?: number | null;
  /** awaiting_approval returns to the status it left (WORK_MANAGEMENT: "(approved) previous"). */
  statusBeforeApproval?: 'new' | 'in_progress';
  holdReason?: string;
}

type Ctx = WorkOrderTransitionContext;
const ok = { ok: true } as const;
const fail = (code: string, message: string) => ({ ok: false as const, code, message });

/** BR-FM-07: a technician, or a contractor whose supplier is compliant on the scheduled date. */
const assigneeEligible: Guard<Ctx> = (c) =>
  !c.assignee
    ? fail('VALIDATION_FAILED', 'An assignee is required')
    : c.assignee.kind === 'supplier' && c.assignee.supplierCompliant !== true
      ? fail('SUPPLIER_NON_COMPLIANT', 'The contractor is not compliant on the scheduled date (BR-FM-07)')
      : ok;
const byAssignee: Guard<Ctx> = (c) => (c.assignee?.userId && c.assignee.userId === c.actor.userId ? ok : fail('FORBIDDEN', 'Only the assignee can accept or decline'));
const checkedIn: Guard<Ctx> = (c) => (c.checkInRecorded ? ok : fail('VALIDATION_FAILED', 'Check in before starting work'));
const completable: Guard<Ctx> = (c) =>
  !c.requiredChecklistItemsDone
    ? fail('CHECKLIST_INCOMPLETE', 'Required checklist items are not done') // OPENAPI transitions 422 (QA-D17)
    : c.evidenceRequired && (c.photoCount ?? 0) < 1
      ? fail('EVIDENCE_REQUIRED', 'At least one photo is required (BR-FM-08)')
      : (c.timeEntryMinutes ?? 0) <= 0
        ? fail('VALIDATION_FAILED', 'Record time before completing')
        : ok;
const verifier: Guard<Ctx> = (c) =>
  c.actor.roles.includes('fm_coordinator') || (c.clientVerificationEnabled && c.actor.roles.includes('fm_client'))
    ? ok
    : fail('FORBIDDEN', 'Only an FM coordinator (or the client, where enabled) can verify');
/** BR-FM-09. */
const overNte: Guard<Ctx> = (c) =>
  c.nteCents != null && (c.costEstimateCents ?? 0) > c.nteCents ? ok : fail('VALIDATION_FAILED', 'Approval is only needed when the estimate exceeds the NTE');
const returnsTo =
  (s: 'new' | 'in_progress'): Guard<Ctx> =>
  (c) =>
    c.statusBeforeApproval === s ? ok : fail('INVALID_STATE_TRANSITION', `Approval returns the work order to ${c.statusBeforeApproval ?? 'its previous status'}`);
const holdReason: Guard<Ctx> = (c) =>
  c.holdReason && (HOLD_REASONS as readonly string[]).includes(c.holdReason) ? ok : fail('VALIDATION_FAILED', `Hold reason must be one of ${HOLD_REASONS.join(', ')} (BR-FM-02)`);

const PRE_COMPLETED: WorkOrderStatus[] = ['new', 'assigned', 'accepted', 'declined', 'in_progress', 'on_hold', 'awaiting_approval'];

export const workOrderMachine = defineMachine<WorkOrderStatus, Ctx>(WORK_ORDER_STATES, [
  { from: ['new'], to: 'assigned', guards: [assigneeEligible] },
  { from: ['assigned'], to: 'accepted', guards: [byAssignee] },
  { from: ['assigned'], to: 'declined', guards: [byAssignee] },
  { from: ['declined'], to: 'new' },
  { from: ['accepted'], to: 'in_progress', guards: [checkedIn] },
  { from: ['in_progress'], to: 'on_hold', guards: [holdReason] },
  { from: ['on_hold'], to: 'in_progress' },
  { from: ['new', 'in_progress'], to: 'awaiting_approval', guards: [overNte] },
  { from: ['awaiting_approval'], to: 'new', guards: [returnsTo('new')] },
  { from: ['awaiting_approval'], to: 'in_progress', guards: [returnsTo('in_progress')] },
  { from: ['in_progress'], to: 'completed', guards: [completable] },
  { from: ['completed'], to: 'verified', guards: [verifier] },
  { from: ['verified'], to: 'closed' },
  { from: PRE_COMPLETED, to: 'cancelled' },
]);

const STATUS: Record<string, number> = { INVALID_STATE_TRANSITION: 409, FORBIDDEN: 403, SUPPLIER_NON_COMPLIANT: 422, EVIDENCE_REQUIRED: 422, CHECKLIST_INCOMPLETE: 422, VALIDATION_FAILED: 422 };

/** Applies a WO transition; failures become Problem errors (docs/07-api/ERROR_MODEL.md). */
export function transitionWorkOrder(from: WorkOrderStatus, to: WorkOrderStatus, ctx: Ctx): WorkOrderStatus {
  try {
    return workOrderMachine.transition(from, to, ctx);
  } catch (e) {
    if (e instanceof StateTransitionError) throw new AppError(STATUS[e.code] ?? 409, e.code, { detail: e.message, extensions: { from: e.from, to: e.to } });
    throw e;
  }
}
