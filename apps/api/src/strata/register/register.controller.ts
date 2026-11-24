/**
 * Strata register HTTP API (docs/07-api/API_CATALOG.md "Strata register"; OPENAPI.yaml /strata/schemes, /lots,
 * /ownerships). Permissions per API_CATALOG; record-level scope predicates arrive with VX-007.
 */
import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { parseIfMatch, setEtag } from '../../core/locking';
import { listPage } from '../../core/pagination';
import { ZodPipe } from '../../core/validation';
import { RegisterService, lotDto, schemeDto } from './register.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)').refine((d) => !Number.isNaN(Date.parse(d)), 'must be a valid date');
const address = z.object({ line1: z.string().max(200).optional(), line2: z.string().max(200).optional(), suburb: z.string().max(100).optional(), state: z.string().max(50).optional(), postcode: z.string().max(10).optional(), country: z.string().max(2).optional() }).strict();
const frequency = z.enum(['monthly', 'quarterly', 'half_yearly', 'annual']);

export const schemeCreateSchema = z
  .object({
    name: z.string().min(1).max(200),
    registrationNo: z.string().min(1).max(50).regex(/\d/, 'must contain digits (used in the payment reference)'),
    jurisdiction: z.string().regex(/^[A-Z]{2}(-[A-Z0-9]{1,6})?$/, 'must look like AU-QLD'),
    address,
    fyStartMonth: z.number().int().min(1).max(12).optional(),
    levyFrequency: frequency,
    firstDueDate: date,
    gstRegistered: z.boolean().optional(),
    trustAccount: z.object({ bank: z.string().min(1).max(100), bsb: z.string().regex(/^\d{3}-?\d{3}$/), accountNo: z.string().regex(/^\d{4,12}$/) }).strict().optional(),
  })
  .strict();
const schemePatchSchema = z.object({ name: z.string().min(1).max(200).optional(), address: address.optional(), fyStartMonth: z.number().int().min(1).max(12).optional(), levyFrequency: frequency.optional(), firstDueDate: date.optional(), gstRegistered: z.boolean().optional() }).strict();
const buildingSchema = z.object({ name: z.string().min(1).max(100), address: address.optional() }).strict();
export const lotCreateSchema = z
  .object({
    lotNumber: z.string().min(1).max(4),
    unitLabel: z.string().max(50).optional(),
    floorLabel: z.string().max(50).optional(),
    buildingId: z.string().uuid().optional(),
    entitlement: z.number().int().min(1).max(1_000_000),
    lotType: z.enum(['residential', 'commercial', 'parking', 'storage']).optional(),
  })
  .strict();
const lotPatchSchema = z.object({ unitLabel: z.string().max(50).optional(), floorLabel: z.string().max(50).optional(), entitlement: z.number().int().min(1).max(1_000_000).optional(), lotType: z.enum(['residential', 'commercial', 'parking', 'storage']).optional() }).strict();
export const ownershipSchema = z
  .object({
    contactId: z.string().uuid(),
    validFrom: date,
    sharePct: z.number().min(0.01).max(100).optional(),
    ownershipType: z.enum(['owner_occupier', 'investor', 'company']).optional(),
    endCurrentOwnership: z.boolean().optional(),
  })
  .strict();
const endSchema = z.object({ validTo: date }).strict();
const occupancySchema = z.object({ contactId: z.string().uuid(), validFrom: date, validTo: date.optional() }).strict();
const rollQuery = z.object({ asAt: date.optional() }).strict();

const schemeSpec: ListSpec = {
  filters: { status: { column: 's.status', type: 'text' }, jurisdiction: { column: 's.jurisdiction', type: 'text' } },
  sortable: { createdAt: { column: 's.created_at', type: 'timestamptz' }, name: { column: 's.name', type: 'text' } },
  defaultSort: 'name',
  id: { column: 's.id', type: 'uuid' },
  search: true,
};
const lotSpec: ListSpec = {
  filters: { buildingId: { column: 'building_id', type: 'uuid' }, lotType: { column: 'lot_type', type: 'text' } },
  sortable: { createdAt: { column: 'created_at', type: 'timestamptz' } },
  defaultSort: 'createdAt',
};

@Controller('strata')
export class RegisterController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly register: RegisterService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ---- schemes
  @Post('schemes')
  @Permission('strata.scheme.manage')
  createScheme(@Body(new ZodPipe(schemeCreateSchema)) body: z.infer<typeof schemeCreateSchema>) {
    return this.tenantTx.run(() => this.register.createScheme(body));
  }

  @Get('schemes')
  @Permission('strata.scheme.read')
  listSchemes(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, schemeSpec);
    return this.tenantTx.run(async (tx) => {
      let qb = applyFilters(this.register.listSchemesQuery(), list, schemeSpec);
      if (list.q) qb = qb.where((eb) => eb.or([eb('s.name', 'ilike', `%${list.q!.replace(/[%_\\]/g, (m) => `\\${m}`)}%`), eb('s.registration_no', 'ilike', `%${list.q!.replace(/[%_\\]/g, (m) => `\\${m}`)}%`)]));
      const page = await listPage(qb, list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map((r) => schemeDto(r, this.register.portalBase)) };
    });
  }

  @Get('schemes/:id')
  @Permission('strata.scheme.read')
  async getScheme(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    const row = await this.tenantTx.run(() => this.register.getScheme(id));
    setEtag(reply, row.version);
    return schemeDto(row, this.register.portalBase);
  }

  @Patch('schemes/:id')
  @Permission('strata.scheme.manage')
  async patchScheme(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodPipe(schemePatchSchema)) body: z.infer<typeof schemePatchSchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const version = parseIfMatch(ifMatch);
    const row = await this.tenantTx.run(() => this.register.updateScheme(id, version, body));
    setEtag(reply, row.version);
    return schemeDto(row, this.register.portalBase);
  }

  @Get('schemes/:id/funds')
  @Permission('strata.ledger.read')
  funds(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.register.funds(id) }));
  }

  @Get('schemes/:id/roll')
  @Permission('strata.scheme.read')
  roll(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(rollQuery)) query: z.infer<typeof rollQuery>) {
    return this.tenantTx.run(() => this.register.roll(id, query.asAt));
  }

  // ---- buildings
  @Post('schemes/:id/buildings')
  @Permission('strata.scheme.manage')
  createBuilding(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(buildingSchema)) body: z.infer<typeof buildingSchema>) {
    return this.tenantTx.run(() => this.register.createBuilding(id, body));
  }

  @Get('schemes/:id/buildings')
  @Permission('strata.scheme.read')
  buildings(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.register.buildings(id) }));
  }

  // ---- lots
  @Post('schemes/:id/lots')
  @Permission('strata.scheme.manage')
  createLot(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(lotCreateSchema)) body: z.infer<typeof lotCreateSchema>) {
    return this.tenantTx.run(() => this.register.createLot(id, body));
  }

  @Get('schemes/:id/lots')
  @Permission('strata.lot.read')
  listLots(@Param('id', ParseUUIDPipe) id: string, @Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, lotSpec);
    return this.tenantTx.run(async (tx) => {
      await this.register.getScheme(id);
      const page = await listPage(applyFilters(this.register.lotsQuery(id), list, lotSpec), list, { secret: this.config.CURSOR_SECRET, tx });
      const owners = await this.register.currentOwners(page.data.map((l) => l.id as string));
      return { ...page, data: page.data.map((l) => lotDto(l, owners.get(l.id as string))) };
    });
  }

  @Get('lots/:id')
  @Permission('strata.lot.read')
  getLot(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => {
      const lot = await this.register.getLot(id);
      return lotDto(lot, (await this.register.currentOwners([id])).get(id));
    });
  }

  @Patch('lots/:id')
  @Permission('strata.scheme.manage')
  patchLot(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(lotPatchSchema)) body: z.infer<typeof lotPatchSchema>) {
    return this.tenantTx.run(() => this.register.updateLot(id, body));
  }

  // ---- ownerships & occupancies
  @Post('lots/:id/ownerships')
  @Permission('strata.contact.manage')
  addOwnership(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ownershipSchema)) body: z.infer<typeof ownershipSchema>) {
    return this.tenantTx.run(() => this.register.addOwnership(id, body));
  }

  @Get('lots/:id/ownerships')
  @Permission('strata.contact.manage')
  ownerships(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.register.ownerships(id) }));
  }

  @Post('ownerships/:id/end')
  @HttpCode(200)
  @Permission('strata.contact.manage')
  endOwnership(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(endSchema)) body: z.infer<typeof endSchema>) {
    return this.tenantTx.run(() => this.register.endOwnership(id, body.validTo));
  }

  @Post('lots/:id/occupancies')
  @Permission('strata.contact.manage')
  addOccupancy(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(occupancySchema)) body: z.infer<typeof occupancySchema>) {
    return this.tenantTx.run(() => this.register.addOccupancy(id, body));
  }

  @Get('lots/:id/occupancies')
  @Permission('strata.contact.manage')
  occupancies(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.register.occupancies(id) }));
  }
}
