import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { localDate, parseRRule, plannedOccurrences } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../../core/clock';
import { DB, TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { type Db, type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const PPM_GENERATOR_JOB = 'fm-ppm-generator';

export interface CreatePlanInput {
  name: string;
  targetType: 'asset' | 'asset_type_at_property' | 'location';
  targetId: string;
  propertyId: string;
  rrule: string;
  startDate?: string;
  leadDays?: number;
  durationMinutes?: number;
  checklist?: string[];
  defaultAssignee?: { userId?: string; vendorId?: string } | null;
  priority?: 'P1' | 'P2' | 'P3' | 'P4';
  trade?: string;
  isStatutory?: boolean;
  skipIfOpen?: boolean;
}

export const planDto = (r: Row) => ({
  id: r.id,
  name: r.name,
  targetType: r.target_type,
  targetId: r.target_id,
  propertyId: r.property_id,
  rrule: r.rrule,
  startDate: r.start_date instanceof Date ? r.start_date.toISOString().slice(0, 10) : String(r.start_date),
  leadDays: Number(r.lead_days),
  durationMinutes: Number(r.duration_minutes),
  checklist: r.checklist ?? [],
  defaultAssignee: r.default_assignee ?? null,
  priority: r.priority,
  trade: r.trade ?? null,
  isStatutory: Boolean(r.is_statutory),
  skipIfOpen: Boolean(r.skip_if_open),
  active: Boolean(r.active),
});

/** A plan's checklist (labels, or items from older rows) as work-order checklist items. */
function checklistItems(raw: unknown) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((x) => (typeof x === 'string' ? { label: x } : (x as { label?: string; required?: boolean })))
    .filter((x) => typeof x?.label === 'string' && x.label.length > 0)
    .map((x) => ({ id: randomUUID(), label: x.label as string, required: x.required ?? true, done: false }));
}

@Injectable()
export class PpmService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  /**
   * Plans on properties the caller reaches for fm.maintenanceplan.manage (tenant / region / property / client scope).
   * Out-of-reach plans are absent, so by-id loads 404 (docs/14-traceability/BACKEND_AUDIT.md S3).
   */
  private plansInReach() {
    const scope = scopeOf(currentContext()?.principal, 'fm.maintenanceplan.manage');
    return this.tx
      .selectFrom('fm.maintenance_plans as mp')
      .innerJoin('fm.properties as pp', 'pp.id', 'mp.property_id')
      .where((eb) => scopeWhere(eb, scope, { property: 'mp.property_id', region: 'pp.region_id', client: 'pp.client_id' }));
  }

  async listPlans(propertyId?: string) {
    let q = this.plansInReach().selectAll('mp');
    if (propertyId) q = q.where('mp.property_id', '=', propertyId);
    const rows = await q.orderBy('mp.name').execute();
    return { items: rows.map(planDto) };
  }

  async getPlan(id: string) {
    const row = await this.plansInReach().selectAll('mp').where('mp.id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound('Maintenance plan not found');
    return planDto(row);
  }

  async createPlan(input: CreatePlanInput) {
    const today = localDate(this.clock.now(), 'UTC');
    const startDate = input.startDate ?? today;
    try {
      parseRRule(input.rrule, startDate);
    } catch (e) {
      throw new AppError(422, 'VALIDATION_ERROR', { detail: e instanceof Error ? e.message : 'invalid RRULE' });
    }
    // BRD SF-07: the property must be in the caller's fm.maintenanceplan.manage reach (404, no enumeration), and an
    // asset or location target must be on that property.
    const scope = scopeOf(currentContext()?.principal, 'fm.maintenanceplan.manage');
    const prop = await this.tx
      .selectFrom('fm.properties')
      .select('id')
      .where('id', '=', input.propertyId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'id', region: 'region_id', client: 'client_id' }))
      .executeTakeFirst();
    if (!prop) throw Errors.notFound('Property not found');
    if (input.targetType === 'asset' || input.targetType === 'location') {
      const table = input.targetType === 'asset' ? 'fm.assets' : 'fm.locations';
      const target = await this.tx.selectFrom(table).select('id').where('id', '=', input.targetId).where('property_id', '=', input.propertyId).executeTakeFirst();
      if (!target) throw Errors.validation([{ path: '/targetId', code: 'NOT_FOUND', message: `${input.targetType} not found on this property` }]);
    }

    const id = randomUUID();
    const row = await this.tx
      .insertInto('fm.maintenance_plans')
      .values({
        id,
        tenant_id: this.tenantId,
        name: input.name,
        target_type: input.targetType,
        target_id: input.targetId,
        property_id: input.propertyId,
        rrule: input.rrule,
        start_date: startDate,
        lead_days: input.leadDays ?? 7,
        duration_minutes: input.durationMinutes ?? 60,
        checklist: JSON.stringify(input.checklist ?? []),
        default_assignee: input.defaultAssignee ? JSON.stringify(input.defaultAssignee) : null,
        priority: input.priority ?? 'P3',
        trade: input.trade ?? null,
        is_statutory: input.isStatutory ?? false,
        skip_if_open: input.skipIfOpen ?? true,
        active: true,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    await this.changes.record(
      this.tx,
      { action: 'fm.maintenance_plan.create', entityType: 'maintenance_plan', entityId: id, after: planDto(row) },
      { type: 'fm.maintenance_plan.created', subject: { type: 'maintenance_plan', id }, data: { planId: id } },
    );
    return planDto(row);
  }

  /**
   * Generates 52-week schedule occurrences for a maintenance plan and creates planned work orders
   * for any occurrence whose `generateOn <= today` (BR-FM-04 / BR-FM-05).
   */
  async generateForPlan(planId: string) {
    const plan = await this.plansInReach().selectAll('mp').where('mp.id', '=', planId).executeTakeFirst(); // BRD SF-07
    if (!plan) throw Errors.notFound('Maintenance plan not found');

    const tenant = await this.tx.selectFrom('platform.tenants').select('timezone').where('id', '=', this.tenantId).executeTakeFirst();
    const tz = tenant?.timezone ?? 'Australia/Brisbane';
    const today = localDate(this.clock.now(), tz);
    const anchor = plan.start_date instanceof Date ? plan.start_date.toISOString().slice(0, 10) : String(plan.start_date ?? today);

    const occs = plannedOccurrences(plan.rrule, anchor, today, Number(plan.lead_days));
    let schedulesCreated = 0;
    let workOrdersCreated = 0;
    let skipped = 0;

    for (const occ of occs) {
      const existing = await this.tx
        .selectFrom('fm.maintenance_schedules')
        .selectAll()
        .where('plan_id', '=', plan.id)
        .where('due_date', '=', occ.dueDate)
        .executeTakeFirst();

      let schedId = existing?.id as string | undefined;
      const schedStatus = (existing?.status as string | undefined) ?? 'planned';
      if (!existing) {
        schedId = randomUUID();
        await this.tx
          .insertInto('fm.maintenance_schedules')
          .values({ id: schedId, tenant_id: this.tenantId, plan_id: plan.id, due_date: occ.dueDate, status: 'planned' })
          .execute();
        schedulesCreated++;
      }

      if (schedStatus === 'planned' && occ.generateOn <= today && plan.active) {
        if (plan.skip_if_open) {
          // BR-FM-04: an open work order of an earlier occurrence of this plan (FIX-06: it matched any planned job on
          // the property whose description contained the plan name, so similarly named plans skipped each other).
          const openWo = await this.tx
            .selectFrom('fm.work_orders as w')
            .innerJoin('fm.maintenance_schedules as ms', 'ms.id', 'w.maintenance_schedule_id')
            .select('w.id')
            .where('ms.plan_id', '=', plan.id)
            .where('w.status', 'not in', ['completed', 'verified', 'closed', 'cancelled'])
            .executeTakeFirst();
          if (openWo) {
            await this.tx.updateTable('fm.maintenance_schedules').set({ status: 'skipped' }).where('id', '=', schedId!).execute();
            skipped++;
            continue;
          }
        }

        // defaultAssignee names a platform user; the assignment needs that user's fm.technicians row (the technician
        // reach and job list join on technicians.id). A user who is not an active technician leaves the WO unassigned.
        const defaultUserId = (plan.default_assignee as { userId?: string } | null)?.userId ?? null;
        const technician = defaultUserId
          ? await this.tx.selectFrom('fm.technicians').select('id').where('user_id', '=', defaultUserId).where('active', '=', true).executeTakeFirst()
          : undefined;
        const assigneeUserId = technician ? defaultUserId : null;
        const woId = randomUUID();
        const woNumber = `PPM-${today.replace(/-/g, '')}-${woId.slice(0, 6).toUpperCase()}`;
        await this.tx
          .insertInto('fm.work_orders')
          .values({
            id: woId,
            tenant_id: this.tenantId,
            number: woNumber,
            type: 'planned',
            property_id: plan.property_id,
            asset_id: plan.target_type === 'asset' ? plan.target_id : null,
            location_id: plan.target_type === 'location' ? plan.target_id : null,
            priority: plan.priority,
            category: plan.is_statutory ? 'statutory' : 'preventive',
            trade: plan.trade,
            description: `[PPM] ${plan.name} (due ${occ.dueDate})`,
            maintenance_schedule_id: schedId,
            status: assigneeUserId ? 'assigned' : 'new',
            // Work orders hold {id, label, required, done}; plans store labels (FIX-06: copied as strings, so required
            // items could not be ticked and the completion guard passed trivially).
            checklist: JSON.stringify(checklistItems(plan.checklist)),
            // Planned work is due by the end of the occurrence's due date in the tenant's time zone (KPI-FM-05 "done
            // by due"); it has no response target.
            complete_due_at: sql<Date>`((${occ.dueDate}::date + 1)::timestamp AT TIME ZONE ${tz}) - interval '1 second'`,
          })
          .execute();
        await this.tx.insertInto('fm.work_order_events').values({ tenant_id: this.tenantId, work_order_id: woId, type: 'created', to_status: 'new', actor_id: 'system' }).execute();
        await this.changes.record(
          this.tx,
          { action: 'fm.workorder.create', entityType: 'work_order', entityId: woId, after: { number: woNumber, type: 'planned', planId: plan.id, dueDate: occ.dueDate } },
          { type: 'fm.workorder.created', subject: { type: 'work_order', id: woId }, data: { workOrderId: woId, propertyId: plan.property_id, priority: plan.priority, planId: plan.id, serviceRequestId: null } },
        );
        if (technician && assigneeUserId) {
          await this.tx
            .insertInto('fm.assignments')
            .values({
              id: randomUUID(),
              tenant_id: this.tenantId,
              work_order_id: woId,
              assignee_type: 'technician',
              technician_id: technician.id,
              status: 'offered',
            })
            .execute();
          await this.changes.record(
            this.tx,
            { action: 'fm.workorder.assign', entityType: 'work_order', entityId: woId, after: { assigneeUserId } },
            { type: 'fm.workorder.assigned', subject: { type: 'work_order', id: woId }, data: { workOrderId: woId, assigneeUserId } },
          );
        }
        await this.tx.updateTable('fm.maintenance_schedules').set({ status: 'generated', work_order_id: woId }).where('id', '=', schedId!).execute();
        workOrdersCreated++;
      }
    }

    await this.changes.record(
      this.tx,
      { action: 'fm.maintenance_plan.generate', entityType: 'maintenance_plan', entityId: planId, after: { schedulesCreated, workOrdersCreated, skipped } },
      { type: 'fm.maintenance_plan.generated', subject: { type: 'maintenance_plan', id: planId }, data: { planId, schedulesCreated, workOrdersCreated, skipped } },
    );
    return { planId, schedulesCreated, workOrdersCreated, skipped };
  }

  /** Returns the 52-week planner occurrences across active plans, optionally filtered by propertyId. */
  async planner52Week(propertyId?: string) {
    const today = localDate(this.clock.now(), 'UTC');
    const endRes = await sql<{ d: string }>`SELECT (${today}::date + interval '364 days')::date::text AS d`.execute(this.tx);
    const endDate = endRes.rows[0]?.d ?? today;

    const scope = scopeOf(currentContext()?.principal, 'fm.maintenanceplan.manage');
    let q = this.tx
      .selectFrom('fm.maintenance_schedules as s')
      .innerJoin('fm.maintenance_plans as p', 'p.id', 's.plan_id')
      .innerJoin('fm.properties as pr', 'pr.id', 'p.property_id')
      .where((eb) => scopeWhere(eb, scope, { property: 'p.property_id', region: 'pr.region_id', client: 'pr.client_id' }))
      .select(['s.id', 's.plan_id', 's.due_date', 's.status', 's.work_order_id', 'p.name as plan_name', 'p.property_id', 'p.duration_minutes', 'p.priority', 'p.trade', 'p.is_statutory'])
      .where('s.due_date', '>=', today)
      .where('s.due_date', '<=', endDate);
    if (propertyId) q = q.where('p.property_id', '=', propertyId);

    const rows = await q.orderBy('s.due_date').execute();
    const addDaysUtc = (iso: string, days: number) => {
      const d = new Date(`${iso}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    const items = rows.map((r) => ({
      scheduleId: r.id,
      planId: r.plan_id,
      planName: r.plan_name,
      propertyId: r.property_id,
      dueDate: r.due_date instanceof Date ? r.due_date.toISOString().slice(0, 10) : String(r.due_date),
      status: r.status,
      workOrderId: r.work_order_id ?? null,
      durationMinutes: Number(r.duration_minutes),
      priority: r.priority,
      trade: r.trade ?? null,
      isStatutory: Boolean(r.is_statutory),
    }));
    const startMs = Date.parse(`${today}T00:00:00Z`);
    const weeks = Array.from({ length: 52 }, (_, weekIndex) => ({
      weekIndex,
      weekStart: addDaysUtc(today, weekIndex * 7),
      weekEnd: addDaysUtc(today, weekIndex * 7 + 6),
      totalMinutes: 0,
      totalHours: 0,
      items: [] as typeof items,
    }));
    for (const it of items) {
      const idx = Math.floor((Date.parse(`${it.dueDate}T00:00:00Z`) - startMs) / (7 * 86_400_000));
      const bucket = weeks[Math.max(0, Math.min(51, idx))]!;
      bucket.items.push(it);
      bucket.totalMinutes += it.durationMinutes;
    }
    for (const w of weeks) w.totalHours = Number((w.totalMinutes / 60).toFixed(2));
    return {
      from: today,
      to: endDate,
      weeks,
      items,
    };
  }
}

@Injectable()
export class PpmGeneratorJob {
  readonly name = PPM_GENERATOR_JOB;
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly ppm: PpmService,
  ) {}

  async run() {
    const tenants = await this.db
      .selectFrom('platform.tenants')
      .select('id')
      .where('status', '=', 'active')
      .where(sql<boolean>`'fm' = ANY(products)`)
      .execute();
    let plansProcessed = 0;
    let workOrdersCreated = 0;
    for (const t of tenants) {
      await this.tenantTx.run(
        async (trx) => {
          const plans = await trx.selectFrom('fm.maintenance_plans').select('id').where('active', '=', true).execute();
          for (const p of plans) {
            const res = await this.ppm.generateForPlan(p.id);
            plansProcessed++;
            workOrdersCreated += res.workOrdersCreated;
          }
        },
        { tenantId: t.id as string },
      );
    }
    return { tenants: tenants.length, plansProcessed, workOrdersCreated };
  }
}
