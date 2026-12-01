/**
 * FM service requests, triage and the work order lifecycle (VX-043; docs/03-fm/WORK_MANAGEMENT.md, WF-17..19,
 * SM-16/SM-17, BR-FM-01..03/07/08/11).
 *
 * - Service requests: staff, portal and api sources. An api request carrying an externalId is idempotent per provider
 *   (INT-T-12, via platform.external_refs): the second call returns the existing request.
 * - Triage sets priority/category/asset and (convert=true) creates the WorkOrder with SLA due times from the property's
 *   SLA policy and business calendar (PROPOSED defaults when none are configured, decision D-10) and the warranty flag.
 * - Transitions go through the SM-17 machine (fm/domain/work-order.ts). Each carries a clientEventId and is applied
 *   at most once (fm.work_order_events.client_event_id is unique), so offline replays are safe.
 * - on_hold pauses the SLA clock (BR-FM-02): completion due is recomputed from the recorded pauses.
 * - Technicians and contractors only reach work orders assigned to them (BR-FM-11, RBAC-N04): out of reach is 404.
 *
 * PROPOSED (flagged in Plane): the evidence-required categories (BR-FM-08 names the rule, not the categories) come from
 * tenant setting fm.evidenceRequiredCategories, default ["plumbing", "electrical"]; check-in is its own endpoint.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type BusinessCalendar, WEEKDAYS_8_TO_5, localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { can } from '../../auth/rbac/rbac';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { GRANTS, type PermissionKey } from '../../auth/rbac/catalog.generated';
import { ApprovalsService, type ApproverScope } from '../../common/approvals/approvals.service';
import { SuppliersService } from '../../common/suppliers/suppliers.service';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Principal, type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { DEFAULT_SLA_MATRIX, type Pause, type Priority, type SlaTarget, clockFor, dueWithPauses, slaState } from '../domain/sla';
import { type WorkOrderStatus, transitionWorkOrder } from '../domain/work-order';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const OPEN_STATUSES: WorkOrderStatus[] = ['new', 'assigned', 'accepted', 'declined', 'in_progress', 'on_hold', 'awaiting_approval'];
export const DEFAULT_EVIDENCE_CATEGORIES = ['plumbing', 'electrical'];

export interface ServiceRequestInput {
  propertyId: string;
  locationId?: string;
  assetId?: string;
  category: string;
  description: string;
  source?: 'staff' | 'portal' | 'email' | 'api';
  requesterContactId?: string;
  accessConsent?: { granted: boolean; window?: string };
  /** api source: the provider's id for the request (INT-T-12). */
  external?: { provider: string; externalId: string };
}

export interface TriageInput {
  priority: Priority;
  category: string;
  assetId?: string;
  convert?: boolean;
  nteCents?: number;
  trade?: string;
}

export interface WorkOrderInput {
  propertyId: string;
  locationId?: string;
  assetId?: string;
  priority: Priority;
  category: string;
  trade?: string;
  description: string;
  type?: 'reactive' | 'planned' | 'inspection' | 'project';
  nteCents?: number;
  checklist?: Array<{ label: string; required?: boolean }>;
}

export interface TransitionInput {
  to: WorkOrderStatus;
  clientEventId: string;
  reason?: string;
  note?: string;
  geo?: { lat: number; lng: number };
  occurredAt?: string;
}

export const serviceRequestDto = (r: Row) => ({
  id: r.id,
  number: r.number,
  propertyId: r.property_id,
  locationId: r.location_id,
  assetId: r.asset_id,
  source: r.source,
  requesterContactId: r.requester_contact_id,
  category: r.category,
  description: r.description,
  accessConsent: r.access_consent,
  status: r.status,
  workOrderId: r.work_order_id,
  createdAt: r.created_at,
});

const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());

export const workOrderDto = (r: Row, currency = 'AUD') => ({
  id: r.id,
  number: r.number,
  type: r.type,
  propertyId: r.property_id,
  locationId: r.location_id,
  assetId: r.asset_id,
  priority: r.priority,
  category: r.category,
  trade: r.trade,
  description: r.description,
  serviceRequestId: r.service_request_id,
  status: r.status,
  holdReason: r.hold_reason,
  // Documented contract fields (OPENAPI WorkOrder); `sla` adds the detail.
  responseDueAt: iso(r.response_due_at),
  completeDueAt: iso(r.complete_due_at),
  slaState: r.sla_state,
  sla: { responseDueAt: iso(r.response_due_at), completeDueAt: iso(r.complete_due_at), respondedAt: iso(r.responded_at), completedAt: iso(r.completed_at), state: r.sla_state, pausedMinutes: r.sla_paused_minutes },
  nte: r.nte_cents == null ? null : { amountCents: Number(r.nte_cents), currency },
  cost: { amountCents: Number(r.cost_cents ?? 0), currency },
  underWarranty: r.under_warranty,
  checklist: r.checklist,
  assignment: r.assignment ?? (r.assignee_name ? { assigneeName: r.assignee_name } : null),
  createdAt: iso(r.created_at),
  version: r.version,
});

/** Does any of the principal's roles grant `permission` with "own" access (technician / contractor)? */
function ownAccess(principal: Principal | undefined, permission: PermissionKey) {
  return (principal?.roles ?? []).some((a) => (GRANTS as Record<string, Partial<Record<string, { access: string }>>>)[a.role]?.[permission]?.access === 'own');
}

@Injectable()
export class WorkOrdersService implements OnModuleInit {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly suppliers: SuppliersService,
    private readonly approvals: ApprovalsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** VX-045: the outcome of a variation approval moves the work order on (FT-FM-15). */
  onModuleInit() {
    this.approvals.registerHandler('variation', async (request, decision) => {
      const wo = await this.load(request.subject_id as string, { skipScope: true });
      if (wo.status !== 'awaiting_approval') return;
      const back = ((request.context as Row)?.statusBeforeApproval ?? 'new') as 'new' | 'in_progress';
      if (decision === 'approve') {
        const to = transitionWorkOrder('awaiting_approval', back, { ...this.ctx(wo), statusBeforeApproval: back });
        await this.setStatus(wo, to, { type: 'variation_approved', note: `approved ${request.amount_cents} cents` }, { nte_cents: request.amount_cents });
        await this.record('fm.workorder.variation_approved', wo.id, { status: to, nteCents: Number(request.amount_cents) }, { workOrderId: wo.id, approvalId: request.id });
      } else {
        const to = transitionWorkOrder('awaiting_approval', 'cancelled', this.ctx(wo));
        await this.setStatus(wo, to, { type: 'variation_rejected', note: (request.comment as string) ?? undefined });
        await this.record('fm.workorder.cancelled', wo.id, { status: to }, { workOrderId: wo.id, approvalId: request.id, reason: 'variation_rejected' });
      }
    });
  }

  /**
   * POST /fm/work-orders/{id}/approval-requests (VX-045, BR-FM-09): a cost estimate above the NTE puts the work order in
   * awaiting_approval and asks the property's client (fm_client scoped to that client) to approve the variation; for a
   * property with no client, an fm_manager decides (PROPOSED, flagged).
   */
  async requestVariation(id: string, input: { costEstimateCents: number; reason?: string }) {
    const wo = await this.load(id, { permission: 'fm.workorder.manage' });
    const from = wo.status as WorkOrderStatus;
    if (from !== 'new' && from !== 'in_progress') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `A ${from} work order cannot request a variation` });
    const to = transitionWorkOrder(from, 'awaiting_approval', { ...this.ctx(wo), costEstimateCents: input.costEstimateCents, nteCents: wo.nte_cents == null ? null : Number(wo.nte_cents) });
    const p = await this.tx.selectFrom('fm.properties').select(['client_id', 'name']).where('id', '=', wo.property_id).executeTakeFirstOrThrow();
    const scope: ApproverScope = p.client_id ? { roles: ['fm_client'], scopeType: 'client', scopeId: p.client_id as string } : { roles: ['fm_manager'], scopeType: 'tenant' };
    const approval = await this.approvals.request({
      subjectType: 'variation',
      subjectId: id,
      amountCents: input.costEstimateCents,
      title: `Variation for ${wo.number} at ${p.name}`,
      approverScope: scope,
      context: { statusBeforeApproval: from, workOrderNumber: wo.number, reason: input.reason ?? null, nteCents: wo.nte_cents == null ? null : Number(wo.nte_cents) },
    });
    await this.setStatus(wo, to, { type: 'variation_requested', note: input.reason });
    const after = await this.get(id, { skipScope: true });
    await this.record('fm.workorder.awaiting_approval', id, after, { workOrderId: id, approvalId: approval.id, costEstimateCents: input.costEstimateCents }, workOrderDto(wo));
    return { workOrder: after, approval };
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId() {
    return this.tenantTx.currentTenantId();
  }

  private get principal() {
    return currentContext()?.principal;
  }

  private record(action: string, id: string, after: unknown, data: Record<string, unknown>, before?: unknown, entityType = 'work_order') {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  async tenant(): Promise<{ timezone: string; currency: string; settings: Row }> {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency', 'settings']).where('id', '=', this.tenantId).executeTakeFirst();
    return { timezone: (t?.timezone as string) ?? 'Australia/Brisbane', currency: ((t?.currency as string) ?? 'AUD').trim(), settings: (t?.settings as Row) ?? {} };
  }

  /** Next WO-000123 / SR-000123 number for the tenant (serialised per tenant and prefix). */
  private async nextNumber(table: 'fm.work_orders' | 'common.service_requests', prefix: string) {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`${this.tenantId}:${prefix}`}))`.execute(this.tx);
    const r = await sql<{ n: number }>`SELECT coalesce(max(substring(number from ${prefix.length + 2}::int)::int), 0) + 1 AS n FROM ${sql.table(table)} WHERE number LIKE ${`${prefix}-%`}`.execute(this.tx);
    return `${prefix}-${String(r.rows[0]!.n).padStart(6, '0')}`;
  }

  /** The property the caller can reach for `permission` (404 otherwise), with its client, region, flags and SLA set-up. */
  private async property(propertyId: string, permission: PermissionKey, path = '/propertyId') {
    const scope = scopeOf(this.principal, permission);
    const p = await this.tx
      .selectFrom('fm.properties')
      .selectAll()
      .where('id', '=', propertyId)
      .where('deleted_at', 'is', null)
      .where((eb) => (ownAccess(this.principal, permission) && !scope.all ? sql<boolean>`true` : scopeWhere(eb, scope, { property: 'id', region: 'region_id', client: 'client_id' })))
      .executeTakeFirst();
    if (!p) throw Errors.validation([{ path, code: 'NOT_FOUND', message: 'property not found' }]);
    return p as Row;
  }

  private async checkPlacement(propertyId: string, locationId?: string | null, assetId?: string | null) {
    if (locationId) {
      const l = await this.tx.selectFrom('fm.locations').select('property_id').where('id', '=', locationId).executeTakeFirst();
      if (!l) throw Errors.validation([{ path: '/locationId', code: 'NOT_FOUND', message: 'location not found' }]);
      if (l.property_id !== propertyId) throw new AppError(422, 'LOCATION_PROPERTY_MISMATCH', { detail: 'The location belongs to another property' });
    }
    if (assetId) {
      const a = await this.tx.selectFrom('fm.assets').select(['property_id', 'warranty_expiry']).where('id', '=', assetId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!a) throw Errors.validation([{ path: '/assetId', code: 'NOT_FOUND', message: 'asset not found' }]);
      if (a.property_id !== propertyId) throw new AppError(422, 'ASSET_PROPERTY_MISMATCH', { detail: 'The asset belongs to another property' });
      return a as Row;
    }
    return null;
  }

  // ---------------------------------------------------------------- SLA set-up

  /** The property's SLA policy targets and business calendar; PROPOSED defaults (BR-FM-01, D-10) when not configured. */
  async slaSetup(property: Row): Promise<{ policyId: string | null; matrix: Record<Priority, SlaTarget>; calendar: BusinessCalendar }> {
    const t = await this.tenant();
    let policy: Row | undefined;
    if (property.sla_policy_id) policy = await this.tx.selectFrom('fm.sla_policies').selectAll().where('id', '=', property.sla_policy_id).executeTakeFirst();
    policy ??= await this.tx.selectFrom('fm.sla_policies').selectAll().orderBy(sql`name = 'Standard'`, 'desc').orderBy('name').executeTakeFirst();
    const matrix = { ...DEFAULT_SLA_MATRIX };
    for (const target of (policy?.targets as Row[] | undefined) ?? []) {
      matrix[target.priority as Priority] = { responseMinutes: target.response_minutes, completionMinutes: target.completion_minutes, clock: target.clock === '24x7' ? '24x7' : 'business' };
    }
    const calendarId = property.calendar_id ?? policy?.calendar_id;
    let cal: Row | undefined;
    if (calendarId) cal = await this.tx.selectFrom('fm.business_calendars').selectAll().where('id', '=', calendarId).executeTakeFirst();
    cal ??= await this.tx.selectFrom('fm.business_calendars').selectAll().orderBy('name').executeTakeFirst();
    const calendar: BusinessCalendar = cal
      ? { timeZone: cal.timezone, weekly: cal.weekly_hours, holidays: ((cal.holidays as Array<string | Date>) ?? []).map((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d))) }
      : WEEKDAYS_8_TO_5(t.timezone);
    return { policyId: (policy?.id as string) ?? null, matrix, calendar };
  }

  private async pauses(workOrderId: string): Promise<Pause[]> {
    const rows = await this.tx.selectFrom('fm.sla_events').select(['type', 'occurred_at']).where('work_order_id', '=', workOrderId).where('type', 'in', ['paused', 'resumed']).orderBy('occurred_at').orderBy('id').execute();
    const out: Pause[] = [];
    for (const r of rows) {
      if (r.type === 'paused') out.push({ from: new Date(r.occurred_at as string), to: this.clock.now() });
      else if (out.length) out[out.length - 1]!.to = new Date(r.occurred_at as string);
    }
    return out;
  }

  /**
   * Property picker. `create`: properties the caller may raise work orders on (fm.workorder.manage reach), for the
   * create form. `read` (default): properties the caller can see work orders for, for filters on read-only screens
   * such as Ops Centre and Analytics (BACKEND_AUDIT B10).
   */
  async propertyOptions(purpose: 'read' | 'create' = 'read') {
    const permission: PermissionKey = purpose === 'create' ? 'fm.workorder.manage' : 'fm.workorder.read';
    if (purpose === 'create' && !can(this.principal, permission).allowed) throw Errors.forbidden();
    const scope = scopeOf(this.principal, permission);
    return this.tx
      .selectFrom('fm.properties')
      .select(['id', 'name', 'code'])
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'id', region: 'region_id', client: 'client_id' }))
      .orderBy('name')
      .limit(500)
      .execute();
  }

  // ---------------------------------------------------------------- service requests

  async createRequest(input: ServiceRequestInput) {
    if (input.external) {
      const ref = await this.tx.selectFrom('platform.external_refs').select('entity_id').where('provider', '=', input.external.provider).where('external_id', '=', input.external.externalId).where('entity_type', '=', 'service_request').executeTakeFirst();
      if (ref) return { created: false, request: serviceRequestDto(await this.getRequest(ref.entity_id as string)) };
    }
    await this.property(input.propertyId, 'fm.request.create');
    await this.checkPlacement(input.propertyId, input.locationId, input.assetId);
    const id = randomUUID();
    const number = await this.nextNumber('common.service_requests', 'SR');
    const row = await this.tx
      .insertInto('common.service_requests')
      .values({
        id,
        tenant_id: this.tenantId,
        domain: 'fm',
        number,
        property_id: input.propertyId,
        location_id: input.locationId ?? null,
        asset_id: input.assetId ?? null,
        source: input.external ? 'api' : (input.source ?? 'staff'),
        requester_contact_id: input.requesterContactId ?? null,
        category: input.category,
        description: input.description,
        access_consent: input.accessConsent ? JSON.stringify({ ...input.accessConsent, granted_at: this.clock.now().toISOString() }) : null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    if (input.external) {
      await this.tx.insertInto('platform.external_refs').values({ tenant_id: this.tenantId, provider: input.external.provider, external_id: input.external.externalId, entity_type: 'service_request', entity_id: id }).execute();
    }
    const dto = serviceRequestDto(row);
    await this.record('fm.request.created', id, dto, { requestId: id, propertyId: input.propertyId, source: row.source, external: input.external ?? null }, undefined, 'service_request');
    return { created: true, request: dto };
  }

  requestsQuery() {
    const scope = scopeOf(this.principal, 'fm.request.triage');
    return this.tx
      .selectFrom('common.service_requests as r')
      .innerJoin('fm.properties as p', 'p.id', 'r.property_id')
      .selectAll('r')
      .where('r.domain', '=', 'fm')
      .where((eb) => scopeWhere(eb, scope, { property: 'r.property_id', region: 'p.region_id', client: 'p.client_id' }));
  }

  async getRequest(id: string) {
    const row = await this.tx.selectFrom('common.service_requests').selectAll().where('id', '=', id).where('domain', '=', 'fm').executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  async triage(id: string, input: TriageInput) {
    const sr = await this.requestsQuery().where('r.id', '=', id).executeTakeFirst();
    if (!sr) throw Errors.notFound();
    if (sr.status !== 'submitted' && sr.status !== 'triaged') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The request is ${sr.status}` });
    const assetId = input.assetId ?? (sr.asset_id as string | null) ?? undefined;
    await this.checkPlacement(sr.property_id as string, sr.location_id as string | null, assetId);
    if (input.convert === false) {
      await this.tx.updateTable('common.service_requests').set({ status: 'triaged', category: input.category, asset_id: assetId ?? null }).where('id', '=', id).execute();
      await this.record('fm.request.triaged', id, { status: 'triaged' }, { requestId: id, priority: input.priority }, undefined, 'service_request');
      return { request: serviceRequestDto(await this.getRequest(id)), workOrder: null };
    }
    const wo = await this.createWorkOrder(
      { propertyId: sr.property_id as string, locationId: (sr.location_id as string) ?? undefined, assetId, priority: input.priority, category: input.category, trade: input.trade, description: sr.description as string, nteCents: input.nteCents },
      { serviceRequestId: id, createdAt: new Date(sr.created_at as string), permission: 'fm.request.triage' },
    );
    await this.tx.updateTable('common.service_requests').set({ status: 'converted', category: input.category, asset_id: assetId ?? null, work_order_id: wo.id }).where('id', '=', id).execute();
    await this.record('fm.request.converted', id, { status: 'converted', workOrderId: wo.id }, { requestId: id, workOrderId: wo.id }, undefined, 'service_request');
    return { request: serviceRequestDto(await this.getRequest(id)), workOrder: wo };
  }

  async closeRequest(id: string, status: 'rejected' | 'duplicate', reason?: string) {
    const sr = await this.requestsQuery().where('r.id', '=', id).executeTakeFirst();
    if (!sr) throw Errors.notFound();
    if (sr.status !== 'submitted' && sr.status !== 'triaged') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The request is ${sr.status}` });
    await this.tx.updateTable('common.service_requests').set({ status }).where('id', '=', id).execute();
    await this.record(`fm.request.${status}`, id, { status }, { requestId: id, reason: reason ?? null }, undefined, 'service_request');
    return serviceRequestDto(await this.getRequest(id));
  }

  // ---------------------------------------------------------------- work orders

  async createWorkOrder(input: WorkOrderInput, opts: { serviceRequestId?: string; createdAt?: Date; permission?: PermissionKey } = {}) {
    const property = await this.property(input.propertyId, opts.permission ?? 'fm.workorder.manage');
    const asset = await this.checkPlacement(input.propertyId, input.locationId, input.assetId);
    const t = await this.tenant();
    const today = localDate(this.clock.now(), t.timezone);
    const underWarranty = asset?.warranty_expiry != null && String(asset.warranty_expiry instanceof Date ? asset.warranty_expiry.toISOString().slice(0, 10) : asset.warranty_expiry) >= today;
    const sla = await this.slaSetup(property);
    const created = opts.createdAt ?? this.clock.now();
    const target = sla.matrix[input.priority];
    const cal = clockFor(target, sla.calendar);
    const id = randomUUID();
    const number = await this.nextNumber('fm.work_orders', 'WO');
    const checklist = (input.checklist ?? []).map((c) => ({ id: randomUUID(), label: c.label, required: c.required ?? true, done: false }));
    await this.tx
      .insertInto('fm.work_orders')
      .values({
        id,
        tenant_id: this.tenantId,
        number,
        type: input.type ?? 'reactive',
        property_id: input.propertyId,
        location_id: input.locationId ?? null,
        asset_id: input.assetId ?? null,
        priority: input.priority,
        category: input.category,
        trade: input.trade ?? null,
        description: input.description,
        service_request_id: opts.serviceRequestId ?? null,
        sla_policy_id: sla.policyId,
        response_due_at: dueWithPauses(created, target.responseMinutes, cal),
        complete_due_at: dueWithPauses(created, target.completionMinutes, cal),
        nte_cents: input.nteCents ?? null,
        under_warranty: underWarranty,
        status: 'new',
        checklist: JSON.stringify(checklist),
        created_at: created,
      })
      .execute();
    await this.tx.insertInto('fm.work_order_events').values({ tenant_id: this.tenantId, work_order_id: id, type: 'created', to_status: 'new', actor_id: this.principal?.actorId ?? 'system' }).execute();
    const dto = await this.get(id, { skipScope: true });
    await this.record('fm.workorder.created', id, dto, { workOrderId: id, propertyId: input.propertyId, priority: input.priority, underWarranty, serviceRequestId: opts.serviceRequestId ?? null });
    return dto;
  }

  /**
   * Work orders the caller reaches for fm.workorder.read (BR-FM-11): tenant/region/property/client scope, or "own":
   * a technician's own assignments, a contractor's company's assignments.
   */
  listQuery(permission: PermissionKey = 'fm.workorder.read') {
    const principal = this.principal;
    const scope = scopeOf(principal, permission);
    const own = ownAccess(principal, permission);
    const supplierIds = (principal?.roles ?? []).filter((a) => a.scopeType === 'supplier' && a.scopeId).map((a) => a.scopeId!);
    return this.tx
      .selectFrom('fm.work_orders as w')
      .innerJoin('fm.properties as p', 'p.id', 'w.property_id')
      .selectAll('w')
      .select(
        sql<string | null>`(SELECT coalesce(u.name, s.name) FROM fm.assignments a LEFT JOIN fm.technicians t ON t.id = a.technician_id
          LEFT JOIN platform.users u ON u.id = t.user_id LEFT JOIN common.suppliers s ON s.id = a.supplier_id
          WHERE a.work_order_id = w.id AND a.status IN ('offered','accepted','done') ORDER BY a.created_at DESC LIMIT 1)`.as('assignee_name'),
      )
      .where((eb) => {
        const ors = [scopeWhere(eb, scope, { property: 'w.property_id', region: 'p.region_id', client: 'p.client_id' })];
        if (own && principal) {
          ors.push(sql<boolean>`EXISTS (SELECT 1 FROM fm.assignments a LEFT JOIN fm.technicians t ON t.id = a.technician_id
            WHERE a.work_order_id = w.id AND a.status IN ('offered','accepted','done')
              AND (t.user_id = ${principal.actorId}::uuid ${supplierIds.length ? sql`OR a.supplier_id = ANY(${supplierIds}::uuid[])` : sql``}))`);
        }
        return eb.or(ors);
      });
  }

  private async assignment(workOrderId: string) {
    return this.tx
      .selectFrom('fm.assignments as a')
      .leftJoin('fm.technicians as t', 't.id', 'a.technician_id')
      .leftJoin('common.suppliers as s', 's.id', 'a.supplier_id')
      .leftJoin('platform.users as u', 'u.id', 't.user_id')
      .select(['a.id', 'a.assignee_type', 'a.technician_id', 'a.supplier_id', 'a.scheduled_start', 'a.scheduled_end', 'a.status', 't.user_id as technician_user_id', 's.name as supplier_name', 'u.name as technician_name'])
      .where('a.work_order_id', '=', workOrderId)
      .where('a.status', 'in', ['offered', 'accepted', 'done'])
      .orderBy('a.created_at', 'desc')
      .executeTakeFirst();
  }

  /** Loads a work order in the caller's reach for `permission` (also used by InspectionsService). */
  async load(id: string, opts: { skipScope?: boolean; permission?: PermissionKey } = {}) {
    const row = opts.skipScope
      ? await this.tx.selectFrom('fm.work_orders as w').selectAll('w').where('w.id', '=', id).executeTakeFirst()
      : await this.listQuery(opts.permission).where('w.id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound();
    const a = await this.assignment(id);
    return {
      ...(row as Row),
      assignment: a
        ? { id: a.id, assigneeType: a.assignee_type, assigneeName: (a.assignee_type === 'technician' ? a.technician_name : a.supplier_name) ?? null, technicianId: a.technician_id, supplierId: a.supplier_id, supplierName: a.supplier_name, scheduledStart: iso(a.scheduled_start), scheduledEnd: iso(a.scheduled_end), status: a.status, technicianUserId: a.technician_user_id }
        : null,
    } as Row;
  }

  async get(id: string, opts: { skipScope?: boolean } = {}) {
    const t = await this.tenant();
    return workOrderDto(await this.load(id, opts), t.currency);
  }

  async update(id: string, patch: { description?: string; category?: string; trade?: string; nteCents?: number | null; checklist?: Array<{ id?: string; label: string; required?: boolean; done?: boolean }> }) {
    const before = await this.load(id, { permission: 'fm.workorder.manage' });
    if (!OPEN_STATUSES.includes(before.status)) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `A ${before.status} work order cannot be edited` });
    const set: Row = { version: sql`version + 1` };
    if (patch.description !== undefined) set.description = patch.description;
    if (patch.category !== undefined) set.category = patch.category;
    if (patch.trade !== undefined) set.trade = patch.trade;
    if (patch.nteCents !== undefined) set.nte_cents = patch.nteCents;
    if (patch.checklist !== undefined) set.checklist = JSON.stringify(patch.checklist.map((c) => ({ id: c.id ?? randomUUID(), label: c.label, required: c.required ?? true, done: c.done ?? false })));
    await this.tx.updateTable('fm.work_orders').set(set).where('id', '=', id).execute();
    const after = await this.get(id, { skipScope: true });
    await this.record('fm.workorder.updated', id, after, { workOrderId: id, fields: Object.keys(patch) }, workOrderDto(before));
    return after;
  }

  /** Ticks checklist items (assignee during execution). */
  async checklist(id: string, items: Array<{ id: string; done: boolean }>) {
    const wo = await this.load(id, { permission: 'fm.workorder.execute' });
    this.assertExecutor(wo);
    if (wo.status !== 'in_progress') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'Checklist items are ticked while the work is in progress' });
    const list = (wo.checklist as Row[]).map((c) => {
      const u = items.find((i) => i.id === c.id);
      return u ? { ...c, done: u.done } : c;
    });
    const unknown = items.filter((i) => !list.some((c) => c.id === i.id));
    if (unknown.length) throw Errors.validation(unknown.map((u) => ({ path: `/items/${u.id}`, code: 'NOT_FOUND', message: 'checklist item not found' })));
    await this.tx.updateTable('fm.work_orders').set({ checklist: JSON.stringify(list), version: sql`version + 1` }).where('id', '=', id).execute();
    return this.get(id, { skipScope: true });
  }

  /** Technician (fm.technicians) or contractor (common.suppliers, BR-FM-07 gate on the scheduled date) assignment. */
  async assign(id: string, input: { technicianId?: string; supplierId?: string; scheduledStart?: string; scheduledEnd?: string }) {
    const wo = await this.load(id, { permission: 'fm.workorder.assign' });
    const t = await this.tenant();
    const scheduledDate = localDate(input.scheduledStart ? new Date(input.scheduledStart) : this.clock.now(), t.timezone);
    let assignee: { kind: 'technician' | 'supplier'; userId?: string; supplierCompliant?: boolean };
    if (input.technicianId) {
      const tech = await this.tx.selectFrom('fm.technicians').select(['id', 'user_id', 'active']).where('id', '=', input.technicianId).executeTakeFirst();
      if (!tech || !tech.active) throw Errors.validation([{ path: '/technicianId', code: 'NOT_FOUND', message: 'technician not found or inactive' }]);
      assignee = { kind: 'technician', userId: tech.user_id as string };
    } else {
      await this.suppliers.assertAssignable(input.supplierId!, wo.property_id, scheduledDate);
      assignee = { kind: 'supplier', supplierCompliant: true };
    }
    // Re-assignment from assigned/declined withdraws the previous offer first.
    let from = wo.status as WorkOrderStatus;
    if (from === 'declined') from = transitionWorkOrder('declined', 'new', this.ctx(wo));
    if (from === 'assigned') {
      await this.tx.updateTable('fm.assignments').set({ status: 'withdrawn' }).where('work_order_id', '=', id).where('status', 'in', ['offered', 'accepted']).execute();
      from = 'new';
    }
    const to = transitionWorkOrder(from, 'assigned', { ...this.ctx(wo), assignee });
    await this.tx
      .insertInto('fm.assignments')
      .values({ id: randomUUID(), tenant_id: this.tenantId, work_order_id: id, assignee_type: assignee.kind, technician_id: input.technicianId ?? null, supplier_id: input.supplierId ?? null, scheduled_start: input.scheduledStart ? new Date(input.scheduledStart) : null, scheduled_end: input.scheduledEnd ? new Date(input.scheduledEnd) : null, status: 'offered' })
      .execute();
    await this.setStatus(wo, to, { type: 'assigned', note: input.technicianId ? `technician ${input.technicianId}` : `supplier ${input.supplierId}` });
    const after = await this.get(id, { skipScope: true });
    await this.record('fm.workorder.assigned', id, after, { workOrderId: id, technicianId: input.technicianId ?? null, supplierId: input.supplierId ?? null, assigneeUserId: assignee.userId ?? null, scheduledStart: input.scheduledStart ?? null });
    return after;
  }

  private ctx(_wo: Row) {
    const p = this.principal;
    return { actor: { userId: p?.actorId ?? '', roles: (p?.roles ?? []).map((r) => r.role) } };
  }

  /** The caller is the WO's assignee: the technician's user, or a user scoped to the assigned supplier. */
  private isAssignee(wo: Row) {
    const p = this.principal;
    const a = wo.assignment as Row | null;
    if (!p || !a) return false;
    if (a.assigneeType === 'technician') return a.technicianUserId === p.actorId;
    return (p.roles ?? []).some((r) => r.scopeType === 'supplier' && r.scopeId === a.supplierId);
  }

  /** Only the assignee records work (also used by InspectionsService). */
  assertExecutor(wo: Row) {
    if (!this.isAssignee(wo)) throw Errors.forbidden('Only the assignee can record work on this work order');
  }

  private async setStatus(wo: Row, to: WorkOrderStatus, ev: { type: string; note?: string; geo?: { lat: number; lng: number }; clientEventId?: string; occurredAt?: Date }, extra: Row = {}) {
    await this.tx.updateTable('fm.work_orders').set({ status: to, version: sql`version + 1`, ...extra }).where('id', '=', wo.id).execute();
    await this.tx
      .insertInto('fm.work_order_events')
      .values({ tenant_id: this.tenantId, work_order_id: wo.id, type: ev.type, from_status: wo.status, to_status: to, actor_id: this.principal?.actorId ?? 'system', geo_lat: ev.geo?.lat ?? null, geo_lng: ev.geo?.lng ?? null, note: ev.note ?? null, client_event_id: ev.clientEventId ?? null, occurred_at: ev.occurredAt ?? this.clock.now() })
      .execute();
  }

  private async replayed(clientEventId: string) {
    const e = await this.tx.selectFrom('fm.work_order_events').select(['work_order_id']).where('client_event_id', '=', clientEventId).executeTakeFirst();
    return e?.work_order_id as string | undefined;
  }

  /**
   * A client-supplied event time (offline sync, field app), bounded (FIX-07): at most 5 minutes ahead of the server
   * (clock skew), and not before the work order was created or its last recorded event (events replay in order). It
   * becomes completed_at, responded_at and the pause times, so an unbounded value could record a late job as on time.
   */
  private async eventTime(wo: Row, raw: string | undefined): Promise<Date> {
    const now = this.clock.now();
    if (!raw) return now;
    const at = new Date(raw);
    if (at.getTime() > now.getTime() + 5 * 60_000) throw Errors.validation([{ path: '/occurredAt', code: 'IN_FUTURE', message: 'must not be in the future' }]);
    const last = await this.tx.selectFrom('fm.work_order_events').select(sql<Date>`max(occurred_at)`.as('at')).where('work_order_id', '=', wo.id as string).executeTakeFirst();
    const floor = Math.max(new Date(wo.created_at as string | Date).getTime(), last?.at ? new Date(last.at).getTime() : 0);
    if (at.getTime() < floor) throw Errors.validation([{ path: '/occurredAt', code: 'BEFORE_LAST_EVENT', message: 'must not be before the work order was created or its last recorded event' }]);
    return at;
  }

  async checkIn(id: string, input: { clientEventId: string; geo?: { lat: number; lng: number }; occurredAt?: string }) {
    const prior = await this.replayed(input.clientEventId);
    if (prior) {
      if (prior !== id) throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', { detail: 'This clientEventId belongs to another work order' });
      return { replayed: true, workOrder: await this.get(id) };
    }
    const wo = await this.load(id, { permission: 'fm.workorder.execute' });
    this.assertExecutor(wo);
    if (wo.status !== 'accepted' && wo.status !== 'in_progress') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `Cannot check in to a ${wo.status} work order` });
    const occurredAt = await this.eventTime(wo, input.occurredAt);
    await this.tx
      .insertInto('fm.work_order_events')
      .values({ tenant_id: this.tenantId, work_order_id: id, type: 'check_in', from_status: wo.status, to_status: wo.status, actor_id: this.principal?.actorId ?? 'system', geo_lat: input.geo?.lat ?? null, geo_lng: input.geo?.lng ?? null, client_event_id: input.clientEventId, occurred_at: occurredAt })
      .execute();
    return { replayed: false, workOrder: await this.get(id, { skipScope: true }) };
  }

  /** Permission each target needs (API_CATALOG "per transition"; RBAC matrix). */
  private static readonly TARGET_PERMISSION: Partial<Record<WorkOrderStatus, PermissionKey>> = {
    accepted: 'fm.workorder.execute',
    declined: 'fm.workorder.execute',
    in_progress: 'fm.workorder.execute',
    on_hold: 'fm.workorder.execute',
    completed: 'fm.workorder.execute',
    verified: 'fm.workorder.verify',
    closed: 'fm.workorder.verify',
    cancelled: 'fm.workorder.manage',
    new: 'fm.workorder.manage',
  };

  async transition(id: string, input: TransitionInput) {
    const prior = await this.replayed(input.clientEventId);
    if (prior) {
      if (prior !== id) throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', { detail: 'This clientEventId belongs to another work order' });
      return { replayed: true, workOrder: await this.get(id) };
    }
    const permission = WorkOrdersService.TARGET_PERMISSION[input.to];
    if (!permission) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `Use the dedicated endpoint to move a work order to ${input.to}` });
    if (!can(this.principal, permission, undefined, true).allowed) throw Errors.forbidden();
    // Load within the reach of the permission this transition needs (manage / verify / execute), not the read reach.
    const wo = await this.load(id, { permission });
    const ctx: Row = { ...this.ctx(wo) };
    if (permission === 'fm.workorder.execute') this.assertExecutor(wo);
    const a = wo.assignment as Row | null;
    if (a) ctx.assignee = { kind: a.assigneeType, userId: this.isAssignee(wo) ? this.principal?.actorId : a.technicianUserId };
    const extra: Row = {};
    const now = await this.eventTime(wo, input.occurredAt);
    const t = await this.tenant();

    if (input.to === 'in_progress' && wo.status === 'accepted') {
      const c = await this.tx.selectFrom('fm.work_order_events').select('id').where('work_order_id', '=', id).where('type', '=', 'check_in').executeTakeFirst();
      ctx.checkInRecorded = !!c;
    }
    if (input.to === 'on_hold') {
      ctx.holdReason = input.reason;
      extra.hold_reason = input.reason;
    }
    if (input.to === 'completed') {
      const evidenceCategories = ((t.settings.fm as Row | undefined)?.evidenceRequiredCategories as string[] | undefined) ?? DEFAULT_EVIDENCE_CATEGORIES;
      const photos = await this.tx.selectFrom('fm.work_order_evidence').select(sql<number>`count(*)::int`.as('n')).where('work_order_id', '=', id).executeTakeFirstOrThrow();
      const time = await this.tx.selectFrom('fm.time_entries').select(sql<number>`coalesce(sum(minutes), 0)::int`.as('m')).where('work_order_id', '=', id).executeTakeFirstOrThrow();
      ctx.requiredChecklistItemsDone = (wo.checklist as Row[]).every((c) => !c.required || c.done);
      ctx.evidenceRequired = evidenceCategories.map((c) => c.toLowerCase()).includes(String(wo.category).toLowerCase());
      ctx.photoCount = photos.n;
      ctx.timeEntryMinutes = time.m;
    }
    if (input.to === 'verified') {
      const p = await this.tx.selectFrom('fm.properties').select('flags').where('id', '=', wo.property_id).executeTakeFirst();
      ctx.clientVerificationEnabled = ((p?.flags as string[]) ?? []).includes('client_verification');
    }

    const to = transitionWorkOrder(wo.status, input.to, ctx as never);

    if (to === 'accepted') {
      await this.tx.updateTable('fm.assignments').set({ status: 'accepted' }).where('work_order_id', '=', id).where('status', '=', 'offered').execute();
      if (!wo.responded_at) extra.responded_at = now;
    }
    if (to === 'cancelled') await this.tx.updateTable('fm.assignments').set({ status: 'withdrawn' }).where('work_order_id', '=', id).where('status', 'in', ['offered', 'accepted']).execute();
    if (to === 'declined') await this.tx.updateTable('fm.assignments').set({ status: 'declined' }).where('work_order_id', '=', id).where('status', '=', 'offered').execute();
    if (to === 'on_hold') await this.tx.insertInto('fm.sla_events').values({ tenant_id: this.tenantId, work_order_id: id, type: 'paused', target: 'completion', occurred_at: now }).execute();
    if (wo.status === 'on_hold' && to === 'in_progress') {
      extra.hold_reason = null;
      await this.tx.insertInto('fm.sla_events').values({ tenant_id: this.tenantId, work_order_id: id, type: 'resumed', target: 'completion', occurred_at: now }).execute();
      Object.assign(extra, await this.recomputeDue(wo));
    }
    if (to === 'completed') {
      extra.completed_at = now;
      await this.tx.updateTable('fm.assignments').set({ status: 'done' }).where('work_order_id', '=', id).where('status', '=', 'accepted').execute();
      const met = wo.complete_due_at && now <= new Date(wo.complete_due_at);
      if (met) {
        extra.sla_state = 'met';
        await this.tx.insertInto('fm.sla_events').values({ tenant_id: this.tenantId, work_order_id: id, type: 'met', target: 'completion', occurred_at: now }).execute();
      }
    }

    await this.setStatus(wo, to, { type: 'transition', note: input.note ?? input.reason, geo: input.geo, clientEventId: input.clientEventId, occurredAt: now }, extra);
    const after = await this.get(id, { skipScope: true });
    await this.record(`fm.workorder.${to}`, id, after, { workOrderId: id, from: wo.status, to, serviceRequestId: wo.service_request_id ?? null, propertyId: wo.property_id, assigneeUserId: a?.technicianUserId ?? null }, workOrderDto(wo));
    return { replayed: false, workOrder: after };
  }

  /** BR-FM-02: completion due = target working time outside on_hold pauses. */
  private async recomputeDue(wo: Row) {
    const property = await this.tx.selectFrom('fm.properties').selectAll().where('id', '=', wo.property_id).executeTakeFirstOrThrow();
    const sla = await this.slaSetup(property as Row);
    const target = sla.matrix[wo.priority as Priority];
    const cal = clockFor(target, sla.calendar);
    const pauses = await this.pauses(wo.id);
    const due = dueWithPauses(new Date(wo.created_at), target.completionMinutes, cal, pauses);
    const pausedMinutes = Math.round(pauses.reduce((s, p) => s + (p.to.getTime() - p.from.getTime()), 0) / 60_000);
    return { complete_due_at: due, sla_paused_minutes: pausedMinutes };
  }

  async addTimeEntry(id: string, input: { minutes: number }) {
    const wo = await this.load(id, { permission: 'fm.workorder.execute' });
    this.assertExecutor(wo);
    if (wo.status !== 'in_progress' && wo.status !== 'on_hold') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'Time is recorded while the work is in progress' });
    const tech = wo.assignment?.technicianId ? await this.tx.selectFrom('fm.technicians').select(['id', 'hourly_rate_cents']).where('id', '=', wo.assignment.technicianId).executeTakeFirst() : undefined;
    const rate = Number(tech?.hourly_rate_cents ?? 0);
    const entry = { id: randomUUID(), tenant_id: this.tenantId, work_order_id: id, technician_id: (tech?.id as string) ?? null, minutes: input.minutes, rate_cents: rate };
    await this.tx.insertInto('fm.time_entries').values(entry).execute();
    await this.tx.updateTable('fm.work_orders').set({ cost_cents: sql`cost_cents + ${Math.round((input.minutes * rate) / 60)}`, version: sql`version + 1` }).where('id', '=', id).execute();
    await this.record('fm.workorder.time_recorded', id, { minutes: input.minutes }, { workOrderId: id, minutes: input.minutes });
    return { id: entry.id, minutes: entry.minutes, rateCents: rate };
  }

  async addMaterial(id: string, input: { description: string; qty: number; unitCostCents: number }) {
    const wo = await this.load(id, { permission: 'fm.workorder.execute' });
    this.assertExecutor(wo);
    if (!OPEN_STATUSES.includes(wo.status)) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `A ${wo.status} work order cannot take materials` });
    const line = { id: randomUUID(), tenant_id: this.tenantId, work_order_id: id, description: input.description, qty: input.qty, unit_cost_cents: input.unitCostCents };
    await this.tx.insertInto('fm.material_lines').values(line).execute();
    await this.tx.updateTable('fm.work_orders').set({ cost_cents: sql`cost_cents + ${Math.round(input.qty * input.unitCostCents)}`, version: sql`version + 1` }).where('id', '=', id).execute();
    return { id: line.id, description: line.description, qty: line.qty, unitCostCents: line.unit_cost_cents };
  }

  /** Photo evidence (BR-FM-08): a scanned-clean tenant document linked to the work order. */
  async addEvidence(id: string, input: { documentId: string; kind: 'before' | 'after' | 'signature' | 'other'; capturedAt?: string }) {
    const wo = await this.load(id, { permission: 'fm.workorder.execute' });
    this.assertExecutor(wo);
    if (!OPEN_STATUSES.includes(wo.status)) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `A ${wo.status} work order cannot take evidence` });
    const doc = await this.tx.selectFrom('platform.documents').select(['id', 'scan_status', 'mime']).where('id', '=', input.documentId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!doc) throw Errors.validation([{ path: '/documentId', code: 'NOT_FOUND', message: 'document not found' }]);
    if (doc.scan_status !== 'clean') throw new AppError(422, 'DOCUMENT_NOT_CLEAN', { detail: 'The document has not passed the virus scan' });
    const ev = { id: randomUUID(), tenant_id: this.tenantId, work_order_id: id, document_id: input.documentId, kind: input.kind, captured_at: input.capturedAt ? new Date(input.capturedAt) : this.clock.now() };
    await this.tx.insertInto('fm.work_order_evidence').values(ev).execute();
    await this.tx.insertInto('platform.document_links').values({ tenant_id: this.tenantId, document_id: input.documentId, entity_type: 'work_order', entity_id: id }).onConflict((oc) => oc.doNothing()).execute();
    await this.record('fm.workorder.evidence_added', id, { documentId: input.documentId, kind: input.kind }, { workOrderId: id, documentId: input.documentId });
    return { id: ev.id, documentId: ev.document_id, kind: ev.kind, capturedAt: ev.captured_at.toISOString() };
  }

  async events(id: string) {
    await this.load(id);
    const rows = await this.tx.selectFrom('fm.work_order_events').selectAll().where('work_order_id', '=', id).orderBy('occurred_at').orderBy('id').execute();
    return rows.map((e) => ({ type: e.type, from: e.from_status, to: e.to_status, actorId: e.actor_id, note: e.note, geo: e.geo_lat == null ? null : { lat: e.geo_lat, lng: e.geo_lng }, occurredAt: iso(e.occurred_at) }));
  }

  // ---------------------------------------------------------------- SLA monitor (BR-FM-03)

  /**
   * Evaluates open work orders of the current tenant: at 80 % of the target → at_risk, at 100 % → breached
   * (FT-FM-09). Each state is recorded once per target (fm.sla_events) and published as fm.workorder.sla_*.
   */
  async evaluateSla(now = this.clock.now()) {
    const open = await this.tx.selectFrom('fm.work_orders').selectAll().where('status', 'in', OPEN_STATUSES).where('sla_state', 'in', ['ok', 'at_risk']).execute();
    const changes: Array<{ id: string; target: 'response' | 'completion'; state: 'at_risk' | 'breached' }> = [];
    const setups = new Map<string, Awaited<ReturnType<WorkOrdersService['slaSetup']>>>();
    for (const wo of open as Row[]) {
      if (!setups.has(wo.property_id)) {
        const p = await this.tx.selectFrom('fm.properties').selectAll().where('id', '=', wo.property_id).executeTakeFirstOrThrow();
        setups.set(wo.property_id, await this.slaSetup(p as Row));
      }
      const sla = setups.get(wo.property_id)!;
      const target = sla.matrix[wo.priority as Priority];
      const cal = clockFor(target, sla.calendar);
      const pauses = await this.pauses(wo.id);
      const recorded = await this.tx.selectFrom('fm.sla_events').select(['type', 'target']).where('work_order_id', '=', wo.id).where('type', 'in', ['at_risk', 'breached']).execute();
      const has = (type: string, tgt: string) => recorded.some((r) => r.type === type && r.target === tgt);
      const created = new Date(wo.created_at);
      const checks: Array<['response' | 'completion', number]> = [['completion', target.completionMinutes]];
      if (!wo.responded_at) checks.unshift(['response', target.responseMinutes]);
      let worst: 'ok' | 'at_risk' | 'breached' = wo.sla_state;
      for (const [tgt, minutes] of checks) {
        const state = slaState(created, now, minutes, cal, tgt === 'completion' ? pauses : []);
        if (state === 'on_track') continue;
        const steps: Array<'at_risk' | 'breached'> = state === 'breached' ? ['at_risk', 'breached'] : ['at_risk'];
        for (const s of steps) {
          if (has(s, tgt)) continue;
          await this.tx.insertInto('fm.sla_events').values({ tenant_id: this.tenantId, work_order_id: wo.id, type: s, target: tgt, occurred_at: now }).execute();
          changes.push({ id: wo.id, target: tgt, state: s });
        }
        if (state === 'breached') worst = 'breached';
        else if (worst === 'ok') worst = 'at_risk';
      }
      if (worst !== wo.sla_state) await this.tx.updateTable('fm.work_orders').set({ sla_state: worst }).where('id', '=', wo.id).execute();
    }
    for (const c of changes) {
      const wo = (open as Row[]).find((w) => w.id === c.id)!;
      const a = await this.assignment(c.id);
      await this.record(`fm.workorder.sla_${c.state}`, c.id, { target: c.target, state: c.state }, { workOrderId: c.id, number: wo.number, target: c.target, state: c.state, propertyId: wo.property_id, assigneeUserId: a?.technician_user_id ?? null });
    }
    return changes;
  }
}
