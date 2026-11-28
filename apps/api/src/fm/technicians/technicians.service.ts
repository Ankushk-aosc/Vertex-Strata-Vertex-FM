/**
 * FM technicians (BACKEND_AUDIT M9; FR-FM-11, API_CATALOG GET/POST /fm/technicians with fm.workorder.assign,
 * WORK_MANAGEMENT.md "Assignment"). In-house dispatch needs the list of technicians to choose from; the assignment
 * itself is POST /fm/work-orders/{id}/assign {technicianId} (WorkOrdersService), unchanged.
 *
 * - A technician profile belongs to a platform user who is a member of the tenant and holds the technician role:
 *   trades, hourly rate (costing, WORK_MANAGEMENT.md time entries), region and business calendar. One per user
 *   (migration 0021). Candidates are the technician-role members without a profile.
 * - The list shows each technician's workload (live assignments, jobs in progress) and, for a chosen date, their
 *   availability (technicians.rules.ts). It can be filtered by trade, region and active.
 * - Scope: the caller's reach for fm.workorder.assign. A region-scoped coordinator sees the technicians of their
 *   regions only; technicians without a region are seen by tenant-wide holders only. Out of reach is 404.
 * - Deactivating a technician keeps their history; an inactive technician cannot be assigned (WorkOrdersService).
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type BusinessCalendar, localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { type Booking, dayAvailability } from './technicians.rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export interface TechnicianInput {
  userId: string;
  trades: string[];
  hourlyRateCents: number;
  regionId?: string | null;
  calendarId?: string | null;
}
export interface TechnicianPatch {
  trades?: string[];
  hourlyRateCents?: number;
  regionId?: string | null;
  calendarId?: string | null;
  active?: boolean;
}

const isoTime = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));

@Injectable()
export class TechniciansService {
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

  private scope() {
    return scopeOf(currentContext()?.principal, 'fm.workorder.assign');
  }

  private async today() {
    const t = await this.tx.selectFrom('platform.tenants').select('timezone').where('id', '=', this.tenantId).executeTakeFirst();
    return localDate(this.clock.now(), (t?.timezone as string | undefined) ?? 'Australia/Brisbane');
  }

  private base() {
    const scope = this.scope();
    return this.tx
      .selectFrom('fm.technicians as t')
      .innerJoin('platform.users as u', 'u.id', 't.user_id')
      .leftJoin('fm.regions as r', 'r.id', 't.region_id')
      .leftJoin('fm.business_calendars as c', 'c.id', 't.calendar_id')
      .select(['t.id', 't.user_id', 't.trades', 't.hourly_rate_cents', 't.region_id', 't.calendar_id', 't.active', 't.created_at', 't.updated_at', 'u.name', 'u.email', 'r.name as region_name', 'c.name as calendar_name', 'c.timezone as calendar_tz', 'c.weekly_hours', 'c.holidays'])
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { region: 't.region_id' }));
  }

  private calendarOf(r: Row): BusinessCalendar | null {
    if (!r.calendar_id || !r.weekly_hours) return null;
    const holidays = ((r.holidays as Array<string | Date> | null) ?? []).map((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d)));
    return { timeZone: r.calendar_tz as string, weekly: r.weekly_hours as BusinessCalendar['weekly'], holidays };
  }

  /** Live assignments (offered or accepted) and in-progress jobs per technician, and the bookings of `date`. */
  private async workload(ids: string[], date: string) {
    if (!ids.length) return { counts: new Map<string, { open: number; inProgress: number }>(), bookings: new Map<string, Booking[]>() };
    const rows = await this.tx
      .selectFrom('fm.assignments as a')
      .innerJoin('fm.work_orders as w', 'w.id', 'a.work_order_id')
      .select(['a.technician_id', 'a.scheduled_start', 'a.scheduled_end', 'w.status'])
      .where('a.technician_id', 'in', ids)
      .where('a.status', 'in', ['offered', 'accepted'])
      .execute();
    const counts = new Map<string, { open: number; inProgress: number }>();
    const bookings = new Map<string, Booking[]>();
    // A wide window around the date: dayAvailability clips each booking to the technician's local day.
    const from = Date.parse(`${date}T00:00:00Z`) - 86_400_000;
    const to = from + 3 * 86_400_000;
    for (const r of rows) {
      const id = r.technician_id as string;
      const c = counts.get(id) ?? { open: 0, inProgress: 0 };
      c.open++;
      if (r.status === 'in_progress') c.inProgress++;
      counts.set(id, c);
      if (r.scheduled_start && r.scheduled_end) {
        const s = new Date(r.scheduled_start as Date);
        const e = new Date(r.scheduled_end as Date);
        if (e.getTime() > from && s.getTime() < to) bookings.set(id, [...(bookings.get(id) ?? []), { start: s, end: e }]);
      }
    }
    return { counts, bookings };
  }

  private dto(r: Row, work: Awaited<ReturnType<TechniciansService['workload']>>, date: string) {
    const c = work.counts.get(r.id as string) ?? { open: 0, inProgress: 0 };
    return {
      id: r.id,
      userId: r.user_id,
      name: r.name,
      email: r.email ?? null,
      trades: (r.trades as string[]) ?? [],
      hourlyRateCents: Number(r.hourly_rate_cents),
      regionId: r.region_id ?? null,
      regionName: r.region_name ?? null,
      calendarId: r.calendar_id ?? null,
      calendarName: r.calendar_name ?? null,
      active: Boolean(r.active),
      workload: { openAssignments: c.open, inProgress: c.inProgress },
      availability: dayAvailability(date, this.calendarOf(r), work.bookings.get(r.id as string) ?? []),
      createdAt: isoTime(r.created_at),
      updatedAt: isoTime(r.updated_at),
    };
  }

  async list(q: { trade?: string; regionId?: string; active?: boolean; date?: string }) {
    let qb = this.base();
    if (q.trade) qb = qb.where(sql<boolean>`${q.trade} = ANY(t.trades)`);
    if (q.regionId) qb = qb.where('t.region_id', '=', q.regionId);
    if (q.active !== undefined) qb = qb.where('t.active', '=', q.active);
    const rows = (await qb.orderBy('u.name').limit(500).execute()) as Row[];
    const date = q.date ?? (await this.today());
    const work = await this.workload(rows.map((r) => r.id as string), date);
    return { date, data: rows.map((r) => this.dto(r, work, date)) };
  }

  private async load(id: string) {
    const r = await this.base().where('t.id', '=', id).executeTakeFirst();
    if (!r) throw Errors.notFound('Technician not found');
    return r as Row;
  }

  async get(id: string, date?: string) {
    const r = await this.load(id);
    const d = date ?? (await this.today());
    return this.dto(r, await this.workload([id], d), d);
  }

  /** Technician-role members of the tenant who have no profile yet (to create one from). */
  async candidates() {
    const rows = await this.tx
      .selectFrom('platform.memberships as m')
      .innerJoin('platform.users as u', 'u.id', 'm.user_id')
      .select(['u.id', 'u.name', 'u.email'])
      .where('m.status', '=', 'active')
      .where(({ exists, selectFrom }) => exists(selectFrom('platform.role_assignments as ra').select('ra.id').whereRef('ra.membership_id', '=', 'm.id').where('ra.role', '=', 'technician')))
      .where(({ not, exists, selectFrom }) => not(exists(selectFrom('fm.technicians as t').select('t.id').whereRef('t.user_id', '=', 'u.id'))))
      .orderBy('u.name')
      .limit(500)
      .execute();
    return { data: rows.map((u) => ({ userId: u.id, name: u.name, email: u.email ?? null })) };
  }

  /** The region must exist in the tenant and be in the caller's reach; the calendar must exist in the tenant. */
  private async checkRefs(regionId: string | null | undefined, calendarId: string | null | undefined, path = '') {
    const scope = this.scope();
    if (regionId) {
      const r = await this.tx.selectFrom('fm.regions').select('id').where('id', '=', regionId).executeTakeFirst();
      if (!r || (!scope.all && !scope.regionIds.includes(regionId))) throw Errors.validation([{ path: `${path}/regionId`, code: 'UNKNOWN_REGION', message: 'no such region in your reach' }]);
    } else if (regionId === null || regionId === undefined) {
      // A technician without a region is reachable by tenant-wide holders only, so only they may create or keep one.
      if (!scope.all) throw Errors.validation([{ path: `${path}/regionId`, code: 'REGION_REQUIRED', message: 'choose one of your regions' }]);
    }
    if (calendarId) {
      const c = await this.tx.selectFrom('fm.business_calendars').select('id').where('id', '=', calendarId).executeTakeFirst();
      if (!c) throw Errors.validation([{ path: `${path}/calendarId`, code: 'UNKNOWN_CALENDAR', message: 'no such business calendar' }]);
    }
  }

  async create(input: TechnicianInput) {
    // The user must be an active member of this tenant holding the technician role (RLS limits memberships to it).
    const member = await this.tx
      .selectFrom('platform.memberships as m')
      .select('m.id')
      .where('m.user_id', '=', input.userId)
      .where('m.status', '=', 'active')
      .where(({ exists, selectFrom }) => exists(selectFrom('platform.role_assignments as ra').select('ra.id').whereRef('ra.membership_id', '=', 'm.id').where('ra.role', '=', 'technician')))
      .executeTakeFirst();
    if (!member) throw Errors.validation([{ path: '/userId', code: 'NOT_A_TECHNICIAN', message: 'the user is not a technician in this organisation' }]);
    await this.checkRefs(input.regionId, input.calendarId);
    const id = randomUUID();
    try {
      await this.tx
        .insertInto('fm.technicians')
        .values({ id, tenant_id: this.tenantId, user_id: input.userId, trades: input.trades, hourly_rate_cents: input.hourlyRateCents, region_id: input.regionId ?? null, calendar_id: input.calendarId ?? null, active: true })
        .execute();
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new AppError(409, 'TECHNICIAN_EXISTS', { detail: 'this user already has a technician profile' });
      throw err;
    }
    const dto = await this.get(id);
    await this.changes.record(this.tx, { action: 'fm.technician.created', entityType: 'technician', entityId: id, after: dto }, { type: 'fm.technician.created', subject: { type: 'technician', id }, data: { technicianId: id, userId: input.userId } });
    return dto;
  }

  async update(id: string, patch: TechnicianPatch) {
    const before = await this.get(id);
    const regionId = patch.regionId !== undefined ? patch.regionId : before.regionId;
    if (patch.regionId !== undefined || patch.calendarId !== undefined) await this.checkRefs(regionId, patch.calendarId);
    const set: Row = { updated_at: this.clock.now() };
    if (patch.trades !== undefined) set.trades = patch.trades;
    if (patch.hourlyRateCents !== undefined) set.hourly_rate_cents = patch.hourlyRateCents;
    if (patch.regionId !== undefined) set.region_id = patch.regionId;
    if (patch.calendarId !== undefined) set.calendar_id = patch.calendarId;
    if (patch.active !== undefined) set.active = patch.active;
    await this.tx.updateTable('fm.technicians').set(set).where('id', '=', id).execute();
    const after = await this.get(id);
    await this.changes.record(this.tx, { action: 'fm.technician.updated', entityType: 'technician', entityId: id, before, after }, { type: 'fm.technician.updated', subject: { type: 'technician', id }, data: { technicianId: id, fields: Object.keys(patch) } });
    return after;
  }
}
