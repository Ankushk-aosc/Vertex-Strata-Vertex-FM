/**
 * Notification dispatcher (VX-009; COMMON_SERVICES.md "Notifications", BR-SH-04, NOTIFICATION_AND_WEBHOOK_TESTS.md).
 *
 * notify() resolves the recipient (user and/or contact), renders the template (tenant override in
 * platform.notification_templates, else the built-in default below) and delivers:
 *  - in_app: always recorded for a recipient who is a user (the bell, GET /notifications, SSE);
 *  - one external channel: the first of the contact's channel_order (default email) that succeeds. Each channel is
 *    tried up to 3 times; on failure the next channel is the fallback (NOT-02: SMS fails → email).
 *  - opt-outs: a contact who opted out of the notification's category gets nothing external, except statutory notices,
 *    which are always sent (BR-SH-04, NOT-03).
 * Every attempt is a platform.notifications row with status sent / failed and the attempt count.
 *
 * PROPOSED (flagged): which events notify whom (NotificationsConsumer) and the default template wording.
 */
import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import type { Tx } from '../../core/request-context';
import { ChannelSenders } from './channels';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type Channel = 'email' | 'sms' | 'in_app';
export type Category = 'operational' | 'marketing' | 'statutory';

export interface NotifyInput {
  templateKey: string;
  userId?: string;
  contactId?: string;
  /** A plain email address for a recipient who is neither a user nor a contact (e.g. a supplier's address on file). */
  email?: string;
  data: Record<string, unknown>;
  category?: Category;
  /** Only these channels (e.g. a campaign's chosen channels); default: all. Email stays the fallback only if allowed. */
  channels?: Channel[];
  /** Text already rendered by the caller (e.g. a campaign's merge fields); used instead of the template, line breaks kept. */
  rendered?: { subject: string; body: string };
}

export const MAX_ATTEMPTS = 3;

/** Built-in templates ({{name}} placeholders; values are inserted as plain text). Tenants override per key/channel. */
export const DEFAULT_TEMPLATES: Record<string, { subject: string; body: string }> = {
  'fm.workorder.assigned': { subject: 'New job {{number}}', body: 'You have been assigned work order {{number}} ({{priority}}): {{description}}' },
  'fm.workorder.sla_at_risk': { subject: '{{number}} is at risk of breaching its SLA', body: 'Work order {{number}} has used 80% of its {{target}} time.' },
  'fm.workorder.sla_breached': { subject: '{{number}} has breached its SLA', body: 'Work order {{number}} has passed its {{target}} due time.' },
  'fm.workorder.completed': { subject: '{{number}} completed', body: 'Work order {{number}} was completed and is ready to verify.' },
  'approval.requested': { subject: 'Approval needed: {{title}}', body: '{{title}} needs your approval ({{amount}}).' },
  'approval.decided': { subject: '{{title}} was {{decision}}', body: 'Your request "{{title}}" was {{decision}}{{commentSuffix}}.' },
  'approval.expired': { subject: 'Approval expired: {{title}}', body: '{{title}} was not decided within 7 days and needs follow-up.' },
  'strata.levy.notice': { subject: 'Levy notice – {{scheme}} lot {{lotNumber}}', body: 'Your levy of {{total}} is due on {{dueDate}}. Pay online: {{payUrl}} (reference {{crn}}).' },
  // Arrears notices (VX-025, ARREARS_AND_DEBT_RECOVERY.md levels: reminder, final notice, referral eligible). Wording PROPOSED.
  'arrears.l1': { subject: 'Reminder: levies overdue – {{scheme}} lot {{lotNumber}}', body: 'Lot {{lotNumber}} at {{scheme}} has {{balance}} overdue ({{days}} days). Please pay now or contact us to arrange a payment plan.' },
  'arrears.l2': { subject: 'Final notice: levies overdue – {{scheme}} lot {{lotNumber}}', body: 'Lot {{lotNumber}} at {{scheme}} still has {{balance}} overdue ({{days}} days). Please pay or contact us within 14 days; your strata manager will call you.' },
  'arrears.l3': { subject: 'Overdue levies may be referred for recovery – {{scheme}} lot {{lotNumber}}', body: 'Lot {{lotNumber}} at {{scheme}} has {{balance}} overdue ({{days}} days). The debt is now eligible for referral to a collections agency.' },
  // Supplier bank details (SECURITY_ARCHITECTURE.md "notify supplier"); wording PROPOSED. Last 4 digits only.
  'supplier.bank_details_changed': { subject: 'Your bank details with us were changed', body: 'The bank account we pay {{supplierName}} into is now the account ending {{last4}}{{previousSuffix}}. {{holdSentence}}If you did not ask for this change, contact us straight away.' },
  'statutory.notice': { subject: '{{title}}', body: '{{body}}' },
  generic: { subject: '{{title}}', body: '{{body}}' },
};

export function render(template: string, data: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, key: string) => {
    const v = key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Row)[k] : undefined), data);
    return v == null ? '' : String(v).replace(/[\r\n]+/g, ' ');
  });
}

export const notificationDto = (r: Row) => ({
  id: r.id,
  channel: r.channel,
  templateKey: r.template_key,
  title: r.payload?.subject ?? null,
  body: r.payload?.body ?? null,
  data: r.payload?.data ?? {},
  status: r.status,
  createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  read: r.status === 'read',
});

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly senders: ChannelSenders,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId() {
    return this.tenantTx.currentTenantId();
  }

  private async template(key: string, channel: Channel) {
    const t = await this.tx
      .selectFrom('platform.notification_templates')
      .select(['subject', 'body'])
      .where('key', '=', key)
      .where('channel', 'in', [channel, 'any'])
      .where((eb) => eb.or([eb('tenant_id', '=', this.tenantId), eb('tenant_id', 'is', null)]))
      .orderBy(sql`tenant_id IS NULL`)
      .executeTakeFirst();
    return (t as { subject: string | null; body: string } | undefined) ?? DEFAULT_TEMPLATES[key] ?? DEFAULT_TEMPLATES.generic!;
  }

  private async recipient(input: NotifyInput) {
    const user = input.userId ? await this.tx.selectFrom('platform.users').select(['id', 'email', 'phone', 'name']).where('id', '=', input.userId).executeTakeFirst() : undefined;
    let contact: Row | undefined;
    if (input.contactId) contact = await this.tx.selectFrom('platform.contacts').selectAll().where('id', '=', input.contactId).where('deleted_at', 'is', null).executeTakeFirst();
    else if (input.userId) contact = await this.tx.selectFrom('platform.contacts').selectAll().where('user_id', '=', input.userId).where('deleted_at', 'is', null).executeTakeFirst();
    const prefs = contact ? await this.tx.selectFrom('platform.contact_preferences').selectAll().where('contact_id', '=', contact.id).executeTakeFirst() : undefined;
    return {
      userId: (user?.id as string) ?? (contact?.user_id as string) ?? null,
      contactId: (contact?.id as string) ?? null,
      email: input.email ?? (contact?.email as string) ?? (user?.email as string) ?? null,
      phone: (contact?.phone as string) ?? (user?.phone as string) ?? null,
      channelOrder: ((prefs?.channel_order as string[]) ?? ['email', 'in_app']) as Channel[],
      optOuts: (prefs?.opt_outs as string[]) ?? [],
    };
  }

  private async insert(r: { userId: string | null; contactId: string | null; channel: Channel; key: string; payload: Row; status: string; attempts: number; providerId?: string }) {
    const id = randomUUID();
    await this.tx
      .insertInto('platform.notifications')
      .values({ id, tenant_id: this.tenantId, recipient_user_id: r.userId, recipient_contact_id: r.contactId, channel: r.channel, template_key: r.key, payload: JSON.stringify(r.payload), status: r.status, provider_id: r.providerId ?? null, attempts: r.attempts, sent_at: r.status === 'sent' || r.status === 'delivered' ? new Date() : null })
      .execute();
    return id;
  }

  /** Delivers one notification; returns the rows written (channel → status). Must run inside a tenant transaction. */
  async notify(input: NotifyInput): Promise<Array<{ id: string; channel: Channel; status: string; attempts: number }>> {
    const to = await this.recipient(input);
    if (!to.userId && !to.contactId && !input.email) throw Errors.validation([{ path: '/recipient', code: 'NOT_FOUND', message: 'recipient not found' }]);
    const category = input.category ?? 'operational';
    const statutory = category === 'statutory';
    const out: Array<{ id: string; channel: Channel; status: string; attempts: number }> = [];
    const allowed = (c: Channel) => !input.channels || input.channels.includes(c);
    const text = async (channel: Channel) => {
      if (input.rendered) return input.rendered;
      const t = await this.template(input.templateKey, channel);
      return { subject: render(t.subject ?? '', input.data), body: render(t.body, input.data) };
    };

    if (to.userId && allowed('in_app')) {
      const { subject, body } = await text('in_app');
      const payload = { subject, body, data: input.data, category };
      out.push({ id: await this.insert({ userId: to.userId, contactId: to.contactId, channel: 'in_app', key: input.templateKey, payload, status: 'delivered', attempts: 1 }), channel: 'in_app', status: 'delivered', attempts: 1 });
    }

    if (!statutory && to.optOuts.includes(category)) return out;
    const order = to.channelOrder.filter((c): c is 'email' | 'sms' => c === 'email' || c === 'sms');
    if (!order.includes('email')) order.push('email'); // email is always the last-resort fallback
    for (const channel of order.filter(allowed)) {
      const address = channel === 'email' ? to.email : to.phone;
      if (!address) continue;
      const { subject, body } = await text(channel);
      let attempts = 0;
      let providerId: string | undefined;
      let error: string | undefined;
      while (attempts < MAX_ATTEMPTS && !providerId) {
        attempts += 1;
        try {
          providerId = (channel === 'email' ? await this.senders.email({ to: address, subject, text: body }) : await this.senders.sms({ to: address, body: `${subject}: ${body}` })).providerId;
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
        }
      }
      const status = providerId ? 'sent' : 'failed';
      const id = await this.insert({ userId: to.userId, contactId: to.contactId, channel, key: input.templateKey, payload: { subject, body, data: input.data, category, ...(error && !providerId ? { error } : {}) }, status, attempts, providerId });
      out.push({ id, channel, status, attempts });
      if (providerId) break;
      this.logger.warn(`${channel} delivery of ${input.templateKey} failed after ${attempts} attempts; trying the next channel`);
    }
    return out;
  }

  // ---------------------------------------------------------------- in-app inbox (the caller's own)

  list(userId: string, opts: { unreadOnly?: boolean; limit?: number } = {}) {
    let q = this.tx.selectFrom('platform.notifications').selectAll().where('recipient_user_id', '=', userId).where('channel', '=', 'in_app');
    if (opts.unreadOnly) q = q.where('status', '!=', 'read');
    return q.orderBy('created_at', 'desc').limit(Math.min(opts.limit ?? 50, 200)).execute();
  }

  async unreadCount(userId: string) {
    const r = await this.tx.selectFrom('platform.notifications').select(sql<number>`count(*)::int`.as('n')).where('recipient_user_id', '=', userId).where('channel', '=', 'in_app').where('status', '!=', 'read').executeTakeFirstOrThrow();
    return r.n;
  }

  async markRead(userId: string, id: string) {
    const r = await this.tx.updateTable('platform.notifications').set({ status: 'read' }).where('id', '=', id).where('recipient_user_id', '=', userId).where('channel', '=', 'in_app').returningAll().executeTakeFirst();
    if (!r) throw Errors.notFound();
    return notificationDto(r);
  }

  async markAllRead(userId: string) {
    const r = await this.tx.updateTable('platform.notifications').set({ status: 'read' }).where('recipient_user_id', '=', userId).where('channel', '=', 'in_app').where('status', '!=', 'read').executeTakeFirst();
    return { updated: Number(r.numUpdatedRows) };
  }
}
