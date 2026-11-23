import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { type ListSpec, parseListQuery } from '../core/list-query';
import { listPage } from '../core/pagination';
import type { Tx } from '../core/request-context';
import { ZodPipe } from '../core/validation';
import { STRATA_CHANGES, type StrataChanges } from './strata-changes';
import { RequireStrataPermission, strataIdSchema, StrataPermissionGuard } from './strata-route-permissions';

const ownershipCreate = z.object({
  contactId: strataIdSchema,
  validFrom: z.string().date(),
  sharePct: z.number().min(0.01).max(100).multipleOf(0.01).default(100),
  ownershipType: z.enum(['owner_occupier', 'investor', 'company']).default('owner_occupier'),
  endCurrentOwnership: z.boolean().default(true),
}).strict();
const ownershipEnd = z.object({ validTo: z.string().date() }).strict();
const ownershipList: ListSpec = {
  filters: { asAt: { column: 'valid_from', type: 'date', ops: ['eq'] } },
  sortable: { validFrom: { column: 'valid_from', type: 'date' } },
  defaultSort: '-validFrom',
};
const ownershipColumns = [
  'id', 'lot_id as lotId', 'contact_id as contactId', 'ownership_type as ownershipType', 'is_primary as isPrimary',
  sql<number>`share_pct::float8`.as('sharePct'),
  sql<string>`valid_from::text`.as('validFrom'),
  sql<string | null>`valid_to::text`.as('validTo'),
] as const;

async function findLot(tx: Tx, lotId: string, lock = false): Promise<void> {
  const query = tx.selectFrom('strata.lots as lot').innerJoin('strata.schemes as scheme', 'scheme.id', 'lot.scheme_id')
    .select('lot.id').where('lot.id', '=', lotId).where('lot.deleted_at', 'is', null).where('scheme.deleted_at', 'is', null);
  // Serialize changes for a lot so concurrent transfers cannot both update its ownership timeline.
  if (!(await (lock ? query.forUpdate('lot') : query).executeTakeFirst())) throw Errors.notFound('Lot was not found');
}

@Controller('strata')
@UseGuards(StrataPermissionGuard)
@RequireStrataPermission('strata.contact.manage')
export class OwnershipController {
  constructor(
    private readonly transactions: TenantTransaction,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges,
  ) {}

  @Get('lots/:lotId/ownerships')
  async list(@Param('lotId', new ZodPipe(strataIdSchema)) lotId: string, @Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, ownershipList);
    const asAt = new ZodPipe(z.string().date().optional()).transform(list.filters[0]?.value);
    return this.transactions.run(async (tx) => {
      await findLot(tx, lotId);
      let rows = tx.selectFrom('strata.ownerships').select(ownershipColumns).where('lot_id', '=', lotId);
      if (asAt) {
        rows = rows.where('valid_from', '<=', asAt)
          .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', asAt)]));
      }
      return listPage(rows, list, { secret: `${this.config.CURSOR_SECRET}:${this.transactions.currentTenantId()}:${lotId}:ownerships`, tx });
    });
  }

  @Post('lots/:lotId/ownerships')
  async create(
    @Param('lotId', new ZodPipe(strataIdSchema)) lotId: string,
    @Body(new ZodPipe(ownershipCreate)) body: z.infer<typeof ownershipCreate>,
  ) {
    return this.transactions.run(async (tx) => {
      await findLot(tx, lotId, true);
      const contact = await tx.selectFrom('platform.contacts').select('id').where('id', '=', body.contactId)
        .where('deleted_at', 'is', null).forShare().executeTakeFirst();
      if (!contact) throw Errors.notFound('Contact was not found');

      const relevant = await tx.selectFrom('strata.ownerships').select(ownershipColumns)
        .where('lot_id', '=', lotId)
        .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', body.validFrom)]))
        .orderBy('valid_from').execute();
      let validTo: ReturnType<typeof sql> | null = null;
      let isPrimary = true;
      if (body.endCurrentOwnership) {
        if (relevant.some((owner) => owner.validFrom === body.validFrom)) {
          throw new AppError(409, 'OWNERSHIP_ALREADY_STARTS_ON_DATE', {
            detail: 'An ownership record already starts on the transfer date',
          });
        }
        await tx.updateTable('strata.ownerships').set({ valid_to: sql`${body.validFrom}::date - 1` })
          .where('lot_id', '=', lotId).where('valid_from', '<', body.validFrom)
          .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', body.validFrom)]))
          .execute();
        // Preserve the next recorded transfer when adding a backdated transfer.
        const nextStart = relevant.find((owner) => owner.validFrom > body.validFrom)?.validFrom;
        if (nextStart) validTo = sql`${nextStart}::date - 1`;
      } else {
        if (relevant.some((owner) => owner.contactId === body.contactId)) {
          throw new AppError(409, 'OWNERSHIP_OVERLAP', { detail: 'This contact already has an overlapping ownership' });
        }
        await this.checkAvailableShare(tx, lotId, body.validFrom, body.sharePct);
        isPrimary = !relevant.some((owner) => owner.isPrimary);
      }

      const id = randomUUID();
      const ownership = await tx.insertInto('strata.ownerships').values({
        id, tenant_id: this.transactions.currentTenantId(), lot_id: lotId, contact_id: body.contactId,
        valid_from: body.validFrom, valid_to: validTo, share_pct: body.sharePct,
        ownership_type: body.ownershipType, is_primary: isPrimary,
      }).returning(ownershipColumns).executeTakeFirstOrThrow();
      await this.changes.record('strata.ownership.changed', 'ownership', id, { lotId });
      return ownership;
    });
  }

  @Post('ownerships/:ownershipId/end')
  @HttpCode(200)
  async end(
    @Param('ownershipId', new ZodPipe(strataIdSchema)) ownershipId: string,
    @Body(new ZodPipe(ownershipEnd)) body: z.infer<typeof ownershipEnd>,
  ) {
    return this.transactions.run(async (tx) => {
      const row = await tx.selectFrom('strata.ownerships').select('lot_id').where('id', '=', ownershipId).executeTakeFirst();
      if (!row) throw Errors.notFound('Ownership was not found');
      await findLot(tx, row.lot_id, true);
      const current = await tx.selectFrom('strata.ownerships').select(ownershipColumns)
        .where('id', '=', ownershipId).executeTakeFirst();
      if (!current) throw Errors.notFound('Ownership was not found');
      if (body.validTo < current.validFrom) {
        throw Errors.validation([{ path: '/validTo', code: 'INVALID_DATE', message: 'must be on or after validFrom' }]);
      }
      if (current.validTo && body.validTo > current.validTo) {
        throw new AppError(409, 'OWNERSHIP_ALREADY_ENDED', { detail: 'The new end date would extend an ended ownership' });
      }
      if (current.validTo === body.validTo) return current;
      const ended = await tx.updateTable('strata.ownerships').set({ valid_to: body.validTo })
        .where('id', '=', ownershipId).returning(ownershipColumns).executeTakeFirstOrThrow();
      await this.changes.record('strata.ownership.changed', 'ownership', ownershipId, { lotId: row.lot_id });
      return ended;
    });
  }

  private async checkAvailableShare(tx: Tx, lotId: string, validFrom: string, sharePct: number): Promise<void> {
    const { rows } = await sql<{ overflow: boolean }>`
      WITH effective_dates AS (
        SELECT ${validFrom}::date AS day
        UNION
        SELECT valid_from FROM strata.ownerships WHERE lot_id = ${lotId} AND valid_from > ${validFrom}::date
      )
      SELECT EXISTS (
        SELECT 1 FROM effective_dates d JOIN strata.ownerships o
          ON o.lot_id = ${lotId} AND o.valid_from <= d.day AND (o.valid_to IS NULL OR o.valid_to >= d.day)
        GROUP BY d.day HAVING sum(o.share_pct) + ${sharePct}::numeric > 100
      ) AS overflow
    `.execute(tx);
    if (rows[0]?.overflow) {
      throw new AppError(409, 'OWNERSHIP_SHARE_EXCEEDED', { detail: 'Ownership shares would exceed 100%' });
    }
  }
}

const strataRollQuery = z.object({
  schemeId: strataIdSchema,
  asAt: z.string().date().optional(),
  format: z.literal('json').default('json'),
}).strict();

@Controller('strata/reports/strata-roll')
@UseGuards(StrataPermissionGuard)
export class StrataRollController {
  constructor(private readonly transactions: TenantTransaction) {}

  @Get()
  @RequireStrataPermission('strata.report.run', { schemeInQuery: true })
  async get(@Query(new ZodPipe(strataRollQuery)) query: z.infer<typeof strataRollQuery>) {
    return this.transactions.run(async (tx) => {
      const scope = await tx.selectFrom('strata.schemes as scheme').innerJoin('platform.tenants as tenant', 'tenant.id', 'scheme.tenant_id')
        .select(sql<string>`timezone(tenant.timezone, now())::date::text`.as('today'))
        .where('scheme.id', '=', query.schemeId).where('scheme.deleted_at', 'is', null).executeTakeFirst();
      if (!scope) throw Errors.notFound('Scheme was not found');
      const asAt = query.asAt ?? scope.today;
      const { rows } = await sql`
        SELECT lot.id AS "lotId", lot.lot_number AS "lotNumber", lot.unit_label AS "unitLabel", lot.entitlement,
          coalesce(jsonb_agg(jsonb_build_object(
            'contactId', contact.id,
            'name', CASE WHEN contact.kind = 'company' THEN contact.company_name
              ELSE concat_ws(' ', contact.first_name, contact.last_name) END,
            'sharePct', owner.share_pct,
            'addressForService', contact.postal_address
          ) ORDER BY owner.is_primary DESC, contact.id) FILTER (WHERE contact.id IS NOT NULL), '[]'::jsonb) AS owners
        FROM strata.lots lot
        LEFT JOIN strata.ownerships owner ON owner.lot_id = lot.id AND owner.valid_from <= ${asAt}::date
          AND (owner.valid_to IS NULL OR owner.valid_to >= ${asAt}::date)
        LEFT JOIN platform.contacts contact ON contact.id = owner.contact_id
        WHERE lot.scheme_id = ${query.schemeId} AND lot.deleted_at IS NULL
        GROUP BY lot.id
        ORDER BY lot.lot_number, lot.id
      `.execute(tx);
      return { schemeId: query.schemeId, asAt, data: rows };
    });
  }
}
