/**
 * FM customer portal API (BACKEND_AUDIT M10; OPS_CENTRE_AND_PORTAL.md "Customer portal", SCR-261, EV-084).
 *
 * - Raise a request as the caller: source "portal", requester = the caller's own contact (when they have one). The
 *   property must be one the caller may raise requests for (WorkOrdersService.createRequest, unchanged).
 * - "My requests": requests on properties whose work orders the caller may read (an fm_client's client properties,
 *   staff's reach), plus requests whose requester contact is the caller's own. Owners and occupiers hold
 *   fm.request.create tenant-wide, so that permission alone must never widen the list.
 * - The status timeline (submitted, scheduled, technician on site, completed, ...) comes from the request and its work
 *   order's events. It shows what happened and when, never who (actor ids) or where (check-in coordinates).
 * - Approvals use the shared /approvals API; reports and branding are not built here.
 */
import { Injectable } from '@nestjs/common';
import { type ExpressionBuilder, type SqlBool, sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { WorkOrdersService } from '../work/work-orders.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEb = ExpressionBuilder<any, any>;

const isoTime = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : new Date(d as string).toISOString());

/** Work-order event → the client-facing step it shows (others are internal and left out). */
const STEP: Record<string, string> = {
  accepted: 'Accepted by the technician',
  declined: 'Being re-assigned',
  in_progress: 'Work started',
  on_hold: 'On hold',
  completed: 'Work completed',
  verified: 'Verified',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

export interface PortalRequestInput {
  propertyId: string;
  locationId?: string;
  category: string;
  description: string;
  accessConsent?: { granted: boolean; window?: string };
}

@Injectable()
export class FmPortalService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly workOrders: WorkOrdersService,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private principal() {
    const p = currentContext()?.principal;
    if (!p) throw Errors.unauthenticated();
    return p;
  }

  private async myContactIds() {
    const rows = await this.tx.selectFrom('platform.contacts').select('id').where('user_id', '=', this.principal().actorId).where('deleted_at', 'is', null).execute();
    return rows.map((r) => r.id as string);
  }

  /** Requests the caller reaches: their work-order read scope over the property, or raised as their own contact. */
  /** Sync on purpose: an async function returning a Kysely builder would await (run) it. */
  private base(mine: string[]) {
    const scope = scopeOf(this.principal(), 'fm.workorder.read');
    return this.tx
      .selectFrom('common.service_requests as r')
      .innerJoin('fm.properties as p', 'p.id', 'r.property_id')
      .leftJoin('fm.work_orders as w', 'w.id', 'r.work_order_id')
      .selectAll('r')
      .select(['p.name as property_name', 'w.number as wo_number', 'w.status as wo_status', 'w.completed_at as wo_completed_at'])
      .select(sql<Date | null>`(SELECT a.scheduled_start FROM fm.assignments a WHERE a.work_order_id = r.work_order_id AND a.status IN ('offered','accepted','done') ORDER BY a.created_at DESC LIMIT 1)`.as('scheduled_start'))
      .where('r.domain', '=', 'fm')
      .where((eb: AnyEb) => {
        const ors = [scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { property: 'r.property_id', region: 'p.region_id', client: 'p.client_id' })];
        if (mine.length) ors.push(eb('r.requester_contact_id', 'in', mine) as never);
        return eb.or(ors) as unknown as SqlBool & ReturnType<typeof eb.or>;
      });
  }

  private dto(r: Row, mine: string[]) {
    return {
      id: r.id,
      number: r.number,
      propertyId: r.property_id,
      propertyName: r.property_name,
      category: r.category,
      description: r.description,
      status: r.status,
      createdAt: isoTime(r.created_at),
      requestedByMe: r.requester_contact_id != null && mine.includes(r.requester_contact_id as string),
      workOrder: r.work_order_id ? { id: r.work_order_id, number: r.wo_number, status: r.wo_status, scheduledStart: isoTime(r.scheduled_start), completedAt: isoTime(r.wo_completed_at) } : null,
    };
  }

  async list(q: { status?: string }) {
    const mine = await this.myContactIds();
    let qb = this.base(mine);
    if (q.status) qb = qb.where('r.status', '=', q.status);
    const rows = (await qb.orderBy('r.created_at', 'desc').limit(200).execute()) as Row[];
    return { data: rows.map((r) => this.dto(r, mine)) };
  }

  async get(id: string) {
    const mine = await this.myContactIds();
    const r = (await this.base(mine).where('r.id', '=', id).executeTakeFirst()) as Row | undefined;
    if (!r) throw Errors.notFound('Request not found');
    const timeline: Array<{ at: string | null; step: string; detail: string | null }> = [{ at: isoTime(r.created_at), step: 'Submitted', detail: null }];
    let evidence = 0;
    let minutes = 0;
    if (r.work_order_id) {
      const events = await this.tx
        .selectFrom('fm.work_order_events')
        .select(['type', 'to_status', 'occurred_at', 'note'])
        .where('work_order_id', '=', r.work_order_id)
        .orderBy('occurred_at')
        .orderBy('id')
        .execute();
      for (const e of events) {
        if (e.type === 'assigned') timeline.push({ at: isoTime(e.occurred_at), step: 'Scheduled', detail: r.scheduled_start ? `for ${isoTime(r.scheduled_start)}` : null });
        else if (e.type === 'check_in') timeline.push({ at: isoTime(e.occurred_at), step: 'Technician on site', detail: null });
        else if (e.type === 'transition' && STEP[e.to_status as string]) timeline.push({ at: isoTime(e.occurred_at), step: STEP[e.to_status as string]!, detail: e.to_status === 'on_hold' ? ((e.note as string | null) ?? null) : null });
      }
      evidence = Number((await this.tx.selectFrom('fm.work_order_evidence').select(sql<number>`count(*)::int`.as('n')).where('work_order_id', '=', r.work_order_id).executeTakeFirstOrThrow()).n);
      minutes = Number((await this.tx.selectFrom('fm.time_entries').select(sql<number>`coalesce(sum(minutes), 0)::int`.as('m')).where('work_order_id', '=', r.work_order_id).executeTakeFirstOrThrow()).m);
    } else if (r.status === 'rejected' || r.status === 'duplicate' || r.status === 'closed') {
      timeline.push({ at: null, step: r.status === 'duplicate' ? 'Closed as a duplicate' : r.status === 'rejected' ? 'Not accepted' : 'Closed', detail: null });
    }
    return { ...this.dto(r, mine), timeline, completion: r.work_order_id ? { photos: evidence, minutesOnSite: minutes } : null };
  }

  /** Raise a request as the caller (source portal; requester = their contact when they have one). */
  async create(input: PortalRequestInput) {
    const mine = await this.myContactIds();
    const { request } = await this.workOrders.createRequest({ ...input, source: 'portal', ...(mine[0] ? { requesterContactId: mine[0] } : {}) });
    return this.get(request.id as string);
  }
}
