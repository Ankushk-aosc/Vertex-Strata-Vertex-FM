import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  calculateAdjustedSlaTarget,
  calculateSlaTarget,
  type Priority,
  validateWorkOrderTransition,
  type WorkOrderStatus,
  type WorkOrderTransitionContext,
} from '@vertex/domain-kit';
import { sql } from 'kysely';
import { AuditService } from '../core/audit';
import { AppError } from '../core/errors';
import { OutboxService } from '../core/outbox';
import type { Tx } from '../core/request-context';
import { AssetsService } from './assets.service';
import { ComplianceService } from './compliance.service';

export interface WorkOrderRecord {
  id: string;
  tenant_id: string;
  number: string;
  type: 'reactive' | 'planned' | 'inspection' | 'project';
  property_id: string;
  location_id: string | null;
  asset_id: string | null;
  priority: Priority;
  category: string;
  trade: string | null;
  description: string;
  service_request_id: string | null;
  maintenance_schedule_id: string | null;
  sla_policy_id: string | null;
  response_due_at: string | null;
  complete_due_at: string | null;
  responded_at: string | null;
  completed_at: string | null;
  sla_paused_minutes: number;
  sla_state: 'ok' | 'at_risk' | 'breached' | 'met';
  nte_cents: number | null;
  cost_cents: number;
  under_warranty: boolean;
  status: WorkOrderStatus;
  hold_reason: string | null;
  checklist: unknown[];
  created_at: string;
  version: number;
}

export interface CreateWorkOrderInput {
  propertyId: string;
  category: string;
  description: string;
  priority?: Priority;
  type?: 'reactive' | 'planned' | 'inspection' | 'project';
  trade?: string;
  locationId?: string;
  assetId?: string;
  serviceRequestId?: string;
  maintenanceScheduleId?: string;
  nteCents?: number;
  checklist?: unknown[];
}

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
    private readonly complianceService: ComplianceService,
    private readonly assetsService: AssetsService,
  ) {}

  /**
   * Creates a Work Order with automatic SLA deadline calculation and warranty check (FT-FM-06).
   */
  async createWorkOrder(tx: Tx, tenantId: string, input: CreateWorkOrderInput): Promise<WorkOrderRecord> {
    const id = randomUUID();
    const type = input.type ?? 'reactive';
    const priority = input.priority ?? 'P3';
    const number = `WO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${id.slice(0, 6).toUpperCase()}`;
    const checklistJson = JSON.stringify(input.checklist ?? []);

    // 1. Warranty check if asset is provided
    let underWarranty = false;
    if (input.assetId) {
      const asset = await this.assetsService.getAsset(tx, tenantId, input.assetId);
      if (asset) underWarranty = asset.under_warranty;
    }

    // 2. SLA target calculation (D-10)
    const now = new Date();
    const sla = calculateSlaTarget(now, priority);

    const res = await sql<WorkOrderRecord>`
      INSERT INTO fm.work_orders (
        id, tenant_id, number, type, property_id, location_id, asset_id,
        priority, category, trade, description, service_request_id, maintenance_schedule_id,
        response_due_at, complete_due_at, nte_cents, under_warranty, status, checklist
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${number},
        ${type},
        ${input.propertyId}::uuid,
        ${input.locationId ? sql`${input.locationId}::uuid` : null},
        ${input.assetId ? sql`${input.assetId}::uuid` : null},
        ${priority},
        ${input.category},
        ${input.trade ?? null},
        ${input.description},
        ${input.serviceRequestId ? sql`${input.serviceRequestId}::uuid` : null},
        ${input.maintenanceScheduleId ? sql`${input.maintenanceScheduleId}::uuid` : null},
        ${sla.responseDue.toISOString()}::timestamptz,
        ${sla.resolutionDue.toISOString()}::timestamptz,
        ${input.nteCents ? sql`${input.nteCents}::bigint` : null},
        ${underWarranty},
        'new',
        ${checklistJson}::jsonb
      )
      RETURNING
        id, tenant_id, number, type, property_id, location_id, asset_id,
        priority, category, trade, description, service_request_id, maintenance_schedule_id,
        sla_policy_id, response_due_at::text as response_due_at, complete_due_at::text as complete_due_at,
        responded_at::text as responded_at, completed_at::text as completed_at,
        sla_paused_minutes, sla_state, nte_cents, cost_cents, under_warranty,
        status, hold_reason, checklist, created_at, version
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create work order');

    // Outbox event
    await this.outboxService.insert(tx, {
      type: 'fm.workorder.created',
      tenantId,
      subjectType: 'work_order',
      subjectId: id,
      payload: { id, number, priority, propertyId: input.propertyId, status: 'new' },
    });

    // Cryptographic audit writer
    await this.auditService.record(tx, {
      tenantId,
      action: 'work_order.created',
      entityType: 'work_order',
      entityId: id,
      after: { number, status: 'new', priority, underWarranty },
    });

    return row;
  }

  /**
   * Assigns a supplier to a Work Order with strict compliance gate check (FT-FM-13).
   */
  async assignSupplier(
    tx: Tx,
    tenantId: string,
    workOrderId: string,
    supplierId: string,
  ): Promise<WorkOrderRecord> {
    const wo = await this.getWorkOrder(tx, tenantId, workOrderId);
    if (!wo) throw new AppError(404, 'NOT_FOUND', { detail: `Work order ${workOrderId} not found` });

    // 1. Enforce Contractor Compliance Gate (FT-FM-13, FT-FM-14)
    const gate = await this.complianceService.isAssignable(tx, tenantId, supplierId, wo.property_id);
    if (!gate.assignable) {
      throw new AppError(422, gate.code ?? 'SUPPLIER_NON_COMPLIANT', {
        detail: gate.reason ?? 'Cannot assign supplier due to compliance restrictions',
      });
    }

    // 2. Validate transition with state machine
    const transitionCheck = validateWorkOrderTransition(wo.status, 'assigned', {
      supplierId,
      supplierCompliant: true,
    });
    if (!transitionCheck.allowed) {
      throw new AppError(409, transitionCheck.errorCode ?? 'INVALID_STATE_TRANSITION', {
        detail: transitionCheck.errorMessage,
      });
    }

    // 3. Create assignment record
    const assignmentId = randomUUID();
    await sql`
      INSERT INTO fm.assignments (
        id, tenant_id, work_order_id, assignee_type, supplier_id, status
      ) VALUES (
        ${assignmentId}::uuid,
        ${tenantId}::uuid,
        ${workOrderId}::uuid,
        'supplier',
        ${supplierId}::uuid,
        'offered'
      )
    `.execute(tx);

    // 4. Update Work Order status to assigned
    return this.applyStatusUpdate(tx, tenantId, wo, 'assigned', { supplierId });
  }

  /**
   * Transitions a Work Order to a new status enforcing SM-17 guards (FT-FM-08, FT-FM-10).
   */
  async transitionWorkOrder(
    tx: Tx,
    tenantId: string,
    workOrderId: string,
    toStatus: WorkOrderStatus,
    context: WorkOrderTransitionContext = {},
  ): Promise<WorkOrderRecord> {
    const wo = await this.getWorkOrder(tx, tenantId, workOrderId);
    if (!wo) throw new AppError(404, 'NOT_FOUND', { detail: `Work order ${workOrderId} not found` });

    // Validate transition against SM-17 graph & preconditions
    const validation = validateWorkOrderTransition(wo.status, toStatus, {
      ...context,
      nteCents: context.nteCents ?? wo.nte_cents,
    });

    if (!validation.allowed) {
      throw new AppError(409, validation.errorCode ?? 'INVALID_STATE_TRANSITION', {
        detail: validation.errorMessage,
      });
    }

    return this.applyStatusUpdate(tx, tenantId, wo, toStatus, context);
  }

  private async applyStatusUpdate(
    tx: Tx,
    tenantId: string,
    current: WorkOrderRecord,
    toStatus: WorkOrderStatus,
    context: WorkOrderTransitionContext,
  ): Promise<WorkOrderRecord> {
    const now = new Date();
    let completeDueAt = current.complete_due_at;
    let slaPausedMinutes = current.sla_paused_minutes;
    let holdReason = current.hold_reason;

    // SLA Clock adjustments (FT-FM-10)
    if (toStatus === 'on_hold') {
      holdReason = context.reason ?? 'Awaiting parts or access';
    } else if (current.status === 'on_hold' && toStatus === 'in_progress') {
      // Resumed from on_hold: adjust completion deadline
      if (current.complete_due_at) {
        // Find when it went on hold from work_order_events
        const lastHoldRes = await sql<{ occurred_at: string }>`
          SELECT occurred_at::text
          FROM fm.work_order_events
          WHERE work_order_id = ${current.id}::uuid AND to_status = 'on_hold'
          ORDER BY id DESC
          LIMIT 1
        `.execute(tx);

        const holdStart = lastHoldRes.rows[0]?.occurred_at ? new Date(lastHoldRes.rows[0].occurred_at) : now;
        const pausedMs = Math.max(0, now.getTime() - holdStart.getTime());
        const pausedMins = Math.round(pausedMs / (60 * 1000));
        slaPausedMinutes += pausedMins;

        const adjusted = calculateAdjustedSlaTarget(new Date(current.complete_due_at), holdStart, now);
        completeDueAt = adjusted.toISOString();
      }
      holdReason = null;
    }

    const res = await sql<WorkOrderRecord>`
      UPDATE fm.work_orders
      SET
        status = ${toStatus},
        complete_due_at = ${completeDueAt ? sql`${completeDueAt}::timestamptz` : null},
        sla_paused_minutes = ${slaPausedMinutes},
        hold_reason = ${holdReason},
        responded_at = ${toStatus === 'in_progress' && !current.responded_at ? sql`${now.toISOString()}::timestamptz` : sql`responded_at`},
        completed_at = ${toStatus === 'completed' ? sql`${now.toISOString()}::timestamptz` : sql`completed_at`},
        version = version + 1
      WHERE id = ${current.id}::uuid AND tenant_id = ${tenantId}::uuid
      RETURNING
        id, tenant_id, number, type, property_id, location_id, asset_id,
        priority, category, trade, description, service_request_id, maintenance_schedule_id,
        sla_policy_id, response_due_at::text as response_due_at, complete_due_at::text as complete_due_at,
        responded_at::text as responded_at, completed_at::text as completed_at,
        sla_paused_minutes, sla_state, nte_cents, cost_cents, under_warranty,
        status, hold_reason, checklist, created_at, version
    `.execute(tx);

    const updated = res.rows[0];
    if (!updated) throw new Error('Failed to update work order');

    // Insert into work_order_events timeline
    await sql`
      INSERT INTO fm.work_order_events (
        tenant_id, work_order_id, type, from_status, to_status, note
      ) VALUES (
        ${tenantId}::uuid,
        ${current.id}::uuid,
        'status_changed',
        ${current.status},
        ${toStatus},
        ${context.reason ?? null}
      )
    `.execute(tx);

    // Outbox event
    await this.outboxService.insert(tx, {
      type: 'fm.workorder.status_changed',
      tenantId,
      subjectType: 'work_order',
      subjectId: current.id,
      payload: {
        id: current.id,
        number: current.number,
        fromStatus: current.status,
        toStatus,
        version: updated.version,
      },
    });

    // Cryptographic audit writer (FT-SH-07)
    await this.auditService.record(tx, {
      tenantId,
      action: 'work_order.status_changed',
      entityType: 'work_order',
      entityId: current.id,
      before: { status: current.status, version: current.version },
      after: { status: toStatus, version: updated.version, holdReason },
    });

    return updated;
  }

  async getWorkOrder(tx: Tx, tenantId: string, workOrderId: string): Promise<WorkOrderRecord | null> {
    const res = await sql<WorkOrderRecord>`
      SELECT
        id, tenant_id, number, type, property_id, location_id, asset_id,
        priority, category, trade, description, service_request_id, maintenance_schedule_id,
        sla_policy_id, response_due_at::text as response_due_at, complete_due_at::text as complete_due_at,
        responded_at::text as responded_at, completed_at::text as completed_at,
        sla_paused_minutes, sla_state, nte_cents, cost_cents, under_warranty,
        status, hold_reason, checklist, created_at, version
      FROM fm.work_orders
      WHERE id = ${workOrderId}::uuid AND tenant_id = ${tenantId}::uuid
    `.execute(tx);

    return res.rows[0] ?? null;
  }
}
