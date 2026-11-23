import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { generateOccurrences, isJobDueForGeneration, type RRuleFrequency } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { AuditService } from '../core/audit';
import { OutboxService } from '../core/outbox';
import type { Tx } from '../core/request-context';
import { WorkOrdersService } from './work-orders.service';

export interface MaintenancePlanRecord {
  id: string;
  tenant_id: string;
  name: string;
  target_type: 'asset' | 'asset_type_at_property' | 'location';
  target_id: string;
  property_id: string;
  rrule: string;
  lead_days: number;
  duration_minutes: number;
  priority: 'P1' | 'P2' | 'P3' | 'P4';
  trade: string | null;
  active: boolean;
}

export interface MaintenanceScheduleRecord {
  id: string;
  tenant_id: string;
  plan_id: string;
  due_date: string;
  status: 'planned' | 'generated' | 'skipped' | 'completed';
  work_order_id: string | null;
}

export interface WeeklyWorkloadBucket {
  weekNumber: number;
  startDate: string;
  tradeTotals: Record<string, number>; // trade -> total hours
  totalHours: number;
  jobCount: number;
}

@Injectable()
export class MaintenancePlannerService {
  constructor(
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
    private readonly workOrdersService: WorkOrdersService,
  ) {}

  /**
   * Registers a Planned Preventive Maintenance (PPM) plan.
   */
  async createMaintenancePlan(
    tx: Tx,
    tenantId: string,
    input: {
      name: string;
      targetType: 'asset' | 'asset_type_at_property' | 'location';
      targetId: string;
      propertyId: string;
      rrule: string;
      frequency?: RRuleFrequency;
      leadDays?: number;
      durationMinutes?: number;
      trade?: string;
      priority?: 'P1' | 'P2' | 'P3' | 'P4';
    },
  ): Promise<MaintenancePlanRecord> {
    const id = randomUUID();

    const res = await sql<MaintenancePlanRecord>`
      INSERT INTO fm.maintenance_plans (
        id, tenant_id, name, target_type, target_id, property_id,
        rrule, lead_days, duration_minutes, trade, priority, active
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.name},
        ${input.targetType},
        ${input.targetId}::uuid,
        ${input.propertyId}::uuid,
        ${input.rrule},
        ${input.leadDays ?? 7},
        ${input.durationMinutes ?? 60},
        ${input.trade ?? null},
        ${input.priority ?? 'P3'},
        true
      )
      RETURNING id, tenant_id, name, target_type, target_id, property_id, rrule, lead_days, duration_minutes, priority, trade, active
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create maintenance plan');
    return row;
  }

  /**
   * Generates 52-week maintenance schedules based on RRULE (FT-FM-04).
   * Idempotent: safe to run multiple times without duplicate schedule rows (ON CONFLICT DO NOTHING).
   */
  async generate52WeekSchedules(
    tx: Tx,
    tenantId: string,
    planId: string,
    startDate: Date = new Date(),
    frequency: RRuleFrequency = 'monthly',
  ): Promise<number> {
    const dates = generateOccurrences({
      startDate,
      frequency,
      horizonWeeks: 52,
    });

    let insertedCount = 0;

    for (const d of dates) {
      const id = randomUUID();
      const dateStr = d.toISOString().slice(0, 10);

      const res = await sql`
        INSERT INTO fm.maintenance_schedules (
          id, tenant_id, plan_id, due_date, status
        ) VALUES (
          ${id}::uuid,
          ${tenantId}::uuid,
          ${planId}::uuid,
          ${dateStr}::date,
          'planned'
        )
        ON CONFLICT (plan_id, due_date) DO NOTHING
      `.execute(tx);

      if (res.numAffectedRows && res.numAffectedRows > 0n) {
        insertedCount++;
      }
    }

    return insertedCount;
  }

  /**
   * Evaluates due planned schedules and triggers creation of planned Work Orders (FT-FM-04).
   */
  async runDailyPpmJob(tx: Tx, tenantId: string, asOfDate: Date = new Date()): Promise<number> {
    const dueSchedules = await sql<{
      schedule_id: string;
      plan_id: string;
      due_date: string;
      property_id: string;
      target_type: string;
      target_id: string;
      trade: string | null;
      priority: 'P1' | 'P2' | 'P3' | 'P4';
      lead_days: number;
      name: string;
    }>`
      SELECT
        s.id as schedule_id, s.plan_id, s.due_date::text,
        p.property_id, p.target_type, p.target_id, p.trade, p.priority, p.lead_days, p.name
      FROM fm.maintenance_schedules s
      JOIN fm.maintenance_plans p ON p.id = s.plan_id
      WHERE s.tenant_id = ${tenantId}::uuid
        AND s.status = 'planned'
        AND p.active = true
    `.execute(tx);

    let generatedCount = 0;

    for (const item of dueSchedules.rows) {
      const dueDate = new Date(item.due_date);
      if (isJobDueForGeneration(dueDate, item.lead_days, asOfDate)) {
        // Create planned work order
        const wo = await this.workOrdersService.createWorkOrder(tx, tenantId, {
          propertyId: item.property_id,
          type: 'planned',
          category: 'preventive_maintenance',
          trade: item.trade ?? undefined,
          priority: item.priority,
          description: `Planned Preventive Maintenance: ${item.name}`,
          assetId: item.target_type === 'asset' ? item.target_id : undefined,
          locationId: item.target_type === 'location' ? item.target_id : undefined,
          maintenanceScheduleId: item.schedule_id,
        });

        // Mark schedule as generated
        await sql`
          UPDATE fm.maintenance_schedules
          SET status = 'generated', work_order_id = ${wo.id}::uuid
          WHERE id = ${item.schedule_id}::uuid AND tenant_id = ${tenantId}::uuid
        `.execute(tx);

        generatedCount++;
      }
    }

    return generatedCount;
  }

  /**
   * 52-Week Maintenance Planner workload aggregation (FT-FM-05).
   * Aggregates future workload buckets (hours by trade) over 52 weeks.
   */
  async get52WeekPlanner(tx: Tx, tenantId: string, propertyId: string): Promise<WeeklyWorkloadBucket[]> {
    const schedules = await sql<{
      due_date: string;
      duration_minutes: number;
      trade: string | null;
    }>`
      SELECT s.due_date::text, p.duration_minutes, COALESCE(p.trade, 'general') as trade
      FROM fm.maintenance_schedules s
      JOIN fm.maintenance_plans p ON p.id = s.plan_id
      WHERE s.tenant_id = ${tenantId}::uuid
        AND p.property_id = ${propertyId}::uuid
        AND s.due_date >= CURRENT_DATE
        AND s.due_date < CURRENT_DATE + interval '52 weeks'
      ORDER BY s.due_date ASC
    `.execute(tx);

    const buckets: WeeklyWorkloadBucket[] = [];
    const today = new Date();

    for (let w = 0; w < 52; w++) {
      const weekStart = new Date(today.getTime() + w * 7 * 24 * 60 * 60 * 1000);
      const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);

      const inWeek = schedules.rows.filter((s) => {
        const d = new Date(s.due_date);
        return d >= weekStart && d < weekEnd;
      });

      const tradeTotals: Record<string, number> = {};
      let totalMinutes = 0;

      for (const item of inWeek) {
        const trade = item.trade ?? 'general';
        const hours = (item.duration_minutes ?? 60) / 60;
        tradeTotals[trade] = (tradeTotals[trade] ?? 0) + hours;
        totalMinutes += item.duration_minutes ?? 60;
      }

      buckets.push({
        weekNumber: w + 1,
        startDate: weekStart.toISOString().slice(0, 10),
        tradeTotals,
        totalHours: totalMinutes / 60,
        jobCount: inWeek.length,
      });
    }

    return buckets;
  }
}
