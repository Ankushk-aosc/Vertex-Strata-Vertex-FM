/**
 * Contacts (docs/07-api/API_CATALOG.md: GET/POST/PATCH /contacts, /contacts/{id}; strata.contact.manage).
 * Shared platform entity used by the Strata register (owners, occupiers) and later FM CRM (FR-FM-17).
 *
 * Reach (BRD SF-01; RBAC.md strata.contact.manage: tenant_admin / strata_manager / strata_accountant ✔, owner and
 * occupier O(profile)). The route check only says the caller holds the permission somewhere, so every route here
 * also filters rows by contactReach():
 *  - "own" (owner, occupier): the caller's own contact (platform.contacts.user_id), read and update only;
 *  - scheme- or lot-scoped staff: contacts linked to a lot or scheme they reach (ownership, occupancy or committee
 *    seat, current or past, so the roll's history stays visible), plus contacts not linked to any scheme yet, so a
 *    new owner can be created and then added to a lot (INFERRED: RBAC.md does not say; unlinked contacts carry no
 *    scheme data);
 *  - tenant-scoped staff: every contact of the tenant.
 * Out of reach ⇒ 404 (no enumeration); creating needs staff reach (403 for "own" only).
 */
import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, Headers, Inject, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { type Expression, type SqlBool, sql } from 'kysely';
import { z } from 'zod';
import { GRANTS } from '../../auth/rbac/catalog.generated';
import { Permission } from '../../auth/rbac/rbac';
import { Errors } from '../../core/errors';
import { type Principal, currentContext } from '../../core/request-context';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { parseIfMatch, setEtag } from '../../core/locking';
import { listPage } from '../../core/pagination';
import { ScopedRepository } from '../../core/scoped-repository';
import { ZodPipe } from '../../core/validation';
import { ChangeRecorder } from '../../events/outbox.service';

const addressSchema = z.object({ line1: z.string().max(200).optional(), line2: z.string().max(200).optional(), suburb: z.string().max(100).optional(), state: z.string().max(50).optional(), postcode: z.string().max(10).optional(), country: z.string().max(2).optional() }).strict();

export const contactCreateSchema = z
  .object({
    kind: z.enum(['person', 'company']),
    firstName: z.string().max(100).optional(),
    lastName: z.string().max(100).optional(),
    companyName: z.string().max(200).optional(),
    email: z.string().email().max(254).optional(),
    phone: z.string().max(30).optional(),
    postalAddress: addressSchema.optional(),
    roles: z.array(z.enum(['owner', 'occupier', 'committee', 'agent', 'tenant', 'other'])).max(10).optional(),
  })
  .strict()
  .refine((c) => (c.kind === 'company' ? !!c.companyName : !!(c.firstName || c.lastName)), { message: 'a person needs a name; a company needs companyName' });
const contactPatchSchema = z
  .object({
    firstName: z.string().max(100).optional(),
    lastName: z.string().max(100).optional(),
    companyName: z.string().max(200).optional(),
    email: z.string().email().max(254).nullable().optional(),
    phone: z.string().max(30).nullable().optional(),
    postalAddress: addressSchema.nullable().optional(),
  })
  .strict();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const contactDto = (r: Row) => ({
  id: r.id,
  kind: r.kind,
  firstName: r.first_name,
  lastName: r.last_name,
  companyName: r.company_name,
  email: r.email,
  phone: r.phone,
  postalAddress: r.postal_address,
  roles: r.roles,
  version: r.version,
});

const contactSpec: ListSpec = {
  filters: { email: { column: 'email', type: 'text' }, kind: { column: 'kind', type: 'text' } },
  sortable: { createdAt: { column: 'created_at', type: 'timestamptz' } },
  defaultSort: '-createdAt',
  search: true,
};

/** What the caller reaches through strata.contact.manage (see the file header). */
export interface ContactReach {
  all: boolean;
  /** "own" access: the contact linked to this user. */
  ownUserId?: string;
  schemeIds: string[];
  lotIds: string[];
}

export function contactReach(principal: Principal | undefined): ContactReach {
  const r: ContactReach = { all: false, schemeIds: [], lotIds: [] };
  if (!principal) return { ...r, all: true }; // worker / internal calls are not filtered
  if (principal.actorType !== 'user') return r; // no API client scope grants contacts
  for (const a of principal.roles ?? []) {
    const g = (GRANTS as Record<string, Partial<Record<string, { access: string }>>>)[a.role]?.['strata.contact.manage'];
    if (!g) continue;
    if (g.access === 'own') r.ownUserId = principal.actorId;
    else if (a.scopeType === 'tenant') r.all = true;
    else if (a.scopeType === 'scheme' && a.scopeId) r.schemeIds.push(a.scopeId);
    else if (a.scopeType === 'lot' && a.scopeId) r.lotIds.push(a.scopeId);
  }
  return r;
}

/** True when the caller reaches contacts beyond their own profile (may create contacts). */
const staffReach = (r: ContactReach) => r.all || r.schemeIds.length > 0 || r.lotIds.length > 0;

/** Predicate over platform.contacts for the caller's reach. */
export function contactReachWhere(r: ContactReach): Expression<SqlBool> {
  if (r.all) return sql<SqlBool>`true`;
  const id = sql.ref('platform.contacts.id');
  const ors: Expression<SqlBool>[] = [];
  if (r.ownUserId) ors.push(sql<SqlBool>`platform.contacts.user_id = ${r.ownUserId}`);
  if (staffReach(r)) {
    const lotIn = sql`(l.scheme_id = ANY(${r.schemeIds}::uuid[]) OR l.id = ANY(${r.lotIds}::uuid[]))`;
    ors.push(sql<SqlBool>`EXISTS (SELECT 1 FROM strata.ownerships o JOIN strata.lots l ON l.id = o.lot_id WHERE o.contact_id = ${id} AND ${lotIn})`);
    ors.push(sql<SqlBool>`EXISTS (SELECT 1 FROM strata.occupancies o JOIN strata.lots l ON l.id = o.lot_id WHERE o.contact_id = ${id} AND ${lotIn})`);
    if (r.schemeIds.length) ors.push(sql<SqlBool>`EXISTS (SELECT 1 FROM strata.committee_memberships m WHERE m.contact_id = ${id} AND m.scheme_id = ANY(${r.schemeIds}::uuid[]))`);
    ors.push(sql<SqlBool>`(NOT EXISTS (SELECT 1 FROM strata.ownerships o WHERE o.contact_id = ${id})
      AND NOT EXISTS (SELECT 1 FROM strata.occupancies o WHERE o.contact_id = ${id})
      AND NOT EXISTS (SELECT 1 FROM strata.committee_memberships m WHERE m.contact_id = ${id}))`);
  }
  if (!ors.length) return sql<SqlBool>`false`;
  return sql<SqlBool>`(${sql.join(ors, sql` OR `)})`;
}

@Injectable()
export class ContactRepository extends ScopedRepository<Row & { id: string }> {
  constructor(tenantTx: TenantTransaction) {
    super(tenantTx, 'platform.contacts');
  }

  protected override scoped() {
    return super.scoped().where('deleted_at', 'is', null);
  }
}

@Permission('strata.contact.manage')
@Controller('contacts')
export class ContactsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly contacts: ContactRepository,
    private readonly changes: ChangeRecorder,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Loads one live contact the caller reaches, else 404. */
  private async reachable(id: string): Promise<Row> {
    const row = await this.tenantTx.run((tx) =>
      tx.selectFrom('platform.contacts').selectAll().where('id', '=', id).where('deleted_at', 'is', null).where(contactReachWhere(contactReach(currentContext()?.principal))).executeTakeFirst(),
    );
    if (!row) throw Errors.notFound();
    return row;
  }

  @Post()
  create(@Body(new ZodPipe(contactCreateSchema)) body: z.infer<typeof contactCreateSchema>) {
    if (!staffReach(contactReach(currentContext()?.principal))) throw Errors.forbidden('Only staff can create contacts');
    return this.tenantTx.run(async (tx) => {
      const row = await tx
        .insertInto('platform.contacts')
        .values({
          id: randomUUID(),
          tenant_id: this.tenantTx.currentTenantId(),
          kind: body.kind,
          first_name: body.firstName ?? null,
          last_name: body.lastName ?? null,
          company_name: body.companyName ?? null,
          email: body.email ?? null,
          phone: body.phone ?? null,
          postal_address: body.postalAddress ? JSON.stringify(body.postalAddress) : null,
          roles: body.roles ?? [],
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      // PII stays out of the outbox payload; the audit writer scrubs before/after.
      await this.changes.record(tx, { action: 'platform.contact.created', entityType: 'contact', entityId: row.id, after: contactDto(row) }, { type: 'platform.contact.created', subject: { type: 'contact', id: row.id }, data: { contactId: row.id } });
      return contactDto(row);
    });
  }

  @Get()
  list(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, contactSpec);
    return this.tenantTx.run(async (tx) => {
      const reach = contactReachWhere(contactReach(currentContext()?.principal));
      let qb = applyFilters(tx.selectFrom('platform.contacts').selectAll().where('deleted_at', 'is', null).where(reach), list, contactSpec);
      if (list.q) {
        const like = `%${list.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
        qb = qb.where(sql`(coalesce(first_name,'')||' '||coalesce(last_name,'')||' '||coalesce(company_name,'')||' '||coalesce(email::text,''))`, 'ilike', like);
      }
      const page = await listPage<Row>(qb, list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map(contactDto) };
    });
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    const row = await this.reachable(id);
    setEtag(reply, row.version);
    return contactDto(row);
  }

  @Patch(':id')
  async patch(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodPipe(contactPatchSchema)) body: z.infer<typeof contactPatchSchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const version = parseIfMatch(ifMatch);
    const row = await this.tenantTx.run(async (tx) => {
      const before = await this.reachable(id);
      const set: Row = { updated_at: new Date() };
      if (body.firstName !== undefined) set.first_name = body.firstName;
      if (body.lastName !== undefined) set.last_name = body.lastName;
      if (body.companyName !== undefined) set.company_name = body.companyName;
      if (body.email !== undefined) set.email = body.email;
      if (body.phone !== undefined) set.phone = body.phone;
      if (body.postalAddress !== undefined) set.postal_address = body.postalAddress ? JSON.stringify(body.postalAddress) : null;
      const after = await this.contacts.updateVersioned(id, version, set);
      await this.changes.record(tx, { action: 'platform.contact.updated', entityType: 'contact', entityId: id, before: contactDto(before), after: contactDto(after) }, { type: 'platform.contact.updated', subject: { type: 'contact', id }, data: { contactId: id, fields: Object.keys(body) } });
      return after;
    });
    setEtag(reply, row.version);
    return contactDto(row);
  }
}

@Module({ controllers: [ContactsController], providers: [ContactRepository] })
export class ContactsModule {}
