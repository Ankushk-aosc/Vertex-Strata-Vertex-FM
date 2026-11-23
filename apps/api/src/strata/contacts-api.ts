import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, Headers, Inject, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { Errors } from '../core/errors';
import { type ListSpec, parseListQuery } from '../core/list-query';
import { parseIfMatch, setEtag } from '../core/locking';
import { listPage } from '../core/pagination';
import type { Tx } from '../core/request-context';
import { ZodPipe } from '../core/validation';
import { STRATA_CHANGES, type StrataChanges } from './strata-changes';
import { addressSchema, RequireStrataPermission, strataIdSchema, StrataPermissionGuard } from './strata-route-permissions';

const optionalText = z.string().trim().min(1).nullable().optional();
const contactFields = z.object({
  firstName: optionalText,
  lastName: optionalText,
  companyName: optionalText,
  email: z.string().trim().email().nullable().optional(),
  phone: optionalText,
  postalAddress: addressSchema.nullable().optional(),
}).strict();
const contactCreate = contactFields.extend({ kind: z.enum(['person', 'company']) });
const contactPatch = contactFields.refine((body) => Object.keys(body).length > 0, 'Supply at least one field');
const occupancyCreate = z.object({
  contactId: strataIdSchema,
  validFrom: z.string().date(),
  validTo: z.string().date().nullable().optional(),
}).strict().refine(
  ({ validFrom, validTo }) => validTo == null || validTo >= validFrom,
  { path: ['validTo'], message: 'must be on or after validFrom' },
);

const contactColumns = [
  'id', 'kind', 'first_name as firstName', 'last_name as lastName', 'company_name as companyName',
  'email', 'phone', 'postal_address as postalAddress', 'version',
] as const;
const contactList: ListSpec = { filters: {}, sortable: {}, defaultSort: 'id' };
const occupancyList: ListSpec = {
  filters: {}, sortable: { validFrom: { column: 'valid_from', type: 'date' } }, defaultSort: '-validFrom',
};

type ContactFields = z.infer<typeof contactFields>;
type OccupancyInput = z.infer<typeof occupancyCreate>;

function requireContactName(kind: string, fields: ContactFields): void {
  if (kind === 'company' && !fields.companyName) {
    throw Errors.validation([{ path: '/companyName', code: 'REQUIRED', message: 'is required for a company' }]);
  }
  if (kind === 'person' && !fields.firstName && !fields.lastName) {
    throw Errors.validation([{ path: '/firstName', code: 'REQUIRED', message: 'supply a first or last name' }]);
  }
}

function contactValues(fields: ContactFields) {
  return {
    first_name: fields.firstName, last_name: fields.lastName, company_name: fields.companyName,
    email: fields.email, phone: fields.phone, postal_address: fields.postalAddress,
  };
}

@Controller('contacts')
@UseGuards(StrataPermissionGuard)
@RequireStrataPermission('strata.contact.manage')
export class ContactsController {
  constructor(
    private readonly transactions: TenantTransaction,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges,
  ) {}

  @Get()
  async list(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, contactList);
    return this.transactions.run(async (tx) => listPage(
      tx.selectFrom('platform.contacts').select(contactColumns).where('deleted_at', 'is', null),
      list,
      { secret: `${this.config.CURSOR_SECRET}:${this.transactions.currentTenantId()}:contacts`, tx },
    ));
  }

  @Get(':contactId')
  async get(
    @Param('contactId', new ZodPipe(strataIdSchema)) contactId: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.transactions.run(async (tx) => {
      const contact = await this.findContact(tx, contactId);
      setEtag(reply, contact.version);
      return contact;
    });
  }

  @Post()
  async create(
    @Body(new ZodPipe(contactCreate)) body: z.infer<typeof contactCreate>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    requireContactName(body.kind, body);
    return this.transactions.run(async (tx) => {
      const contact = await tx.insertInto('platform.contacts').values({
        ...contactValues(body), id: randomUUID(), tenant_id: this.transactions.currentTenantId(), kind: body.kind,
      }).returning(contactColumns).executeTakeFirstOrThrow();
      await this.changes.record('strata.contact.created', 'contact', contact.id, { version: contact.version });
      setEtag(reply, contact.version);
      return contact;
    });
  }

  @Patch(':contactId')
  async update(
    @Param('contactId', new ZodPipe(strataIdSchema)) contactId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodPipe(contactPatch)) body: ContactFields,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const version = parseIfMatch(ifMatch);
    return this.transactions.run(async (tx) => {
      const current = await this.findContact(tx, contactId, true);
      if (current.version !== version) throw Errors.versionConflict();
      requireContactName(current.kind, { ...current, ...body });
      const contact = await tx.updateTable('platform.contacts')
        .set({ ...contactValues(body), version: sql`version + 1`, updated_at: sql`now()` })
        .where('id', '=', contactId).returning(contactColumns).executeTakeFirstOrThrow();
      await this.changes.record('strata.contact.updated', 'contact', contactId, { version: contact.version });
      setEtag(reply, contact.version);
      return contact;
    });
  }

  private async findContact(tx: Tx, contactId: string, lock = false) {
    const query = tx.selectFrom('platform.contacts').select(contactColumns)
      .where('id', '=', contactId).where('deleted_at', 'is', null);
    const contact = await (lock ? query.forUpdate() : query).executeTakeFirst();
    if (!contact) throw Errors.notFound('Contact was not found');
    return contact;
  }
}

@Controller('strata/lots/:lotId/occupancies')
@UseGuards(StrataPermissionGuard)
@RequireStrataPermission('strata.contact.manage')
export class OccupanciesController {
  constructor(
    private readonly transactions: TenantTransaction,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges,
  ) {}

  @Get()
  async list(@Param('lotId', new ZodPipe(strataIdSchema)) lotId: string, @Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, occupancyList);
    return this.transactions.run(async (tx) => {
      await this.findLot(tx, lotId);
      return listPage(
        tx.selectFrom('strata.occupancies').where('lot_id', '=', lotId)
          .select(['id', 'lot_id as lotId', 'contact_id as contactId',
            sql<string>`valid_from::text`.as('validFrom'), sql<string | null>`valid_to::text`.as('validTo')]),
        list,
        { secret: `${this.config.CURSOR_SECRET}:${this.transactions.currentTenantId()}:${lotId}:occupancies`, tx },
      );
    });
  }

  @Post()
  async create(
    @Param('lotId', new ZodPipe(strataIdSchema)) lotId: string,
    @Body(new ZodPipe(occupancyCreate)) body: OccupancyInput,
  ) {
    return this.transactions.run(async (tx) => {
      await this.findLot(tx, lotId, true);
      const contact = await tx.selectFrom('platform.contacts').select('id').where('id', '=', body.contactId)
        .where('deleted_at', 'is', null).forShare().executeTakeFirst();
      if (!contact) throw Errors.notFound('Contact was not found');
      const id = randomUUID();
      const validTo = body.validTo ?? null;
      await tx.insertInto('strata.occupancies').values({
        id, tenant_id: this.transactions.currentTenantId(), lot_id: lotId,
        contact_id: body.contactId, valid_from: body.validFrom, valid_to: validTo,
      }).execute();
      await this.changes.record('strata.occupancy.created', 'occupancy', id, { lotId });
      return { id, lotId, contactId: body.contactId, validFrom: body.validFrom, validTo };
    });
  }

  private async findLot(tx: Tx, lotId: string, lock = false): Promise<void> {
    const query = tx.selectFrom('strata.lots as lot').innerJoin('strata.schemes as scheme', 'scheme.id', 'lot.scheme_id')
      .select('lot.id').where('lot.id', '=', lotId).where('lot.deleted_at', 'is', null)
      .where('scheme.deleted_at', 'is', null);
    const lot = await (lock ? query.forShare() : query).executeTakeFirst();
    if (!lot) throw Errors.notFound('Lot was not found');
  }
}
