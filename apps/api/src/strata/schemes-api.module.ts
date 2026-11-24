import { randomUUID } from 'node:crypto';
import {
  Body, Controller, Get, Inject, Module, Param, Post, Query, Req, UseGuards,
  type DynamicModule, type ModuleMetadata,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { KeycloakAuthGuard } from '../core/keycloak-auth';
import { type ListSpec, applyFilters, parseListQuery } from '../core/list-query';
import { listPage } from '../core/pagination';
import { type Principal, type Tx, currentContext } from '../core/request-context';
import { ZodPipe } from '../core/validation';
import { ContactsController, OccupanciesController } from './contacts-api';
import type { LotCrn } from './lot-crn';
import { LotLedgerController } from './ledger-api';
import { LedgerQueries } from './ledger-queries';
import { OwnershipController, StrataRollController } from './ownership-api';
import { SchemeProvisioning, type SchemeProvisioningInput } from './scheme-provisioning';
import { STRATA_CHANGES, type StrataChanges } from './strata-changes';
import {
  addressSchema, RequireStrataPermission, strataIdSchema as schemeIdSchema, StrataPermissionGuard,
} from './strata-route-permissions';

export { SCHEME_PERMISSIONS, type SchemePermissions } from './strata-route-permissions';
export const SCHEME_TRUST_ACCOUNTS = Symbol('SCHEME_TRUST_ACCOUNTS');
export const STRATA_LOT_CRN = Symbol('STRATA_LOT_CRN');
export type { LotCrn } from './lot-crn';

const schemeCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  registrationNo: z.string().trim().min(1).max(50),
  jurisdiction: z.string().trim().min(1),
  address: addressSchema,
  levyFrequency: z.enum(['monthly', 'quarterly', 'half_yearly', 'annual']),
  firstDueDate: z.string().date(),
  fyStartMonth: z.number().int().min(1).max(12).optional(),
  gstRegistered: z.boolean().optional(),
}).strict();

const buildingSchema = z.object({
  name: z.string().trim().min(1),
  address: addressSchema.optional(),
}).strict();
const lotSchema = z.object({
  lotNumber: z.string().trim().min(1),
  buildingId: z.string().uuid().optional(),
  unitLabel: z.string().optional(),
  floorLabel: z.string().optional(),
  entitlement: z.number().int().positive().max(2_147_483_647),
  lotType: z.enum(['residential', 'commercial', 'parking', 'storage']).default('residential'),
}).strict();

type LotListRow = {
  id: string;
  lotNumber: string;
  buildingId: string | null;
  unitLabel: string | null;
  floorLabel: string | null;
  entitlement: number;
  lotType: string;
  crn: string;
};
const buildingList: ListSpec = { filters: {}, sortable: { name: { column: 'name', type: 'text' } }, defaultSort: 'name' };
const schemeList: ListSpec = {
  filters: { status: { column: 'scheme.status', type: 'text', ops: ['eq'] } },
  sortable: { name: { column: 'scheme.name', type: 'text' } },
  defaultSort: 'name',
  id: { column: 'scheme.id', type: 'uuid' },
  search: true,
};
const lotList: ListSpec = {
  filters: {}, sortable: { lotNumber: { column: 'lot_number', type: 'text' } }, defaultSort: 'lotNumber',
};

export type SchemeCreateRequest = z.infer<typeof schemeCreateSchema>;

export interface SchemeTrustAccounts {
  /** Resolve encrypted details for this scheme and tenant from a trusted application source. */
  resolve(principal: Principal, scheme: SchemeCreateRequest): Promise<SchemeProvisioningInput['trustAccount']>;
}

@Controller('strata/schemes')
@UseGuards(StrataPermissionGuard)
class SchemesController {
  constructor(
    private readonly provisioning: SchemeProvisioning,
    private readonly transactions: TenantTransaction,
    @Inject(SCHEME_TRUST_ACCOUNTS) private readonly trustAccounts: SchemeTrustAccounts,
    @Inject(STRATA_LOT_CRN) private readonly crn: LotCrn,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges,
  ) {}

  @Get()
  @RequireStrataPermission('strata.scheme.read', { schemeCollection: true })
  async listSchemes(@Req() request: FastifyRequest, @Query() query: Record<string, unknown>) {
    const access = request.strataSchemeReadScope;
    if (!access) throw Errors.forbidden();
    const list = parseListQuery(query, schemeList);
    const status = list.filters.find((filter) => filter.field === 'status');
    if (status && status.value !== 'active' && status.value !== 'inactive') {
      throw Errors.validation([{ path: '/query/status', code: 'INVALID_VALUE', message: 'must be active or inactive' }]);
    }
    return this.transactions.run(async (tx) => {
      let rows = tx.selectFrom('strata.schemes as scheme').where('scheme.deleted_at', 'is', null)
        .select([
          'scheme.id', 'scheme.name', 'scheme.registration_no as registrationNo', 'scheme.jurisdiction', 'scheme.address',
          'scheme.fy_start_month as fyStartMonth', 'scheme.levy_frequency as levyFrequency',
          'scheme.gst_registered as gstRegistered', 'scheme.status',
          sql<string | null>`scheme.first_due_date::text`.as('firstDueDate'),
          sql<number>`(SELECT count(*)::float8 FROM strata.lots WHERE scheme_id = scheme.id AND deleted_at IS NULL)`.as('lotCount'),
          sql<number>`(SELECT coalesce(sum(entitlement), 0)::float8 FROM strata.lots
            WHERE scheme_id = scheme.id AND deleted_at IS NULL)`.as('totalEntitlement'),
        ]);
      if (access !== 'all') {
        rows = access.length > 0 ? rows.where('scheme.id', 'in', access) : rows.where(sql<boolean>`false`);
      }
      if (list.q) {
        rows = rows.where(sql<boolean>`(strpos(lower(scheme.name), lower(${list.q})) > 0
          OR strpos(lower(scheme.registration_no), lower(${list.q})) > 0)`);
      }
      const tenantId = this.transactions.currentTenantId();
      const accessKey = access === 'all' ? 'all' : [...access].sort().join(',');
      const page = await listPage(applyFilters(rows, list, schemeList), list, {
        secret: `${this.config.CURSOR_SECRET}:${tenantId}:schemes:${accessKey}`, tx,
      });
      return { ...page, data: page.data.map((scheme) => ({
        ...scheme, firstDueDate: scheme.firstDueDate ?? undefined,
      })) };
    });
  }

  @Post()
  @RequireStrataPermission('strata.scheme.manage')
  async create(@Body(new ZodPipe(schemeCreateSchema)) body: SchemeCreateRequest) {
    const principal = currentContext()?.principal;
    if (!principal) throw Errors.unauthenticated();
    const trustAccount = await this.trustAccounts.resolve(principal, body);
    const { id } = await this.transactions.run(async () => {
      const scheme = await this.provisioning.create({ ...body, trustAccount });
      await this.changes.record('strata.scheme.created', 'scheme', scheme.id);
      return scheme;
    });
    return {
      ...body,
      id,
      status: 'active',
      lotCount: 0,
      totalEntitlement: 0,
      fyStartMonth: body.fyStartMonth ?? 7,
      gstRegistered: body.gstRegistered ?? false,
    };
  }

  @Get(':schemeId/buildings')
  @RequireStrataPermission('strata.scheme.read')
  async listBuildings(@Param('schemeId', new ZodPipe(schemeIdSchema)) schemeId: string, @Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, buildingList);
    return this.transactions.run(async (tx) => {
      await this.findScheme(tx, schemeId);
      return listPage(
        tx.selectFrom('strata.buildings').select(['id', 'name', 'address']).where('scheme_id', '=', schemeId),
        list,
        { secret: this.cursorSecret(schemeId, 'buildings'), tx },
      );
    });
  }

  @Post(':schemeId/buildings')
  @RequireStrataPermission('strata.scheme.manage')
  async createBuilding(
    @Param('schemeId', new ZodPipe(schemeIdSchema)) schemeId: string,
    @Body(new ZodPipe(buildingSchema)) body: z.infer<typeof buildingSchema>,
  ) {
    return this.transactions.run(async (tx) => {
      await this.findScheme(tx, schemeId);
      const id = randomUUID();
      await tx.insertInto('strata.buildings').values({
        id, tenant_id: this.transactions.currentTenantId(), scheme_id: schemeId,
        name: body.name, address: body.address,
      }).execute();
      await this.changes.record('strata.building.created', 'building', id, { schemeId });
      return { id, name: body.name, address: body.address ?? null };
    });
  }

  @Get(':schemeId/lots')
  @RequireStrataPermission('strata.lot.read')
  async listLots(@Param('schemeId', new ZodPipe(schemeIdSchema)) schemeId: string, @Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, lotList);
    return this.transactions.run(async (tx) => {
      await this.findScheme(tx, schemeId);
      const page = await listPage<LotListRow>(
        tx.selectFrom('strata.lots')
          .select(['id', 'lot_number as lotNumber', 'building_id as buildingId', 'unit_label as unitLabel',
            'floor_label as floorLabel', 'entitlement', 'lot_type as lotType', 'crn'])
          .where('scheme_id', '=', schemeId).where('deleted_at', 'is', null),
        list,
        { secret: this.cursorSecret(schemeId, 'lots'), tx },
      );
      return {
        ...page,
        data: page.data.map(({ buildingId, unitLabel, floorLabel, ...lot }) => ({
          ...lot,
          buildingId: buildingId ?? undefined,
          unitLabel: unitLabel ?? undefined,
          floorLabel: floorLabel ?? undefined,
        })),
      };
    });
  }

  @Post(':schemeId/lots')
  @RequireStrataPermission('strata.scheme.manage')
  async createLot(
    @Param('schemeId', new ZodPipe(schemeIdSchema)) schemeId: string,
    @Body(new ZodPipe(lotSchema)) body: z.infer<typeof lotSchema>,
  ) {
    return this.transactions.run(async (tx) => {
      const scheme = await this.findScheme(tx, schemeId);
      if (body.buildingId) {
        const building = await tx.selectFrom('strata.buildings').select('id').where('id', '=', body.buildingId)
          .where('scheme_id', '=', schemeId).forKeyShare().executeTakeFirst();
        if (!building) throw Errors.validation([
          { path: '/buildingId', code: 'BUILDING_SCHEME_MISMATCH', message: 'must belong to this scheme' },
        ]);
      }
      const tenantId = this.transactions.currentTenantId();
      const id = randomUUID();
      const crn = this.crn.generate({ tenantId, schemeId, registrationNo: scheme.registrationNo, lotNumber: body.lotNumber });
      const lot = await tx.insertInto('strata.lots').values({
        id, tenant_id: tenantId, scheme_id: schemeId, building_id: body.buildingId,
        lot_number: body.lotNumber, unit_label: body.unitLabel, floor_label: body.floorLabel,
        entitlement: body.entitlement, lot_type: body.lotType, crn,
        crn_profile: this.crn.profileId ?? 'legacy-adapter',
        crn_uniqueness_scope: this.crn.uniquenessScope ?? 'tenant',
      }).onConflict((conflict) => conflict.columns(['scheme_id', 'lot_number']).doNothing())
        .returning('id').executeTakeFirst().catch((err: unknown) => {
          if (isCrnUniqueViolation(err)) {
            throw new AppError(409, 'DUPLICATE_CRN', { detail: 'This payment reference already exists in the tenant' });
          }
          throw err;
        });
      if (!lot) throw new AppError(409, 'DUPLICATE_LOT_NUMBER', { detail: 'This lot number already exists in the scheme' });
      await this.changes.record('strata.lot.created', 'lot', id, { schemeId });
      return { ...body, id, crn };
    });
  }

  private async findScheme(tx: Tx, schemeId: string): Promise<{ registrationNo: string }> {
    const scheme = await tx.selectFrom('strata.schemes').select('registration_no as registrationNo')
      .where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme was not found');
    return scheme;
  }

  private cursorSecret(schemeId: string, resource: 'buildings' | 'lots'): string {
    return `${this.config.CURSOR_SECRET}:${this.transactions.currentTenantId()}:${schemeId}:${resource}`;
  }
}

function isCrnUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; constraint?: unknown };
  return candidate.code === '23505' && typeof candidate.constraint === 'string' && candidate.constraint.includes('crn');
}

@Module({})
export class SchemesApiModule {
  /** Import modules exporting the provider tokens. Authentication must populate request.principal. */
  static register(imports: NonNullable<ModuleMetadata['imports']>): DynamicModule {
    return {
      module: SchemesApiModule,
      imports,
      controllers: [SchemesController, ContactsController, OccupanciesController, OwnershipController, StrataRollController, LotLedgerController],
      providers: [KeycloakAuthGuard, StrataPermissionGuard, SchemeProvisioning, LedgerQueries],
    };
  }
}
