/**
 * Strata Comms campaigns and community / committee walls (BACKEND_AUDIT M4; WF-12, F-ST-11/13, BR-ST-21;
 * docs/03-strata/OWNER_PORTAL_AND_COMMS.md). Rules are in comms.rules.ts.
 *
 * Campaigns (strata.campaign.send, strata managers; every audience scheme must be in the caller's reach):
 * - subject, body with merge fields ({{owner.first_name}}, {{lot.label}}, {{scheme.name}}, {{balance.total}}),
 *   category (operational: opt-outs respected; statutory: always sent, BR-SH-04), channels (email, sms, in_app),
 *   audience filters: schemes, buildings, roles (owner, occupier, committee), ownership types.
 * - The audience is resolved from live data when previewed, tested and sent (BR-ST-21), not stored: current
 *   ownerships, occupancies and committee memberships, de-duplicated by contact (first lot by lot number for the merge
 *   fields).
 * - Test send to self is mandatory before sending; any edit clears it. The test uses the first recipient's values.
 * - Sending delivers through the notifications service (contact channel preferences, retries, fallback, opt-outs) and
 *   logs one recipient row per contact (sent / failed / opted_out). Sending happens in the request (POC scale).
 * Walls (strata.wall.post):
 * - members of the scheme (current owners and occupiers; committee members) post as their contact and report posts;
 *   the committee wall is for committee members only. Strata managers (the grant noted "moderate") read every post,
 *   hide or pin, and post when their login is linked to a contact.
 * - A post reported by 3 different members is hidden pending review (U-29 PROPOSED); hidden posts are not shown to
 *   members.
 * Not built: suppliers as an audience, signatures, the arrears-level filter, delivery / open statistics.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { GRANTS } from '../../auth/rbac/catalog.generated';
import { scopeContains } from '../../auth/rbac/rbac';
import { scopeOf } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { type Channel, NotificationsService } from '../../platform/notifications/notifications.service';
import { type MergeValues, canSend, renderCampaign, shouldAutoHide, unknownMergeFields } from './comms.rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
/** A Kysely expression builder in the shared date-range helpers (the table varies, so it is loosely typed). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEb = any;

const isoTime = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));

export type AudienceRole = 'owner' | 'occupier' | 'committee';
export interface Audience {
  schemeIds: string[];
  buildingIds?: string[];
  roles: AudienceRole[];
  ownershipTypes?: Array<'owner_occupier' | 'investor' | 'company'>;
}
export interface CampaignInput {
  name: string;
  subject: string;
  body: string;
  category?: 'operational' | 'statutory';
  channels?: Channel[];
  audience: Audience;
}
interface Recipient {
  contactId: string;
  name: string;
  lotId: string | null;
  values: MergeValues;
}

@Injectable()
export class CommsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  private get principal() {
    return currentContext()?.principal;
  }

  private record(action: string, entityType: string, id: string, after: unknown, data: Record<string, unknown>, before?: unknown) {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  private async tenant() {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantId).executeTakeFirstOrThrow();
    return { timezone: (t.timezone as string) ?? 'Australia/Brisbane', currency: String(t.currency).trim() };
  }

  private async today() {
    return localDate(this.clock.now(), (await this.tenant()).timezone);
  }

  // ----------------------------------------------------------------------------------------------- campaigns

  /** All audience schemes must be in the caller's reach for strata.campaign.send; otherwise 404 (no enumeration). */
  private async assertSchemes(schemeIds: string[], notFound = 'Scheme not found') {
    const scope = scopeOf(this.principal, 'strata.campaign.send');
    const unique = [...new Set(schemeIds)];
    const rows = unique.length ? await this.tx.selectFrom('strata.schemes').select('id').where('id', 'in', unique).where('deleted_at', 'is', null).execute() : [];
    const found = new Set(rows.map((r) => r.id as string));
    if (unique.some((id) => !found.has(id) || (!scope.all && !scope.schemeIds.includes(id)))) throw Errors.notFound(notFound);
  }

  private validateText(input: { subject?: string; body?: string }) {
    const errors = (['subject', 'body'] as const).flatMap((k) =>
      input[k] === undefined ? [] : unknownMergeFields(input[k]!).map((f) => ({ path: `/${k}`, code: 'UNKNOWN_MERGE_FIELD', message: `{{${f}}} is not a merge field` })),
    );
    if (errors.length) throw Errors.validation(errors);
  }

  private campaignDto(c: Row) {
    return {
      id: c.id,
      name: c.name,
      subject: c.subject,
      body: c.body,
      category: c.category,
      channels: c.channels as string[],
      audience: c.audience as Audience,
      status: c.status,
      testedAt: isoTime(c.tested_at),
      sentAt: isoTime(c.sent_at),
      createdAt: isoTime(c.created_at),
      updatedAt: isoTime(c.updated_at),
    };
  }

  private async campaign(id: string) {
    const c = await this.tx.selectFrom('strata.campaigns').selectAll().where('id', '=', id).executeTakeFirst();
    if (!c) throw Errors.notFound('Campaign not found');
    await this.assertSchemes((c.audience as Audience).schemeIds, 'Campaign not found');
    return c as Row;
  }

  async create(input: CampaignInput) {
    await this.assertSchemes(input.audience.schemeIds);
    this.validateText(input);
    const id = randomUUID();
    const row = await this.tx
      .insertInto('strata.campaigns')
      .values({ id, tenant_id: this.tenantId, name: input.name, subject: input.subject, body: input.body, category: input.category ?? 'operational', channels: input.channels ?? ['email', 'in_app'], audience: JSON.stringify(input.audience), status: 'draft', created_by: this.principal?.actorId ?? null })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.record('strata.campaign.create', 'campaign', id, this.campaignDto(row as Row), { campaignId: id });
    return this.campaignDto(row as Row);
  }

  async list() {
    const rows = await this.tx.selectFrom('strata.campaigns').selectAll().orderBy('created_at', 'desc').limit(200).execute();
    const scope = scopeOf(this.principal, 'strata.campaign.send');
    const reachable = rows.filter((c) => scope.all || (c.audience as Audience).schemeIds.every((s) => scope.schemeIds.includes(s)));
    return { data: reachable.map((c) => this.campaignDto(c as Row)) };
  }

  async get(id: string) {
    const c = await this.campaign(id);
    const recipients = await this.tx
      .selectFrom('strata.campaign_recipients as r')
      .innerJoin('platform.contacts as k', 'k.id', 'r.contact_id')
      .select(['r.contact_id', 'r.status', 'r.channels', 'k.first_name', 'k.last_name', 'k.company_name'])
      .where('r.campaign_id', '=', id)
      .orderBy('k.last_name')
      .limit(500)
      .execute();
    const counts = { sent: 0, failed: 0, opted_out: 0 } as Record<string, number>;
    for (const r of recipients) counts[r.status as string] = (counts[r.status as string] ?? 0) + 1;
    return {
      ...this.campaignDto(c),
      delivery: {
        sent: counts.sent ?? 0,
        failed: counts.failed ?? 0,
        optedOut: counts.opted_out ?? 0,
        recipients: recipients.map((r) => ({ contactId: r.contact_id, name: (r.company_name as string | null) ?? ([r.first_name, r.last_name].filter(Boolean).join(' ') || 'Contact'), status: r.status, channels: r.channels as string[] })),
      },
    };
  }

  async update(id: string, patch: Partial<Omit<CampaignInput, 'audience'>> & { audience?: Audience }) {
    const c = await this.campaign(id);
    if (c.status !== 'draft') throw new AppError(409, 'INVALID_STATE', { detail: 'a sent campaign cannot be changed' });
    if (patch.audience) await this.assertSchemes(patch.audience.schemeIds);
    this.validateText(patch);
    const set: Row = { updated_at: this.clock.now(), tested_at: null }; // any edit needs a new test send (BR-ST-21)
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.subject !== undefined) set.subject = patch.subject;
    if (patch.body !== undefined) set.body = patch.body;
    if (patch.category !== undefined) set.category = patch.category;
    if (patch.channels !== undefined) set.channels = patch.channels;
    if (patch.audience !== undefined) set.audience = JSON.stringify(patch.audience);
    const row = await this.tx.updateTable('strata.campaigns').set(set).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    await this.record('strata.campaign.update', 'campaign', id, this.campaignDto(row as Row), { campaignId: id }, this.campaignDto(c));
    return this.campaignDto(row as Row);
  }

  /** The audience, resolved now from live register data, one entry per contact. */
  private async recipients(audience: Audience): Promise<Recipient[]> {
    const today = await this.today();
    const { currency } = await this.tenant();
    const current = (eb: AnyEb, from: string, to: string) => eb.and([eb(from, '<=', today), eb.or([eb(to, 'is', null), eb(to, '>=', today)])]);
    const lotFilter = (q: AnyEb) => {
      let x = q.where('l.scheme_id', 'in', audience.schemeIds).where('l.deleted_at', 'is', null);
      if (audience.buildingIds?.length) x = x.where('l.building_id', 'in', audience.buildingIds);
      return x;
    };
    const rows: Array<{ contact_id: string; lot_id: string | null; scheme_id: string; lot_number: string | null }> = [];
    if (audience.roles.includes('owner')) {
      let q = lotFilter(this.tx.selectFrom('strata.ownerships as o').innerJoin('strata.lots as l', 'l.id', 'o.lot_id').select(['o.contact_id', 'o.lot_id', 'l.scheme_id', 'l.lot_number']).where((eb: AnyEb) => current(eb, 'o.valid_from', 'o.valid_to')));
      if (audience.ownershipTypes?.length) q = q.where('o.ownership_type', 'in', audience.ownershipTypes);
      rows.push(...((await q.execute()) as typeof rows));
    }
    if (audience.roles.includes('occupier')) {
      const q = lotFilter(this.tx.selectFrom('strata.occupancies as o').innerJoin('strata.lots as l', 'l.id', 'o.lot_id').select(['o.contact_id', 'o.lot_id', 'l.scheme_id', 'l.lot_number']).where((eb: AnyEb) => current(eb, 'o.valid_from', 'o.valid_to')));
      rows.push(...((await q.execute()) as typeof rows));
    }
    if (audience.roles.includes('committee')) {
      const q = this.tx
        .selectFrom('strata.committee_memberships as m')
        .select(['m.contact_id', 'm.scheme_id'])
        .where('m.scheme_id', 'in', audience.schemeIds)
        .where((eb) => current(eb as AnyEb, 'm.valid_from', 'm.valid_to'));
      rows.push(...(await q.execute()).map((r) => ({ contact_id: r.contact_id as string, scheme_id: r.scheme_id as string, lot_id: null, lot_number: null })));
    }
    // De-duplicate by contact (WF-12); a contact's first lot by number gives the lot merge fields.
    rows.sort((a, b) => (a.lot_number ?? '~').localeCompare(b.lot_number ?? '~', 'en', { numeric: true }));
    const byContact = new Map<string, (typeof rows)[number]>();
    for (const r of rows) if (!byContact.has(r.contact_id)) byContact.set(r.contact_id, r);
    if (!byContact.size) return [];

    const contactIds = [...byContact.keys()];
    const contacts = new Map((await this.tx.selectFrom('platform.contacts').select(['id', 'first_name', 'last_name', 'company_name']).where('id', 'in', contactIds).where('deleted_at', 'is', null).execute()).map((c) => [c.id as string, c as Row]));
    const schemes = new Map((await this.tx.selectFrom('strata.schemes').select(['id', 'name']).where('id', 'in', audience.schemeIds).execute()).map((s) => [s.id as string, s.name as string]));
    const lotIds = [...new Set([...byContact.values()].map((r) => r.lot_id).filter((x): x is string => Boolean(x)))];
    const lots = new Map((lotIds.length ? await this.tx.selectFrom('strata.lots').select(['id', 'lot_number', 'unit_label']).where('id', 'in', lotIds).execute() : []).map((l) => [l.id as string, l as Row]));
    const balances = new Map(
      (lotIds.length
        ? await this.tx.selectFrom('strata.charges').select(['lot_id', (eb) => eb.fn.sum<number>('outstanding_cents').as('cents')]).where('lot_id', 'in', lotIds).where('status', 'not in', ['void', 'written_off', 'paid']).groupBy('lot_id').execute()
        : []
      ).map((b) => [b.lot_id as string, Number(b.cents ?? 0)]),
    );
    const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency, minimumFractionDigits: 2 });
    return contactIds.flatMap((id) => {
      const c = contacts.get(id);
      if (!c) return [];
      const r = byContact.get(id)!;
      const lot = r.lot_id ? lots.get(r.lot_id) : undefined;
      const name = (c.company_name as string | null) ?? ([c.first_name, c.last_name].filter(Boolean).join(' ') || 'Contact');
      return [
        {
          contactId: id,
          name,
          lotId: r.lot_id,
          values: {
            'owner.first_name': (c.first_name as string | null) ?? (c.company_name as string | null) ?? '',
            'lot.label': lot ? ((lot.unit_label as string | null) ?? `Lot ${lot.lot_number as string}`) : '',
            'scheme.name': schemes.get(r.scheme_id) ?? '',
            'balance.total': r.lot_id ? money.format((balances.get(r.lot_id) ?? 0) / 100) : '',
          },
        },
      ];
    });
  }

  async preview(id: string) {
    const c = await this.campaign(id);
    const all = await this.recipients(c.audience as Audience);
    const first = all[0];
    return {
      count: all.length,
      sample: all.slice(0, 5).map((r) => ({ contactId: r.contactId, name: r.name, lotLabel: r.values['lot.label'] || null, schemeName: r.values['scheme.name'] })),
      rendered: first ? { subject: renderCampaign(c.subject as string, first.values), body: renderCampaign(c.body as string, first.values) } : null,
    };
  }

  /** BR-ST-21: sends the campaign, rendered for its first recipient, to the caller only; then sending is allowed. */
  async testSend(id: string) {
    const c = await this.campaign(id);
    const me = this.principal?.actorId;
    if (!me) throw Errors.unauthenticated();
    const all = await this.recipients(c.audience as Audience);
    if (!all.length) throw Errors.validation([{ path: '/audience', code: 'EMPTY_AUDIENCE', message: 'the audience has no recipients today' }]);
    const v = all[0]!.values;
    const rendered = { subject: `[TEST] ${renderCampaign(c.subject as string, v)}`, body: renderCampaign(c.body as string, v) };
    const delivered = await this.notifications.notify({ templateKey: 'strata.campaign', userId: me, data: { campaignId: id, test: true }, category: 'statutory', channels: c.channels as Channel[], rendered });
    const now = this.clock.now();
    await this.tx.updateTable('strata.campaigns').set({ tested_at: now }).where('id', '=', id).execute();
    await this.record('strata.campaign.tested', 'campaign', id, { testedAt: now.toISOString(), to: me }, { campaignId: id });
    return { testedAt: now.toISOString(), deliveries: delivered.map((d) => ({ channel: d.channel, status: d.status })) };
  }

  async send(id: string) {
    const c = await this.campaign(id);
    const gate = canSend(c.status as 'draft' | 'sent', (c.tested_at as Date | null) ?? null);
    if (!gate.ok) throw new AppError(409, gate.code, { detail: gate.code === 'ALREADY_SENT' ? 'the campaign was already sent' : 'send a test to yourself first (BR-ST-21); any edit needs a new test' });
    const all = await this.recipients(c.audience as Audience);
    if (!all.length) throw Errors.validation([{ path: '/audience', code: 'EMPTY_AUDIENCE', message: 'the audience has no recipients today' }]);
    const counts = { sent: 0, failed: 0, opted_out: 0 };
    for (const r of all) {
      const rendered = { subject: renderCampaign(c.subject as string, r.values), body: renderCampaign(c.body as string, r.values) };
      const out = await this.notifications.notify({ templateKey: 'strata.campaign', contactId: r.contactId, data: { campaignId: id }, category: c.category as 'operational' | 'statutory', channels: c.channels as Channel[], rendered });
      const ok = out.filter((d) => d.status === 'sent' || d.status === 'delivered');
      const status = ok.length ? 'sent' : out.length ? 'failed' : 'opted_out';
      counts[status]++;
      await this.tx
        .insertInto('strata.campaign_recipients')
        .values({ campaign_id: id, contact_id: r.contactId, tenant_id: this.tenantId, notification_id: (ok[0] ?? out[0])?.id ?? null, lot_id: r.lotId, status, channels: ok.map((d) => d.channel) })
        .execute();
    }
    const now = this.clock.now();
    await this.tx.updateTable('strata.campaigns').set({ status: 'sent', sent_at: now, sent_by: this.principal?.actorId ?? null }).where('id', '=', id).execute();
    await this.record('strata.campaign.sent', 'campaign', id, { status: 'sent', recipients: all.length, ...counts }, { campaignId: id, recipients: all.length });
    return this.get(id);
  }

  // ---------------------------------------------------------------------------------------------------- walls

  /** Does the caller moderate walls in this scheme (a strata.wall.post grant noted "moderate", covering it)? */
  private moderates(schemeId: string): boolean {
    const grants = GRANTS as Record<string, Partial<Record<string, { access: string; note: string | null }>>>;
    return (this.principal?.roles ?? []).some((a) => grants[a.role]?.['strata.wall.post']?.note === 'moderate' && scopeContains(a, { schemeId }));
  }

  private async myContactIds(): Promise<string[]> {
    const me = this.principal?.actorId;
    if (!me) return [];
    return (await this.tx.selectFrom('platform.contacts').select('id').where('user_id', '=', me).where('deleted_at', 'is', null).execute()).map((c) => c.id as string);
  }

  /** The caller's membership of the scheme today: an owner/occupier contact, and whether they sit on the committee. */
  private async membership(schemeId: string) {
    const mine = await this.myContactIds();
    if (!mine.length) return { contactId: null as string | null, resident: false, committee: false };
    const today = await this.today();
    const live = (eb: AnyEb, from: string, to: string) => eb.and([eb(from, '<=', today), eb.or([eb(to, 'is', null), eb(to, '>=', today)])]);
    const owner = await this.tx.selectFrom('strata.ownerships as o').innerJoin('strata.lots as l', 'l.id', 'o.lot_id').select('o.contact_id').where('l.scheme_id', '=', schemeId).where('o.contact_id', 'in', mine).where((eb) => live(eb as AnyEb, 'o.valid_from', 'o.valid_to')).executeTakeFirst();
    const occupier = owner ? undefined : await this.tx.selectFrom('strata.occupancies as o').innerJoin('strata.lots as l', 'l.id', 'o.lot_id').select('o.contact_id').where('l.scheme_id', '=', schemeId).where('o.contact_id', 'in', mine).where((eb) => live(eb as AnyEb, 'o.valid_from', 'o.valid_to')).executeTakeFirst();
    const committee = await this.tx.selectFrom('strata.committee_memberships').select('contact_id').where('scheme_id', '=', schemeId).where('contact_id', 'in', mine).where((eb) => live(eb as AnyEb, 'valid_from', 'valid_to')).executeTakeFirst();
    const contactId = (owner?.contact_id ?? occupier?.contact_id ?? committee?.contact_id ?? null) as string | null;
    return { contactId, resident: Boolean(owner || occupier), committee: Boolean(committee) };
  }

  /** Who may read / post on a wall of a scheme; 404 when the caller is neither a member nor a moderator. */
  private async wallAccess(schemeId: string, wall: 'community' | 'committee') {
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
    const moderator = this.moderates(schemeId);
    const m = await this.membership(schemeId);
    const member = wall === 'committee' ? m.committee : m.resident || m.committee;
    if (!moderator && !member) throw Errors.notFound('Wall not found');
    return { moderator, member, contactId: m.contactId ?? (moderator ? ((await this.myContactIds())[0] ?? null) : null) };
  }

  private postDto(p: Row, moderator: boolean) {
    return {
      id: p.id,
      schemeId: p.scheme_id,
      wall: p.wall,
      authorContactId: p.author_contact_id,
      authorName: (p.company_name as string | null) ?? ([p.first_name, p.last_name].filter(Boolean).join(' ') || 'Member'),
      body: p.body,
      pinned: Boolean(p.pinned),
      createdAt: isoTime(p.created_at),
      // moderation detail is the moderator's only
      ...(moderator ? { hidden: Boolean(p.hidden), reportCount: Number(p.report_count) } : {}),
    };
  }

  async listWall(schemeId: string, wall: 'community' | 'committee') {
    const access = await this.wallAccess(schemeId, wall);
    let q = this.tx
      .selectFrom('strata.wall_posts as p')
      .innerJoin('platform.contacts as c', 'c.id', 'p.author_contact_id')
      .select(['p.id', 'p.scheme_id', 'p.wall', 'p.author_contact_id', 'p.body', 'p.pinned', 'p.hidden', 'p.report_count', 'p.created_at', 'c.first_name', 'c.last_name', 'c.company_name'])
      .where('p.scheme_id', '=', schemeId)
      .where('p.wall', '=', wall);
    if (!access.moderator) q = q.where('p.hidden', '=', false);
    const rows = await q.orderBy('p.pinned', 'desc').orderBy('p.created_at', 'desc').limit(200).execute();
    return { data: rows.map((p) => this.postDto(p as Row, access.moderator)), moderator: access.moderator };
  }

  async post(schemeId: string, wall: 'community' | 'committee', body: string) {
    const access = await this.wallAccess(schemeId, wall);
    if (!access.contactId) throw Errors.validation([{ path: '/author', code: 'NO_CONTACT', message: 'your login is not linked to a contact, so you cannot post' }]);
    const id = randomUUID();
    await this.tx.insertInto('strata.wall_posts').values({ id, tenant_id: this.tenantId, scheme_id: schemeId, wall, author_contact_id: access.contactId, body }).execute();
    await this.record('strata.wall.post', 'wall_post', id, { schemeId, wall, authorContactId: access.contactId }, { postId: id, schemeId, wall });
    return (await this.listWall(schemeId, wall)).data.find((p) => p.id === id)!;
  }

  private async postRow(id: string) {
    const p = await this.tx.selectFrom('strata.wall_posts').selectAll().where('id', '=', id).executeTakeFirst();
    if (!p) throw Errors.notFound('Post not found');
    return p as Row;
  }

  async report(postId: string, reason?: string) {
    const p = await this.postRow(postId);
    const access = await this.wallAccess(p.scheme_id as string, p.wall as 'community' | 'committee').catch(() => {
      throw Errors.notFound('Post not found');
    });
    if (!access.member || !access.contactId) throw Errors.forbidden('Only members of the scheme report posts');
    if (p.hidden && !access.moderator) throw Errors.notFound('Post not found');
    if (p.author_contact_id === access.contactId) throw Errors.validation([{ path: '/post', code: 'OWN_POST', message: 'you cannot report your own post' }]);
    const added = await this.tx
      .insertInto('strata.wall_post_reports')
      .values({ post_id: postId, contact_id: access.contactId, tenant_id: this.tenantId, reason: reason ?? null })
      .onConflict((oc) => oc.columns(['post_id', 'contact_id']).doNothing())
      .returning('post_id')
      .executeTakeFirst();
    const reports = Number((await this.tx.selectFrom('strata.wall_post_reports').select((eb) => eb.fn.countAll<number>().as('n')).where('post_id', '=', postId).executeTakeFirstOrThrow()).n);
    const hide = shouldAutoHide(reports) && !p.hidden;
    await this.tx.updateTable('strata.wall_posts').set({ report_count: reports, ...(hide ? { hidden: true } : {}) }).where('id', '=', postId).execute();
    if (added) await this.record('strata.wall.reported', 'wall_post', postId, { reports, autoHidden: hide }, { postId, reports });
    return { postId, reports, hidden: Boolean(p.hidden) || hide, alreadyReported: !added };
  }

  async moderate(postId: string, change: { hidden?: boolean; pinned?: boolean }) {
    const p = await this.postRow(postId);
    if (!this.moderates(p.scheme_id as string)) {
      // members learn nothing more than that they cannot moderate; others do not see the post at all
      const m = await this.membership(p.scheme_id as string);
      if (m.resident || m.committee) throw Errors.forbidden('Only the strata manager moderates walls');
      throw Errors.notFound('Post not found');
    }
    const set: Row = {};
    if (change.hidden !== undefined) set.hidden = change.hidden;
    if (change.pinned !== undefined) set.pinned = change.pinned;
    if (!Object.keys(set).length) throw Errors.validation([{ path: '/', code: 'NOTHING_TO_CHANGE', message: 'give hidden and/or pinned' }]);
    await this.tx.updateTable('strata.wall_posts').set(set).where('id', '=', postId).execute();
    await this.record('strata.wall.moderated', 'wall_post', postId, set, { postId, ...set }, { hidden: p.hidden, pinned: p.pinned });
    return (await this.listWall(p.scheme_id as string, p.wall as 'community' | 'committee')).data.find((x) => x.id === postId)!;
  }
}
