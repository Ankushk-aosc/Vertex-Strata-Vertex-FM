import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../core/audit';
import { AppError } from '../core/errors';
import { OutboxService } from '../core/outbox';
import type { Tx } from '../core/request-context';

export interface VariationRequestInput {
  tenantId: string;
  workOrderId: string;
  requesterId: string;
  currentCostCents: number;
  requestedCostCents: number;
  nteLimitCents: number;
  reason: string;
}

export interface VariationApprovalResult {
  approvalId: string;
  workOrderId: string;
  approved: boolean;
  reviewerId: string;
  reviewedAt: string;
  adjustedCostCents?: number;
}

/**
 * Service managing Work Order cost variation requests and Not-To-Exceed (NTE) limit approvals (VX-045).
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Raises a cost variation request when actual or estimated cost exceeds NTE limit.
   */
  async requestVariation(tx: Tx, input: VariationRequestInput): Promise<{ id: string; status: 'awaiting_approval' }> {
    if (input.requestedCostCents <= input.nteLimitCents) {
      throw new AppError(400, 'VARIATION_NOT_REQUIRED', {
        detail: `Requested cost (${input.requestedCostCents}) does not exceed NTE limit (${input.nteLimitCents})`,
      });
    }

    const approvalId = randomUUID();
    const now = new Date().toISOString();

    // In a full schema, this persists to fm.work_order_approvals or platform.approvals
    await this.audit.record(tx, {
      tenantId: input.tenantId,
      actorType: 'user',
      actorId: input.requesterId,
      action: 'work_order.variation_requested',
      entityType: 'work_order',
      entityId: input.workOrderId,
      after: {
        approvalId,
        nteLimitCents: input.nteLimitCents,
        requestedCostCents: input.requestedCostCents,
        reason: input.reason,
      },
    });

    await this.outbox.insert(tx, {
      tenantId: input.tenantId,
      type: 'work_order.variation_requested',
      subjectType: 'work_order',
      subjectId: input.workOrderId,
      payload: {
        approvalId,
        workOrderId: input.workOrderId,
        requestedCostCents: input.requestedCostCents,
        reason: input.reason,
        requestedAt: now,
      },
    });

    return { id: approvalId, status: 'awaiting_approval' };
  }

  /**
   * Resolves a variation approval (Approve or Reject).
   */
  async resolveVariation(
    tx: Tx,
    tenantId: string,
    approvalId: string,
    workOrderId: string,
    reviewerId: string,
    approved: boolean,
    approvedCostCents?: number,
  ): Promise<VariationApprovalResult> {
    const reviewedAt = new Date().toISOString();

    await this.audit.record(tx, {
      tenantId,
      actorType: 'user',
      actorId: reviewerId,
      action: approved ? 'work_order.variation_approved' : 'work_order.variation_rejected',
      entityType: 'work_order',
      entityId: workOrderId,
      after: {
        approvalId,
        approved,
        approvedCostCents,
        reviewedAt,
      },
    });

    await this.outbox.insert(tx, {
      tenantId,
      type: approved ? 'work_order.variation_approved' : 'work_order.variation_rejected',
      subjectType: 'work_order',
      subjectId: workOrderId,
      payload: {
        approvalId,
        workOrderId,
        approved,
        approvedCostCents,
        reviewedAt,
      },
    });

    return {
      approvalId,
      workOrderId,
      approved,
      reviewerId,
      reviewedAt,
      adjustedCostCents: approved ? approvedCostCents : undefined,
    };
  }
}
