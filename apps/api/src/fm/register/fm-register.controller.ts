/**
 * FM register HTTP API (docs/07-api/API_CATALOG.md FM rows 129–133; OPENAPI /fm/assets).
 * /fm/clients is not in the catalogue; it is added under fm.property.manage because properties reference clients
 * (flagged in Plane). Record-level scope (region/property/client) arrives with VX-007.
 */
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { AppError } from '../../core/errors';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { listPage } from '../../core/pagination';
import { ZodPipe } from '../../core/validation';
import { FmRegisterService, PROPERTY_FLAGS, assetDto, locationDto, propertyDto } from './fm-register.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)').refine((d) => !Number.isNaN(Date.parse(d)), 'must be a valid date');
const name = z.string().min(1).max(200);
const geo = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).strict();
const address = z.record(z.string().max(30), z.string().max(200));
const propertySchema = z.object({ name, code: z.string().max(30).optional(), regionId: z.string().uuid().optional(), clientId: z.string().uuid().optional(), address: address.optional(), geo: geo.optional(), flags: z.array(z.enum(PROPERTY_FLAGS)).max(10).optional() }).strict();
const locationSchema = z.object({ name: z.string().min(1).max(100), type: z.string().min(1).max(30), parentId: z.string().uuid().optional() }).strict();
const locationPatch = z.object({ name: z.string().min(1).max(100).optional(), type: z.string().min(1).max(30).optional() }).strict();
const assetTypeSchema = z.object({ name, category: z.string().min(1).max(50), defaultUsefulLifeYears: z.number().int().min(1).max(100), defaultReplacementCostCents: z.number().int().min(0).optional(), attributeSchema: z.record(z.unknown()).optional() }).strict();
const assetFields = {
  locationId: z.string().uuid().optional(),
  name,
  make: z.string().max(100).optional(),
  model: z.string().max(100).optional(),
  serial: z.string().max(100).optional(),
  installDate: date.optional(),
  warrantyExpiry: date.optional(),
  condition: z.number().int().min(1).max(5).optional(),
  criticality: z.number().int().min(1).max(5).optional(),
  replacementCost: z.object({ amountCents: z.number().int().min(0), currency: z.string().regex(/^[A-Z]{3}$/) }).strict().optional(),
  usefulLifeYears: z.number().int().min(1).max(100).optional(),
  geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyM: z.number().min(0).max(10_000).optional() }).strict().optional(),
  attributes: z.record(z.unknown()).optional(),
};
const assetSchema = z.object({ propertyId: z.string().uuid(), assetTypeId: z.string().uuid(), code: z.string().min(1).max(50), ...assetFields }).strict();
const assetPatch = z.object({ propertyId: z.string().uuid().optional(), ...assetFields, name: name.optional(), status: z.enum(['active', 'inactive', 'disposed']).optional() }).strict();

const propertySpec: ListSpec = {
  filters: { regionId: { column: 'region_id', type: 'uuid' }, clientId: { column: 'client_id', type: 'uuid' } },
  sortable: { name: { column: 'name', type: 'text' } },
  defaultSort: 'name',
};
/** OPENAPI /fm/assets: propertyId, assetTypeId, warranty (active|expired); VX-041 AC adds condition. */
const assetSpec: ListSpec = {
  filters: {
    propertyId: { column: 'a.property_id', type: 'uuid' },
    assetTypeId: { column: 'a.asset_type_id', type: 'uuid' },
    locationId: { column: 'a.location_id', type: 'uuid' },
    condition: { column: 'a.condition', type: 'int' },
    criticality: { column: 'a.criticality', type: 'int' },
    status: { column: 'a.status', type: 'text' },
    warranty: { column: 'a.warranty_expiry', type: 'text', ops: ['eq'] },
  },
  sortable: { code: { column: 'a.code', type: 'text' }, name: { column: 'a.name', type: 'text' } },
  defaultSort: 'code',
  id: { column: 'a.id', type: 'uuid' },
};

const toAssetInput = <T extends { replacementCost?: { amountCents: number } }>(b: T) => {
  const { replacementCost, ...rest } = b;
  return { ...rest, replacementCostCents: replacementCost?.amountCents };
};

@Controller('fm')
export class FmRegisterController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly fm: FmRegisterService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ---- regions & clients
  @Post('regions')
  @Permission('fm.property.manage')
  createRegion(@Body(new ZodPipe(z.object({ name }).strict())) body: { name: string }) {
    return this.tenantTx.run(() => this.fm.createRegion(body.name));
  }

  @Get('regions')
  @Permission('fm.property.manage')
  regions() {
    return this.tenantTx.run(async () => ({ data: await this.fm.regions() }));
  }

  @Post('clients')
  @Permission('fm.property.manage')
  createClient(@Body(new ZodPipe(z.object({ name }).strict())) body: { name: string }) {
    return this.tenantTx.run(() => this.fm.createClient(body.name));
  }

  @Get('clients')
  @Permission('fm.property.manage')
  clients() {
    return this.tenantTx.run(async () => ({ data: await this.fm.clients() }));
  }

  // ---- properties
  @Post('properties')
  @Permission('fm.property.manage')
  createProperty(@Body(new ZodPipe(propertySchema)) body: z.infer<typeof propertySchema>) {
    return this.tenantTx.run(() => this.fm.createProperty(body));
  }

  @Get('properties')
  @Permission('fm.property.manage')
  listProperties(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, propertySpec);
    return this.tenantTx.run(async (tx) => {
      const page = await listPage(applyFilters(this.fm.propertiesQuery(), list, propertySpec), list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map(propertyDto) };
    });
  }

  @Get('properties/:id')
  @Permission('fm.property.manage')
  getProperty(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => propertyDto(await this.fm.getProperty(id)));
  }

  @Patch('properties/:id')
  @Permission('fm.property.manage')
  patchProperty(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(propertySchema.partial())) body: Partial<z.infer<typeof propertySchema>>) {
    return this.tenantTx.run(() => this.fm.updateProperty(id, body));
  }

  // ---- locations
  @Post('properties/:id/locations')
  @Permission('fm.property.manage')
  createLocation(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(locationSchema)) body: z.infer<typeof locationSchema>) {
    return this.tenantTx.run(() => this.fm.createLocation(id, body));
  }

  @Get('properties/:id/locations')
  @Permission('fm.property.manage')
  locations(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.fm.locations(id) }));
  }

  @Patch('locations/:id')
  @Permission('fm.property.manage')
  patchLocation(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(locationPatch)) body: z.infer<typeof locationPatch>) {
    return this.tenantTx.run(() => this.fm.renameLocation(id, body));
  }

  @Get('locations/:id')
  @Permission('fm.property.manage')
  getLocation(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => locationDto(await this.fm.getLocation(id)));
  }

  // ---- asset types
  @Post('asset-types')
  @Permission('fm.asset.manage')
  createAssetType(@Body(new ZodPipe(assetTypeSchema)) body: z.infer<typeof assetTypeSchema>) {
    return this.tenantTx.run(() => this.fm.createAssetType(body));
  }

  @Get('asset-types')
  @Permission('fm.asset.read')
  assetTypes() {
    return this.tenantTx.run(async () => ({ data: await this.fm.assetTypes() }));
  }

  // ---- assets
  @Post('assets')
  @Permission('fm.asset.manage')
  createAsset(@Body(new ZodPipe(assetSchema)) body: z.infer<typeof assetSchema>) {
    return this.tenantTx.run(() => this.fm.createAsset(toAssetInput(body)));
  }

  @Get('assets')
  @Permission('fm.asset.read')
  listAssets(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, assetSpec);
    const warranty = list.filters.find((f) => f.field === 'warranty');
    if (warranty && warranty.value !== 'active' && warranty.value !== 'expired') {
      throw new AppError(400, 'UNKNOWN_FILTER', { detail: 'warranty must be active or expired', errors: [{ path: '/query/warranty', code: 'UNKNOWN_FILTER', message: 'must be active or expired' }] });
    }
    const filters = { ...list, filters: list.filters.filter((f) => f.field !== 'warranty') };
    return this.tenantTx.run(async (tx) => {
      const ctx = await this.fm.tenantContext();
      let qb = applyFilters(this.fm.assetsQuery(), filters, assetSpec);
      if (warranty?.value === 'active') qb = qb.where('a.warranty_expiry', '>=', ctx.today);
      if (warranty?.value === 'expired') qb = qb.where((eb) => eb.or([eb('a.warranty_expiry', '<', ctx.today), eb('a.warranty_expiry', 'is', null)]));
      const page = await listPage(qb, list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map((r) => assetDto(r, ctx.today, ctx.currency)) };
    });
  }

  @Get('assets/:id')
  @Permission('fm.asset.read')
  getAsset(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => {
      const ctx = await this.fm.tenantContext();
      return assetDto(await this.fm.getAsset(id), ctx.today, ctx.currency);
    });
  }

  @Patch('assets/:id')
  @Permission('fm.asset.manage')
  patchAsset(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(assetPatch)) body: z.infer<typeof assetPatch>) {
    return this.tenantTx.run(() => this.fm.updateAsset(id, toAssetInput(body)));
  }

  @Get('assets/:id/history')
  @Permission('fm.asset.read')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.fm.history(id));
  }
}

