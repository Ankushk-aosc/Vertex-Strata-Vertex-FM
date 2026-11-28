/**
 * Strata insurance & compliance register (BACKEND_AUDIT M5; F-ST-14, WF-27, FR-ST-26, BR-ST-22, US-25, FT-ST-30).
 * Rules are in insurance.rules.ts.
 *
 * Staff holding strata.insurance.manage (strata manager and accountant; the auditor reads only), scheme scope:
 * - Insurance policies per scheme: insurer, policy number, type, sum insured, premium, start and end (end after start),
 *   the certificate document and notes. Renewing a policy records the new one and links it to the one it replaces;
 *   a policy is renewed once.
 * - Compliance items per scheme (e.g. the annual fire safety statement): type, due date, evidence document, notes.
 *   Completing one can schedule the next occurrence (nextDueDate).
 * - Status is derived from the dates (rules). The register across every scheme the caller reaches can be filtered by
 *   status, which is the "expiring policies" report of WF-27.
 * Reminders (BR-ST-22): a renewal task (platform.tasks, source automation) is created once a policy is inside its
 * renewal window, and a reminder task once a compliance item is inside its reminder window. Writes create it at once
 * (so a policy recorded with 59 days left has its task straight away, FT-ST-30); the daily job catches the rest as
 * dates come into the window. A policy or item creates one such task: moving the date out of the window cancels an
 * open one, renewing or completing marks it done, and one staff closed or cancelled is not recreated.
 * Not built: e-mail reminders (the task appears in the shared task list), insurer integrations, certificate-of-currency
 * generation, premium invoicing or ledger postings (premiums are paid through supplier invoices).
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { DB, TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Db, type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import {
  type ComplianceStatus,
  DEFAULT_COMPLIANCE_REMINDER_DAYS,
  DEFAULT_RENEWAL_DAYS,
  type PolicyStatus,
  complianceReminderDue,
  complianceStatus,
  daysBetween,
  policyStatus,
  renewalTaskDue,
  windowDays,
} from './insurance.rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d).slice(0, 10));
const isoTime = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));
const num = (v: unknown) => (v == null ? null : Number(v));

export interface PolicyInput {
  insurer: string;
  policyNo: string;
  type: string;
  sumInsuredCents?: number | null;
  premiumCents?: number | null;
  startDate: string;
  endDate: string;
  documentId?: string | null;
  notes?: string | null;
}
export type PolicyPatch = Partial<PolicyInput>;
export interface RenewInput extends Partial<Omit<PolicyInput, 'policyNo' | 'endDate'>> {
  policyNo: string;
  endDate: string;
}
export interface ComplianceInput {
  type: string;
  dueDate: string;
  documentId?: string | null;
  notes?: string | null;
}
export type CompliancePatch = Partial<ComplianceInput>;
export interface CompleteInput {
  documentId?: string;
  notes?: string;
  nextDueDate?: string;
}

const POLICY_STATUSES: readonly PolicyStatus[] = ['pending', 'active', 'expiring', 'expired', 'renewed'];
const COMPLIANCE_STATUSES: readonly ComplianceStatus[] = ['open', 'due_soon', 'overdue', 'completed'];
export { COMPLIANCE_STATUSES, POLICY_STATUSES };

@Injectable()
export class InsuranceService {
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

  private get actorId(): string | null {
    return currentContext()?.principal?.actorId ?? null;
  }

  /** Today in the tenant's timezone (as arrears does): a policy ends on the tenant's local date. */
  private async today(at: Date = this.clock.now()): Promise<string> {
    const t = await this.tx.selectFrom('platform.tenants').select('timezone').where('id', '=', this.tenantId).executeTakeFirst();
    return localDate(at, (t?.timezone as string | undefined) ?? 'Australia/Brisbane');
  }

  private record(action: string, entityType: string, id: string, after: unknown, data: Record<string, unknown>, before?: unknown) {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  // ------------------------------------------------------------------------------------------------------ reach

  private scope() {
    return { ...scopeOf(currentContext()?.principal, 'strata.insurance.manage'), lotIds: [], ownLotsOf: undefined };
  }

  /** The scheme if the caller reaches it for strata.insurance.manage; 404 otherwise. */
  private async scheme(schemeId: string, notFound = 'Scheme not found') {
    const s = await this.tx
      .selectFrom('strata.schemes')
      .select(['id', 'name', 'settings'])
      .where('id', '=', schemeId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, this.scope(), { scheme: 'id' }))
      .executeTakeFirst();
    if (!s) throw Errors.notFound(notFound);
    return s as Row;
  }

  private renewalDays(scheme: Row) {
    return windowDays((scheme.settings as Row | null)?.insurance?.renewalDays, DEFAULT_RENEWAL_DAYS);
  }

  private reminderDays(scheme: Row) {
    return windowDays((scheme.settings as Row | null)?.compliance?.reminderDays, DEFAULT_COMPLIANCE_REMINDER_DAYS);
  }

  /** A certificate or evidence document must be a live, not infected, document of this tenant (RLS limits the read). */
  private async checkDocument(documentId: string | null | undefined) {
    if (!documentId) return;
    const d = await this.tx.selectFrom('platform.documents').select(['id', 'scan_status']).where('id', '=', documentId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!d) throw Errors.validation([{ path: '/documentId', code: 'UNKNOWN_DOCUMENT', message: 'no such document' }]);
    if (d.scan_status === 'infected') throw Errors.validation([{ path: '/documentId', code: 'DOCUMENT_INFECTED', message: 'the document failed its virus scan' }]);
  }

  private checkDates(startDate: string, endDate: string) {
    if (daysBetween(startDate, endDate) <= 0) throw Errors.validation([{ path: '/endDate', code: 'END_BEFORE_START', message: 'the end date must be after the start date' }]);
  }

  // -------------------------------------------------------------------------------------------------- policies

  private policyQuery() {
    return this.tx
      .selectFrom('strata.insurance_policies as p')
      .innerJoin('strata.schemes as s', 's.id', 'p.scheme_id')
      .leftJoin('strata.insurance_policies as n', 'n.renewed_from_id', 'p.id')
      .selectAll('p')
      .select(['s.name as scheme_name', 's.settings as scheme_settings', 'n.id as renewed_by_id'])
      .where('s.deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, this.scope(), { scheme: 'p.scheme_id' }));
  }

  private policyDto(p: Row, today: string) {
    const renewalDays = this.renewalDays({ settings: p.scheme_settings });
    const startDate = iso(p.start_date)!;
    const endDate = iso(p.end_date)!;
    return {
      id: p.id,
      schemeId: p.scheme_id,
      schemeName: p.scheme_name,
      insurer: p.insurer,
      policyNo: p.policy_no,
      type: p.type,
      sumInsuredCents: num(p.sum_insured_cents),
      premiumCents: num(p.premium_cents),
      startDate,
      endDate,
      status: policyStatus({ startDate, endDate, renewed: p.renewed_by_id != null }, today, renewalDays),
      daysToExpiry: daysBetween(today, endDate),
      renewalWindowDays: renewalDays,
      documentId: p.document_id ?? null,
      notes: p.notes ?? null,
      renewedFromId: p.renewed_from_id ?? null,
      renewedById: p.renewed_by_id ?? null,
      renewalTaskId: p.renewal_task_id ?? null,
      createdAt: isoTime(p.created_at),
      updatedAt: isoTime(p.updated_at),
    };
  }

  private async loadPolicy(id: string) {
    const p = await this.policyQuery().where('p.id', '=', id).executeTakeFirst();
    if (!p) throw Errors.notFound('Insurance policy not found');
    return p as Row;
  }

  async listPolicies(schemeId: string) {
    await this.scheme(schemeId);
    const rows = await this.policyQuery().where('p.scheme_id', '=', schemeId).orderBy('p.end_date', 'desc').orderBy('p.created_at', 'desc').execute();
    const today = await this.today();
    return { data: rows.map((r) => this.policyDto(r as Row, today)) };
  }

  /** The register across every scheme the caller reaches, soonest end first (WF-27 "expiring policies"). */
  async register(q: { status?: PolicyStatus; schemeId?: string }) {
    let qb = this.policyQuery();
    if (q.schemeId) qb = qb.where('p.scheme_id', '=', q.schemeId);
    const today = await this.today();
    const rows = (await qb.orderBy('p.end_date').orderBy('p.created_at').limit(1000).execute()).map((r) => this.policyDto(r as Row, today));
    return { data: q.status ? rows.filter((r) => r.status === q.status) : rows };
  }

  async getPolicy(id: string) {
    return this.policyDto(await this.loadPolicy(id), await this.today());
  }

  async createPolicy(schemeId: string, input: PolicyInput, renewedFromId: string | null = null) {
    await this.scheme(schemeId);
    this.checkDates(input.startDate, input.endDate);
    await this.checkDocument(input.documentId);
    const id = randomUUID();
    await this.tx
      .insertInto('strata.insurance_policies')
      .values({
        id,
        tenant_id: this.tenantId,
        scheme_id: schemeId,
        insurer: input.insurer,
        policy_no: input.policyNo,
        type: input.type,
        sum_insured_cents: input.sumInsuredCents ?? null,
        premium_cents: input.premiumCents ?? null,
        start_date: input.startDate,
        end_date: input.endDate,
        document_id: input.documentId ?? null,
        notes: input.notes ?? null,
        renewed_from_id: renewedFromId,
        created_by: this.actorId,
      })
      .execute();
    const today = await this.today();
    await this.syncPolicyTask(await this.loadPolicy(id), today);
    const dto = this.policyDto(await this.loadPolicy(id), today);
    await this.record(renewedFromId ? 'strata.insurance.renewed' : 'strata.insurance.created', 'insurance_policy', id, dto, { schemeId, policyId: id, renewedFromId, endDate: dto.endDate });
    return dto;
  }

  async updatePolicy(id: string, patch: PolicyPatch) {
    const before = await this.loadPolicy(id);
    const startDate = patch.startDate ?? iso(before.start_date)!;
    const endDate = patch.endDate ?? iso(before.end_date)!;
    this.checkDates(startDate, endDate);
    if (patch.documentId !== undefined) await this.checkDocument(patch.documentId);
    const set: Row = { updated_at: this.clock.now() };
    if (patch.insurer !== undefined) set.insurer = patch.insurer;
    if (patch.policyNo !== undefined) set.policy_no = patch.policyNo;
    if (patch.type !== undefined) set.type = patch.type;
    if (patch.sumInsuredCents !== undefined) set.sum_insured_cents = patch.sumInsuredCents;
    if (patch.premiumCents !== undefined) set.premium_cents = patch.premiumCents;
    if (patch.startDate !== undefined) set.start_date = patch.startDate;
    if (patch.endDate !== undefined) set.end_date = patch.endDate;
    if (patch.documentId !== undefined) set.document_id = patch.documentId;
    if (patch.notes !== undefined) set.notes = patch.notes;
    await this.tx.updateTable('strata.insurance_policies').set(set).where('id', '=', id).execute();
    const today = await this.today();
    await this.syncPolicyTask(await this.loadPolicy(id), today);
    const dto = this.policyDto(await this.loadPolicy(id), today);
    await this.record('strata.insurance.updated', 'insurance_policy', id, dto, { schemeId: dto.schemeId, policyId: id, fields: Object.keys(patch) }, this.policyDto(before, today));
    return dto;
  }

  /** Record the replacement policy. The old one becomes `renewed` and its renewal task is done. */
  async renewPolicy(id: string, input: RenewInput) {
    const old = await this.loadPolicy(id);
    if (old.renewed_by_id) throw new AppError(409, 'ALREADY_RENEWED', { detail: 'this policy has already been renewed' });
    const next = await this.createPolicy(
      old.scheme_id as string,
      {
        insurer: input.insurer ?? old.insurer,
        policyNo: input.policyNo,
        type: input.type ?? old.type,
        sumInsuredCents: input.sumInsuredCents !== undefined ? input.sumInsuredCents : num(old.sum_insured_cents),
        premiumCents: input.premiumCents !== undefined ? input.premiumCents : num(old.premium_cents),
        startDate: input.startDate ?? iso(old.end_date)!,
        endDate: input.endDate,
        documentId: input.documentId ?? null,
        notes: input.notes ?? null,
      },
      id,
    ).catch((err: unknown) => {
      // two renewals racing: the UNIQUE (renewed_from_id) constraint keeps one
      if ((err as { code?: string }).code === '23505') throw new AppError(409, 'ALREADY_RENEWED', { detail: 'this policy has already been renewed' });
      throw err;
    });
    const today = await this.today();
    await this.syncPolicyTask(await this.loadPolicy(id), today);
    return { previous: this.policyDto(await this.loadPolicy(id), today), policy: next };
  }

  /**
   * BR-ST-22: keep the policy's renewal task in step with its dates. Inside the window with no task: create it.
   * An open task: renewed ⇒ done; out of the window again ⇒ cancelled (and forgotten, so it can come back);
   * otherwise its due date follows the end date. A task staff closed or cancelled is left alone.
   */
  private async syncPolicyTask(p: Row, today: string) {
    const renewed = p.renewed_by_id != null;
    const endDate = iso(p.end_date)!;
    const due = renewalTaskDue({ endDate, renewed }, today, this.renewalDays({ settings: p.scheme_settings }));
    const task = p.renewal_task_id ? await this.tx.selectFrom('platform.tasks').select(['id', 'status']).where('id', '=', p.renewal_task_id).executeTakeFirst() : undefined;
    if (task) {
      if (task.status !== 'open') return;
      if (renewed) return this.closeTask(task.id as string, 'done');
      if (!due) {
        await this.closeTask(task.id as string, 'cancelled');
        await this.tx.updateTable('strata.insurance_policies').set({ renewal_task_id: null }).where('id', '=', p.id).execute();
        return;
      }
      await this.tx.updateTable('platform.tasks').set({ due_at: new Date(`${endDate}T00:00:00Z`), description: this.policyTaskDescription(p) }).where('id', '=', task.id).execute();
      return;
    }
    if (!due) return;
    const taskId = randomUUID();
    await this.tx
      .insertInto('platform.tasks')
      .values({
        id: taskId,
        tenant_id: this.tenantId,
        title: `Renew ${p.type} insurance for ${p.scheme_name}`,
        description: this.policyTaskDescription(p),
        due_at: new Date(`${endDate}T00:00:00Z`),
        priority: 'high',
        entity_type: 'insurance_policy',
        entity_id: p.id,
        source: 'automation',
        rule_key: 'insurance.renewal',
      })
      .execute();
    // Guarded so two writers (a request and the daily job) cannot both attach a task.
    const attached = await this.tx.updateTable('strata.insurance_policies').set({ renewal_task_id: taskId }).where('id', '=', p.id).where('renewal_task_id', 'is', null).executeTakeFirst();
    if (Number(attached.numUpdatedRows) === 0) {
      await this.tx.deleteFrom('platform.tasks').where('id', '=', taskId).execute();
      return;
    }
    await this.record('strata.insurance.renewal_due', 'insurance_policy', p.id as string, { taskId, endDate }, { schemeId: p.scheme_id, policyId: p.id, taskId, endDate });
  }

  private policyTaskDescription(p: Row) {
    return `${p.scheme_name}: policy ${p.policy_no} with ${p.insurer} ends ${iso(p.end_date)}.`;
  }

  private async closeTask(id: string, status: 'done' | 'cancelled') {
    await this.tx.updateTable('platform.tasks').set({ status, completed_at: this.clock.now() }).where('id', '=', id).where('status', '=', 'open').execute();
  }

  // ------------------------------------------------------------------------------------------------ compliance

  private itemQuery() {
    return this.tx
      .selectFrom('strata.compliance_items as i')
      .innerJoin('strata.schemes as s', 's.id', 'i.scheme_id')
      .selectAll('i')
      .select(['s.name as scheme_name', 's.settings as scheme_settings'])
      .where('s.deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, this.scope(), { scheme: 'i.scheme_id' }));
  }

  private itemDto(i: Row, today: string) {
    const reminderDays = this.reminderDays({ settings: i.scheme_settings });
    const dueDate = iso(i.due_date)!;
    return {
      id: i.id,
      schemeId: i.scheme_id,
      schemeName: i.scheme_name,
      type: i.type,
      dueDate,
      status: complianceStatus({ dueDate, completed: i.status === 'completed' }, today, reminderDays),
      daysToDue: daysBetween(today, dueDate),
      reminderWindowDays: reminderDays,
      documentId: i.document_id ?? null,
      notes: i.notes ?? null,
      reminderTaskId: i.reminder_task_id ?? null,
      completedAt: isoTime(i.completed_at),
      createdAt: isoTime(i.created_at),
      updatedAt: isoTime(i.updated_at),
    };
  }

  private async loadItem(id: string) {
    const i = await this.itemQuery().where('i.id', '=', id).executeTakeFirst();
    if (!i) throw Errors.notFound('Compliance item not found');
    return i as Row;
  }

  async listItems(schemeId: string) {
    await this.scheme(schemeId);
    const today = await this.today();
    const rows = await this.itemQuery().where('i.scheme_id', '=', schemeId).orderBy('i.due_date').orderBy('i.created_at').execute();
    return { data: rows.map((r) => this.itemDto(r as Row, today)) };
  }

  async itemRegister(q: { status?: ComplianceStatus; schemeId?: string }) {
    let qb = this.itemQuery();
    if (q.schemeId) qb = qb.where('i.scheme_id', '=', q.schemeId);
    const today = await this.today();
    const rows = (await qb.orderBy('i.due_date').orderBy('i.created_at').limit(1000).execute()).map((r) => this.itemDto(r as Row, today));
    return { data: q.status ? rows.filter((r) => r.status === q.status) : rows };
  }

  async getItem(id: string) {
    return this.itemDto(await this.loadItem(id), await this.today());
  }

  async createItem(schemeId: string, input: ComplianceInput, action = 'strata.compliance.created') {
    await this.scheme(schemeId);
    await this.checkDocument(input.documentId);
    const id = randomUUID();
    await this.tx
      .insertInto('strata.compliance_items')
      .values({ id, tenant_id: this.tenantId, scheme_id: schemeId, type: input.type, due_date: input.dueDate, status: 'open', document_id: input.documentId ?? null, notes: input.notes ?? null, created_by: this.actorId })
      .execute();
    const today = await this.today();
    await this.syncItemTask(await this.loadItem(id), today);
    const dto = this.itemDto(await this.loadItem(id), today);
    await this.record(action, 'compliance_item', id, dto, { schemeId, itemId: id, dueDate: dto.dueDate });
    return dto;
  }

  async updateItem(id: string, patch: CompliancePatch) {
    const before = await this.loadItem(id);
    if (before.status === 'completed') throw new AppError(409, 'INVALID_STATE', { detail: 'a completed compliance item cannot be changed' });
    if (patch.documentId !== undefined) await this.checkDocument(patch.documentId);
    const set: Row = { updated_at: this.clock.now() };
    if (patch.type !== undefined) set.type = patch.type;
    if (patch.dueDate !== undefined) set.due_date = patch.dueDate;
    if (patch.documentId !== undefined) set.document_id = patch.documentId;
    if (patch.notes !== undefined) set.notes = patch.notes;
    await this.tx.updateTable('strata.compliance_items').set(set).where('id', '=', id).execute();
    const today = await this.today();
    await this.syncItemTask(await this.loadItem(id), today);
    const dto = this.itemDto(await this.loadItem(id), today);
    await this.record('strata.compliance.updated', 'compliance_item', id, dto, { schemeId: dto.schemeId, itemId: id, fields: Object.keys(patch) }, this.itemDto(before, today));
    return dto;
  }

  /** Complete an item (with its evidence); `nextDueDate` schedules the next occurrence, e.g. next year's statement. */
  async completeItem(id: string, input: CompleteInput) {
    const before = await this.loadItem(id);
    if (before.status === 'completed') throw new AppError(409, 'INVALID_STATE', { detail: 'this compliance item is already completed' });
    if (input.nextDueDate && daysBetween(iso(before.due_date)!, input.nextDueDate) <= 0) {
      throw Errors.validation([{ path: '/nextDueDate', code: 'NEXT_NOT_LATER', message: 'the next due date must be after this one' }]);
    }
    await this.checkDocument(input.documentId);
    const set: Row = { status: 'completed', completed_at: this.clock.now(), completed_by: this.actorId, updated_at: this.clock.now() };
    if (input.documentId) set.document_id = input.documentId;
    if (input.notes !== undefined) set.notes = input.notes;
    await this.tx.updateTable('strata.compliance_items').set(set).where('id', '=', id).where('status', '=', 'open').execute();
    if (before.reminder_task_id) await this.closeTask(before.reminder_task_id as string, 'done');
    const today = await this.today();
    const item = this.itemDto(await this.loadItem(id), today);
    await this.record('strata.compliance.completed', 'compliance_item', id, item, { schemeId: item.schemeId, itemId: id }, this.itemDto(before, today));
    const next = input.nextDueDate ? await this.createItem(before.scheme_id as string, { type: before.type as string, dueDate: input.nextDueDate }) : null;
    return { item, next };
  }

  /** The compliance twin of syncPolicyTask: one reminder task per item, kept in step with its due date. */
  private async syncItemTask(i: Row, today: string) {
    const dueDate = iso(i.due_date)!;
    const completed = i.status === 'completed';
    const due = complianceReminderDue({ dueDate, completed }, today, this.reminderDays({ settings: i.scheme_settings }));
    const task = i.reminder_task_id ? await this.tx.selectFrom('platform.tasks').select(['id', 'status']).where('id', '=', i.reminder_task_id).executeTakeFirst() : undefined;
    if (task) {
      if (task.status !== 'open') return;
      if (completed) return this.closeTask(task.id as string, 'done');
      if (!due) {
        await this.closeTask(task.id as string, 'cancelled');
        await this.tx.updateTable('strata.compliance_items').set({ reminder_task_id: null }).where('id', '=', i.id).execute();
        return;
      }
      await this.tx.updateTable('platform.tasks').set({ due_at: new Date(`${dueDate}T00:00:00Z`), title: `${i.type} due for ${i.scheme_name}` }).where('id', '=', task.id).execute();
      return;
    }
    if (!due) return;
    const taskId = randomUUID();
    await this.tx
      .insertInto('platform.tasks')
      .values({
        id: taskId,
        tenant_id: this.tenantId,
        title: `${i.type} due for ${i.scheme_name}`,
        description: `${i.scheme_name}: ${i.type} is due on ${dueDate}.`,
        due_at: new Date(`${dueDate}T00:00:00Z`),
        priority: 'high',
        entity_type: 'compliance_item',
        entity_id: i.id,
        source: 'automation',
        rule_key: 'compliance.reminder',
      })
      .execute();
    const attached = await this.tx.updateTable('strata.compliance_items').set({ reminder_task_id: taskId }).where('id', '=', i.id).where('reminder_task_id', 'is', null).executeTakeFirst();
    if (Number(attached.numUpdatedRows) === 0) {
      await this.tx.deleteFrom('platform.tasks').where('id', '=', taskId).execute();
      return;
    }
    await this.record('strata.compliance.reminder_due', 'compliance_item', i.id as string, { taskId, dueDate }, { schemeId: i.scheme_id, itemId: i.id, taskId, dueDate });
  }

  // ------------------------------------------------------------------------------------------------- daily job

  /** Create the renewal and reminder tasks that came due since the last run (worker job; no principal, whole tenant). */
  async sweep(at?: Date) {
    const today = await this.today(at);
    let renewals = 0;
    let reminders = 0;
    const horizon = sql<string>`(${today}::date + 365)`;
    const policies = await this.policyQuery().where('p.renewal_task_id', 'is', null).where('n.id', 'is', null).where('p.end_date', '<=', horizon).execute();
    for (const p of policies) {
      if (!renewalTaskDue({ endDate: iso(p.end_date)!, renewed: false }, today, this.renewalDays({ settings: p.scheme_settings }))) continue;
      await this.syncPolicyTask(p as Row, today);
      renewals++;
    }
    const items = await this.itemQuery().where('i.reminder_task_id', 'is', null).where('i.status', '=', 'open').where('i.due_date', '<=', horizon).execute();
    for (const i of items) {
      if (!complianceReminderDue({ dueDate: iso(i.due_date)!, completed: false }, today, this.reminderDays({ settings: i.scheme_settings }))) continue;
      await this.syncItemTask(i as Row, today);
      reminders++;
    }
    return { renewals, reminders };
  }
}

export const INSURANCE_REMINDERS_JOB = 'insurance-reminders';

/** Daily: BR-ST-22 renewal tasks and compliance reminders for every active Strata tenant. */
@Injectable()
export class InsuranceRemindersJob {
  readonly name = INSURANCE_REMINDERS_JOB;
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly insurance: InsuranceService,
  ) {}

  async run(at: Date) {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', '=', 'active').where(sql<boolean>`'strata' = ANY(products)`).execute();
    let renewals = 0;
    let reminders = 0;
    for (const t of tenants) {
      const r = await this.tenantTx.run(() => this.insurance.sweep(at), { tenantId: t.id as string });
      renewals += r.renewals;
      reminders += r.reminders;
    }
    return { tenants: tenants.length, renewals, reminders };
  }
}
