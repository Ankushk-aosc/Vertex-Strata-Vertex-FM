/**
 * Strata Works rules (BACKEND_AUDIT M2; WF-10; docs/03-strata/PROCUREMENT_AND_INVOICES.md). Pure, so they are unit
 * tested apart from the database.
 */

/** BR-ST-17 default: at least two received quotes when the estimate is above $5,000 (configurable per scheme). */
export const DEFAULT_MULTIPLE_QUOTES_ABOVE_CENTS = 500_000;
export const MIN_QUOTES_ABOVE_THRESHOLD = 2;

export type WorkOrderStatus = 'draft' | 'issued' | 'accepted' | 'completed' | 'invoiced' | 'closed' | 'cancelled';

/** Works-order states (PROCUREMENT_AND_INVOICES.md): draft → issued → accepted → completed → invoiced → closed | cancelled. */
export const STAFF_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  draft: ['issued', 'cancelled'],
  issued: ['accepted', 'cancelled'],
  accepted: ['completed', 'cancelled'],
  completed: ['invoiced', 'closed'],
  invoiced: ['closed'],
  closed: [],
  cancelled: [],
};

/** A contractor accepts and completes its own works orders only (RBAC.md: strata.workorder.manage "O(accept/complete)"). */
export const CONTRACTOR_TRANSITIONS: Partial<Record<WorkOrderStatus, WorkOrderStatus[]>> = {
  issued: ['accepted'],
  accepted: ['completed'],
};

export function canTransition(from: WorkOrderStatus, to: WorkOrderStatus, actor: 'staff' | 'contractor'): boolean {
  const allowed = actor === 'staff' ? STAFF_TRANSITIONS[from] : (CONTRACTOR_TRANSITIONS[from] ?? []);
  return allowed.includes(to);
}

/**
 * BR-ST-17: how many received quotes acceptance needs. The request's estimate decides; without one, the quote being
 * accepted stands in for it.
 */
export function quotesRequired(estimateCents: number | null, acceptedTotalCents: number, multipleQuotesAboveCents = DEFAULT_MULTIPLE_QUOTES_ABOVE_CENTS): number {
  return (estimateCents ?? acceptedTotalCents) > multipleQuotesAboveCents ? MIN_QUOTES_ABOVE_THRESHOLD : 1;
}

/**
 * Acceptance above the scheme's committee threshold needs committee approval (PROCUREMENT_AND_INVOICES.md "may require
 * committee approval"; the same threshold as invoices, BR-ST-14, so an awarded works order covers the invoice that
 * follows it). At or below it, the strata manager's acceptance is final.
 */
export function needsCommitteeApproval(totalCents: number, committeeThresholdCents: number): boolean {
  return totalCents > committeeThresholdCents;
}
