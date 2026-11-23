/**
 * Work Order Declarative State Machine (SM-17, docs/05-architecture/STATE_MACHINES.md).
 * Strict transition graph with preconditions and guard assertions.
 */

export type WorkOrderStatus =
  | 'draft'
  | 'new'
  | 'assigned'
  | 'accepted'
  | 'in_progress'
  | 'on_hold'
  | 'completed'
  | 'verified'
  | 'closed'
  | 'cancelled';

export interface WorkOrderTransitionContext {
  supplierId?: string | null;
  supplierCompliant?: boolean;
  checkInAt?: Date | string | null;
  completionNotes?: string | null;
  actualCostCents?: number | null;
  nteCents?: number | null; // Not-To-Exceed limit
  nteApproved?: boolean;
  verifiedBy?: string | null;
  reason?: string;
}

export interface TransitionResult {
  allowed: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export const VALID_TRANSITIONS: Record<WorkOrderStatus, readonly WorkOrderStatus[]> = {
  draft: ['new', 'cancelled'],
  new: ['assigned', 'cancelled'],
  assigned: ['accepted', 'cancelled', 'new'],
  accepted: ['in_progress', 'on_hold', 'cancelled'],
  in_progress: ['on_hold', 'completed', 'cancelled'],
  on_hold: ['in_progress', 'cancelled'],
  completed: ['verified', 'in_progress'], // in_progress allows reopening if verification fails
  verified: ['closed'],
  closed: [],
  cancelled: [],
};

/**
 * Checks if a transition from `from` to `to` is topologically permitted in SM-17.
 */
export function isTransitionPermitted(from: WorkOrderStatus, to: WorkOrderStatus): boolean {
  const allowed = VALID_TRANSITIONS[from];
  return allowed ? allowed.includes(to) : false;
}

/**
 * Validates a state transition including all business guards (SM-17).
 */
export function validateWorkOrderTransition(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
  context: WorkOrderTransitionContext = {},
): TransitionResult {
  // 1. Structural graph check
  if (!isTransitionPermitted(from, to)) {
    return {
      allowed: false,
      errorCode: 'INVALID_STATE_TRANSITION',
      errorMessage: `Cannot transition WorkOrder from '${from}' to '${to}'`,
    };
  }

  // 2. Guard: 'assigned' requires an assigned compliant supplier
  if (to === 'assigned') {
    if (!context.supplierId) {
      return {
        allowed: false,
        errorCode: 'SUPPLIER_REQUIRED',
        errorMessage: "WorkOrder requires a supplier to be set before moving to 'assigned'",
      };
    }
    if (context.supplierCompliant === false) {
      return {
        allowed: false,
        errorCode: 'SUPPLIER_NON_COMPLIANT',
        errorMessage: 'Cannot assign WorkOrder to non-compliant supplier',
      };
    }
  }

  // 3. Guard: 'in_progress' requires check-in timestamp
  if (to === 'in_progress') {
    if (!context.checkInAt) {
      return {
        allowed: false,
        errorCode: 'CHECK_IN_REQUIRED',
        errorMessage: "WorkOrder requires a check-in timestamp before moving to 'in_progress'",
      };
    }
  }

  // 4. Guard: 'completed' requires completion notes and NTE cost validation
  if (to === 'completed') {
    if (!context.completionNotes || context.completionNotes.trim().length === 0) {
      return {
        allowed: false,
        errorCode: 'COMPLETION_NOTES_REQUIRED',
        errorMessage: "WorkOrder requires completion notes before moving to 'completed'",
      };
    }

    if (
      context.actualCostCents !== undefined &&
      context.actualCostCents !== null &&
      context.nteCents !== undefined &&
      context.nteCents !== null &&
      context.actualCostCents > context.nteCents &&
      !context.nteApproved
    ) {
      return {
        allowed: false,
        errorCode: 'NTE_EXCEEDED_WITHOUT_APPROVAL',
        errorMessage: `Actual cost (${context.actualCostCents} cents) exceeds NTE limit (${context.nteCents} cents) without supervisor approval`,
      };
    }
  }

  // 5. Guard: 'verified' requires a verifier actor
  if (to === 'verified') {
    if (!context.verifiedBy) {
      return {
        allowed: false,
        errorCode: 'VERIFIER_REQUIRED',
        errorMessage: "WorkOrder requires verifiedBy actor before moving to 'verified'",
      };
    }
  }

  return { allowed: true };
}
