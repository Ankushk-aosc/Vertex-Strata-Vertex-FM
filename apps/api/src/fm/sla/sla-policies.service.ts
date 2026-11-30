/**
 * FM SLA policies (API-01; fm.sla.manage, RBAC.md: tenant_admin and fm_manager). The table fm.sla_policies (baseline)
 * already drives the work-order SLA clock (WorkOrdersService.slaSetup: a property's own policy, else "Standard", else
 * the PROPOSED defaults); until now it had no API.
 *
 * - A policy belongs to the whole tenant (no scope column): any fm.sla.manage holder may read the policies, but only a
 *   tenant-wide holder may change one; a region/property-scoped manager gets 403 (default used, not signed off).
 * - targets: exactly one per priority P1..P4, minutes > 0, completion >= response, clock "business" or "24x7".
 * - A change applies when due dates are next computed (WorkOrdersService): at creation, and the completion due date
 *   when a work order resumes from on_hold. Due dates already stored are not recomputed by the change itself.
 */
import { Inject, Injectable } from '@nestjs/common';
import { scopeOf } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
export interface SlaTargetDto {
  priority: (typeof PRIORITIES)[number];
  responseMinutes: number;
  completionMinutes: number;
  clock: 'business' | '24x7';
}
export interface SlaPolicyPatch {
  name?: string;
  calendarId?: string | null;
  targets?: SlaTargetDto[];
}

@Injectable()
export class SlaPoliciesService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  async list() {
    const rows = await this.tx
      .selectFrom('fm.sla_policies as p')
      .leftJoin('fm.business_calendars as c', 'c.id', 'p.calendar_id')
      .select(['p.id', 'p.name', 'p.calendar_id', 'p.targets', 'c.name as calendar_name'])
      .orderBy('p.name')
      .orderBy('p.id')
      .execute();
    const used = await this.tx.selectFrom('fm.properties').select(['sla_policy_id']).select((eb) => eb.fn.countAll<string>().as('n')).where('sla_policy_id', 'is not', null).where('deleted_at', 'is', null).groupBy('sla_policy_id').execute();
    const usedBy = new Map(used.map((u) => [u.sla_policy_id as string, Number(u.n)]));
    // The policy WorkOrdersService.slaSetup falls back to for a property without its own: "Standard", else the first by name.
    const fallback = rows.find((r) => r.name === 'Standard') ?? rows[0];
    return rows.map((r) => policyDto(r, { isDefault: r.id === fallback?.id, propertyCount: usedBy.get(r.id as string) ?? 0 }));
  }

  async get(id: string) {
    const policy = (await this.list()).find((p) => p.id === id);
    if (!policy) throw Errors.notFound();
    return policy;
  }

  async update(id: string, patch: SlaPolicyPatch) {
    if (!scopeOf(currentContext()?.principal, 'fm.sla.manage').all) {
      throw Errors.forbidden('SLA policies apply to the whole organisation; changing one needs tenant-wide fm.sla.manage');
    }
    const before = await this.get(id);
    const set: Row = {};
    if (patch.name !== undefined) {
      const clash = await this.tx.selectFrom('fm.sla_policies').select('id').where('name', '=', patch.name).where('id', '!=', id).executeTakeFirst();
      if (clash) throw Errors.validation([{ path: '/name', code: 'DUPLICATE', message: 'another SLA policy has this name' }]);
      set.name = patch.name;
    }
    if (patch.calendarId !== undefined) {
      if (patch.calendarId !== null && !(await this.tx.selectFrom('fm.business_calendars').select('id').where('id', '=', patch.calendarId).executeTakeFirst())) {
        throw Errors.validation([{ path: '/calendarId', code: 'NOT_FOUND', message: 'no such business calendar' }]);
      }
      set.calendar_id = patch.calendarId;
    }
    if (patch.targets !== undefined) {
      set.targets = JSON.stringify(
        [...patch.targets].sort((a, b) => a.priority.localeCompare(b.priority)).map((t) => ({ priority: t.priority, response_minutes: t.responseMinutes, completion_minutes: t.completionMinutes, clock: t.clock })),
      );
    }
    await this.tx.updateTable('fm.sla_policies').set(set).where('id', '=', id).execute();
    const after = await this.get(id);
    await this.changes.record(
      this.tx,
      { action: 'fm.sla_policy.updated', entityType: 'sla_policy', entityId: id, before, after },
      { type: 'fm.sla_policy.updated', subject: { type: 'sla_policy', id }, data: { slaPolicyId: id, fields: Object.keys(patch), at: this.clock.now().toISOString() } },
    );
    return after;
  }
}

function policyDto(r: Row, extra: { isDefault: boolean; propertyCount: number }) {
  const targets = ((r.targets as Row[] | null) ?? [])
    .map((t) => ({ priority: t.priority, responseMinutes: Number(t.response_minutes), completionMinutes: Number(t.completion_minutes), clock: t.clock === '24x7' ? '24x7' : 'business' }))
    .sort((a, b) => String(a.priority).localeCompare(String(b.priority)));
  return {
    id: r.id as string,
    name: r.name as string,
    calendar: r.calendar_id ? { id: r.calendar_id as string, name: r.calendar_name as string } : null,
    targets,
    isDefault: extra.isDefault,
    propertyCount: extra.propertyCount,
  };
}
