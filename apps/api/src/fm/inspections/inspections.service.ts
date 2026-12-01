/**
 * FM inspections (FX-07; docs/03-fm/WORK_MANAGEMENT.md "Inspections"; FR-FM-14, FT-FM-16).
 *
 * An inspection is a work order of type `inspection` with a template (fm.inspection_templates) and per-item results
 * (fm.inspections, both tables in the 0001 baseline with tenant RLS). The flow:
 *  1. a manager creates the inspection (POST /fm/inspections): a type-inspection work order plus its inspection row;
 *  2. it is assigned and started like any work order;
 *  3. the assignee records results (pass / fail / na with a note) while the work is in progress; the outcome is
 *     'fail' when any item failed and 'pass' when every item is answered and none failed;
 *  4. a manager raises follow-up reactive work orders for failed items (one per item, never twice; the docs make the
 *     follow-up optional, so it is a deliberate step and not automatic).
 * Reach is the work-order reach: every read goes through WorkOrdersService.listQuery / load for the caller.
 */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppError, Errors } from '../../core/errors';
import { TenantTransaction } from '../../core/database';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { WorkOrdersService } from '../work/work-orders.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export type Outcome = 'pass' | 'fail' | 'na';
export interface TemplateItem {
  id: string;
  label: string;
  critical: boolean;
}
export interface ResultItem {
  itemId: string;
  outcome: Outcome;
  note: string | null;
  followUpWorkOrderId: string | null;
}

/** 'fail' as soon as any item failed; 'pass' once every item is answered and none failed; otherwise null (open). */
export function inspectionOutcome(items: TemplateItem[], results: ResultItem[]): 'pass' | 'fail' | null {
  if (results.some((r) => r.outcome === 'fail')) return 'fail';
  return items.every((i) => results.some((r) => r.itemId === i.id)) ? 'pass' : null;
}

/** Merges new answers into the stored results by item, keeping any follow-up already raised for an item. */
export function mergeResults(stored: ResultItem[], answers: Array<{ itemId: string; outcome: Outcome; note?: string | null }>): ResultItem[] {
  const out = [...stored];
  for (const a of answers) {
    const i = out.findIndex((r) => r.itemId === a.itemId);
    const prev = i >= 0 ? out[i]! : null;
    const next: ResultItem = { itemId: a.itemId, outcome: a.outcome, note: a.note ?? null, followUpWorkOrderId: prev?.followUpWorkOrderId ?? null };
    if (i >= 0) out[i] = next;
    else out.push(next);
  }
  return out;
}

const templateDto = (t: Row) => ({ id: t.id as string, name: t.name as string, items: t.items as TemplateItem[] });

@Injectable()
export class InspectionsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly workOrders: WorkOrdersService,
    private readonly changes: ChangeRecorder,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  // ------------------------------------------------------------------------------------------------- templates

  async listTemplates() {
    const rows = await this.tx.selectFrom('fm.inspection_templates').selectAll().orderBy('name').execute();
    return { data: rows.map((r) => templateDto(r as Row)) };
  }

  async createTemplate(input: { name: string; items: Array<{ label: string; critical?: boolean }> }) {
    const labels = input.items.map((i) => i.label.trim().toLowerCase());
    if (new Set(labels).size !== labels.length) throw Errors.validation([{ path: '/items', code: 'DUPLICATE', message: 'item labels must be unique' }]);
    const row = {
      id: randomUUID(),
      tenant_id: this.tenantId,
      name: input.name.trim(),
      items: JSON.stringify(input.items.map((i) => ({ id: randomUUID(), label: i.label.trim(), critical: Boolean(i.critical) }))),
    };
    await this.tx.insertInto('fm.inspection_templates').values(row).execute();
    const dto = templateDto({ ...row, items: JSON.parse(row.items) });
    await this.changes.record(this.tx, { action: 'fm.inspection_template.created', entityType: 'inspection_template', entityId: row.id, after: dto }, { type: 'fm.inspection_template.created', subject: { type: 'inspection_template', id: row.id }, data: { templateId: row.id } });
    return dto;
  }

  private async template(id: string): Promise<{ id: string; name: string; items: TemplateItem[] }> {
    const t = await this.tx.selectFrom('fm.inspection_templates').selectAll().where('id', '=', id).executeTakeFirst();
    if (!t) throw Errors.validation([{ path: '/templateId', code: 'NOT_FOUND', message: 'inspection template not found' }]);
    return templateDto(t as Row);
  }

  // ----------------------------------------------------------------------------------------------- inspections

  private async dto(inspection: Row) {
    const template = await this.template(inspection.template_id as string).catch(() => null);
    const workOrder = await this.workOrders.get(inspection.work_order_id as string, { skipScope: true });
    const results = (inspection.results ?? []) as ResultItem[];
    return {
      id: inspection.id as string,
      workOrder,
      template: template ? { id: template.id, name: template.name } : null,
      items: (template?.items ?? []).map((i) => {
        const r = results.find((x) => x.itemId === i.id);
        return { ...i, outcome: r?.outcome ?? null, note: r?.note ?? null, followUpWorkOrderId: r?.followUpWorkOrderId ?? null };
      }),
      outcome: (inspection.outcome as 'pass' | 'fail' | null) ?? null,
    };
  }

  /** Creates a type-inspection work order and its inspection (fm.workorder.manage reach on the property). */
  async create(input: { propertyId: string; locationId?: string; assetId?: string; templateId: string; priority?: 'P1' | 'P2' | 'P3' | 'P4'; description?: string }) {
    const template = await this.template(input.templateId);
    const wo = await this.workOrders.createWorkOrder({
      propertyId: input.propertyId,
      locationId: input.locationId,
      assetId: input.assetId,
      priority: input.priority ?? 'P3',
      category: 'inspection',
      description: input.description?.trim() || `Inspection: ${template.name}`,
      type: 'inspection',
    });
    const id = randomUUID();
    await this.tx.insertInto('fm.inspections').values({ id, tenant_id: this.tenantId, work_order_id: wo.id as string, template_id: template.id, results: JSON.stringify([]), outcome: null }).execute();
    await this.changes.record(this.tx, { action: 'fm.inspection.created', entityType: 'inspection', entityId: id, after: { workOrderId: wo.id, templateId: template.id } }, { type: 'fm.inspection.created', subject: { type: 'inspection', id }, data: { inspectionId: id, workOrderId: wo.id } });
    return this.get(id);
  }

  /** Inspections whose work order is in the caller's fm.workorder.read reach, newest first. */
  async list(filters: { outcome?: 'pass' | 'fail' | 'open'; propertyId?: string } = {}) {
    let q = this.workOrders.listQuery('fm.workorder.read').innerJoin('fm.inspections as i', 'i.work_order_id', 'w.id').select(['i.id as inspection_id']);
    if (filters.propertyId) q = q.where('w.property_id', '=', filters.propertyId);
    if (filters.outcome === 'open') q = q.where('i.outcome', 'is', null);
    else if (filters.outcome) q = q.where('i.outcome', '=', filters.outcome);
    const rows = await q.orderBy('w.created_at', 'desc').limit(200).execute();
    const out = [];
    for (const r of rows) {
      const ins = await this.tx.selectFrom('fm.inspections').selectAll().where('id', '=', r.inspection_id as string).executeTakeFirstOrThrow();
      out.push(await this.dto(ins as Row));
    }
    return { data: out };
  }

  /** One inspection, 404 unless its work order is in the caller's fm.workorder.read reach. */
  async get(id: string, permission: 'fm.workorder.read' | 'fm.workorder.execute' | 'fm.workorder.manage' = 'fm.workorder.read') {
    const ins = await this.tx.selectFrom('fm.inspections').selectAll().where('id', '=', id).executeTakeFirst();
    if (!ins) throw Errors.notFound('Inspection not found');
    await this.workOrders.load(ins.work_order_id as string, { permission });
    return this.dto(ins as Row);
  }

  /** The assignee records answers while the inspection work order is in progress. */
  async recordResults(id: string, answers: Array<{ itemId: string; outcome: Outcome; note?: string | null }>) {
    const ins = await this.tx.selectFrom('fm.inspections').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!ins) throw Errors.notFound('Inspection not found');
    const wo = await this.workOrders.load(ins.work_order_id as string, { permission: 'fm.workorder.execute' });
    this.workOrders.assertExecutor(wo);
    if (wo.status !== 'in_progress') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'Inspection results are recorded while the work is in progress' });
    const template = await this.template(ins.template_id as string);
    const unknown = answers.filter((a) => !template.items.some((i) => i.id === a.itemId));
    if (unknown.length) throw Errors.validation(unknown.map((u) => ({ path: `/results/${u.itemId}`, code: 'NOT_FOUND', message: 'not an item of this inspection template' })));
    const results = mergeResults((ins.results ?? []) as ResultItem[], answers);
    const outcome = inspectionOutcome(template.items, results);
    await this.tx.updateTable('fm.inspections').set({ results: JSON.stringify(results), outcome }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'fm.inspection.results_recorded', entityType: 'inspection', entityId: id, after: { outcome, answered: results.length } }, { type: 'fm.inspection.results_recorded', subject: { type: 'inspection', id }, data: { inspectionId: id, outcome } });
    return this.get(id, 'fm.workorder.execute');
  }

  /**
   * A manager raises one reactive follow-up work order per failed item (all failed items, or the ones named), on the
   * same property, location and asset. An item that already has a follow-up is skipped, so a retry never doubles up.
   */
  async raiseFollowUps(id: string, input: { itemIds?: string[]; priority?: 'P1' | 'P2' | 'P3' | 'P4' }) {
    const ins = await this.tx.selectFrom('fm.inspections').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!ins) throw Errors.notFound('Inspection not found');
    const wo = await this.workOrders.load(ins.work_order_id as string, { permission: 'fm.workorder.manage' });
    const template = await this.template(ins.template_id as string);
    const results = [...((ins.results ?? []) as ResultItem[])];
    const failed = results.filter((r) => r.outcome === 'fail' && (!input.itemIds?.length || input.itemIds.includes(r.itemId)));
    if (input.itemIds?.length) {
      const notFailed = input.itemIds.filter((itemId) => !failed.some((r) => r.itemId === itemId));
      if (notFailed.length) throw Errors.validation(notFailed.map((x) => ({ path: `/itemIds/${x}`, code: 'NOT_FAILED', message: 'only a failed item gets a follow-up' })));
    }
    const created: string[] = [];
    for (const r of failed) {
      if (r.followUpWorkOrderId) continue;
      const label = template.items.find((i) => i.id === r.itemId)?.label ?? 'item';
      const follow = await this.workOrders.createWorkOrder({
        propertyId: wo.property_id as string,
        locationId: (wo.location_id as string | null) ?? undefined,
        assetId: (wo.asset_id as string | null) ?? undefined,
        priority: input.priority ?? 'P3',
        category: 'inspection_follow_up',
        trade: (wo.trade as string | null) ?? undefined,
        description: `Follow-up from inspection ${wo.number as string}: ${label}${r.note ? ` (${r.note})` : ''}`,
        type: 'reactive',
      });
      r.followUpWorkOrderId = follow.id as string;
      created.push(follow.id as string);
    }
    if (created.length) {
      await this.tx.updateTable('fm.inspections').set({ results: JSON.stringify(results) }).where('id', '=', id).execute();
      await this.changes.record(this.tx, { action: 'fm.inspection.follow_ups_raised', entityType: 'inspection', entityId: id, after: { workOrderIds: created } }, { type: 'fm.inspection.follow_ups_raised', subject: { type: 'inspection', id }, data: { inspectionId: id, workOrderIds: created, actorId: currentContext()?.principal?.actorId ?? null } });
    }
    return { created, inspection: await this.get(id, 'fm.workorder.manage') };
  }
}
