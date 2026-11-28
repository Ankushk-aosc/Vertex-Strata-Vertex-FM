/**
 * FM register (VX-041; WF-15, FR-FM-01/02): regions, clients, properties (flags such as child_safe, aged_care),
 * the location tree (ltree), asset types and assets. Validation per docs/07-api/VALIDATION.md
 * (LOCATION_PROPERTY_MISMATCH). Warranty flag BR-FM-06 / EV-091: under warranty while warranty_expiry ≥ today
 * (today in the tenant's time zone). Remaining life per WF-15: install year + useful life − current year.
 */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { ChangeRecorder } from '../../events/outbox.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const PROPERTY_FLAGS = ['child_safe', 'aged_care', 'client_verification'] as const;

export interface PropertyInput {
  name: string;
  code?: string;
  regionId?: string;
  clientId?: string;
  address?: Record<string, string>;
  geo?: { lat: number; lng: number };
  flags?: Array<(typeof PROPERTY_FLAGS)[number]>;
}

export interface AssetInput {
  propertyId: string;
  locationId?: string;
  assetTypeId: string;
  code: string;
  name: string;
  make?: string;
  model?: string;
  serial?: string;
  installDate?: string;
  warrantyExpiry?: string;
  condition?: number;
  criticality?: number;
  replacementCostCents?: number;
  usefulLifeYears?: number;
  geo?: { lat: number; lng: number; accuracyM?: number };
  attributes?: Record<string, unknown>;
}

/** Postgres `point` arrives as "(x,y)" text: x = longitude, y = latitude. */
export function parsePoint(v: unknown): { lat: number; lng: number } | null {
  if (v == null) return null;
  if (typeof v === 'object' && 'x' in (v as Row)) return { lat: (v as Row).y, lng: (v as Row).x };
  const m = /^\(([-\d.e]+),([-\d.e]+)\)$/.exec(String(v));
  return m ? { lat: Number(m[2]), lng: Number(m[1]) } : null;
}

export const propertyDto = (r: Row) => ({
  id: r.id,
  name: r.name,
  code: r.code,
  regionId: r.region_id,
  clientId: r.client_id,
  address: r.address,
  geo: parsePoint(r.geo),
  flags: r.flags,
  calendarId: r.calendar_id,
  slaPolicyId: r.sla_policy_id,
});

export const locationDto = (r: Row) => ({ id: r.id, propertyId: r.property_id, parentId: r.parent_id, name: r.name, type: r.type, path: r.path, depth: String(r.path).split('.').length });

export function assetDto(r: Row, today: string, currency: string) {
  const warranty = r.warranty_expiry as string | null;
  const life = (r.useful_life_years ?? r.type_life) as number | null;
  const installYear = r.install_date ? Number(String(r.install_date).slice(0, 4)) : null;
  return {
    id: r.id,
    propertyId: r.property_id,
    locationId: r.location_id,
    assetTypeId: r.asset_type_id,
    assetTypeName: r.type_name,
    code: r.code,
    name: r.name,
    make: r.make,
    model: r.model,
    serial: r.serial,
    installDate: r.install_date,
    warrantyExpiry: warranty,
    condition: r.condition,
    criticality: r.criticality,
    replacementCost: r.replacement_cost_cents == null ? null : { amountCents: Number(r.replacement_cost_cents), currency },
    usefulLifeYears: life,
    geo: r.geo_lat == null ? null : { lat: r.geo_lat, lng: r.geo_lng, accuracyM: r.geo_accuracy_m },
    status: r.status,
    underWarranty: warranty != null && warranty >= today,
    remainingLifeYears: installYear != null && life != null ? Math.max(0, installYear + life - Number(today.slice(0, 4))) : null,
  };
}

const label = (id: string) => `l${id.replace(/-/g, '')}`;

@Injectable()
export class FmRegisterService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId() {
    return this.tenantTx.currentTenantId();
  }

  /** Today's date and currency for this tenant (warranty flag, money). */
  async tenantContext(now = new Date()): Promise<{ today: string; currency: string }> {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantId).executeTakeFirst();
    return { today: localDate(now, (t?.timezone as string) ?? 'Australia/Brisbane'), currency: ((t?.currency as string) ?? 'AUD').trim() };
  }

  private record(action: string, entityType: string, id: string, after: unknown, data: Record<string, unknown>, before?: unknown) {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  // ---------------------------------------------------------------- regions & clients

  async createRegion(name: string) {
    const row = await mapUnique(
      () => this.tx.insertInto('fm.regions').values({ id: randomUUID(), tenant_id: this.tenantId, name }).returning(['id', 'name']).executeTakeFirstOrThrow(),
      [{ match: 'name', code: 'DUPLICATE_REGION', detail: 'A region with this name already exists' }],
    );
    await this.record('fm.region.created', 'region', row.id, row, { regionId: row.id });
    return row;
  }

  regions() {
    return this.tx.selectFrom('fm.regions').select(['id', 'name']).orderBy('name').execute();
  }

  async createClient(name: string) {
    const row = await this.tx.insertInto('fm.clients').values({ id: randomUUID(), tenant_id: this.tenantId, name }).returning(['id', 'name']).executeTakeFirstOrThrow();
    await this.record('fm.client.created', 'client', row.id, row, { clientId: row.id });
    return row;
  }

  clients() {
    return this.tx.selectFrom('fm.clients').select(['id', 'name']).orderBy('name').execute();
  }

  // ---------------------------------------------------------------- properties

  private async assertRef(table: string, id: string | undefined, path: string) {
    if (!id) return;
    const row = await this.tx.selectFrom(table).select('id').where('id', '=', id).executeTakeFirst();
    if (!row) throw Errors.validation([{ path, code: 'NOT_FOUND', message: 'not found' }]);
  }

  async createProperty(input: PropertyInput) {
    await this.assertRef('fm.regions', input.regionId, '/regionId');
    await this.assertRef('fm.clients', input.clientId, '/clientId');
    const id = randomUUID();
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('fm.properties')
          .values({
            id,
            tenant_id: this.tenantId,
            name: input.name,
            code: input.code ?? null,
            region_id: input.regionId ?? null,
            client_id: input.clientId ?? null,
            address: input.address ? JSON.stringify(input.address) : null,
            geo: input.geo ? sql`point(${input.geo.lng}, ${input.geo.lat})` : null,
            flags: input.flags ?? [],
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [{ match: 'code', code: 'DUPLICATE_PROPERTY_CODE', detail: 'A property with this code already exists' }],
    );
    await this.record('fm.property.created', 'property', id, propertyDto(row), { propertyId: id, flags: row.flags });
    return propertyDto(row);
  }

  propertiesQuery() {
    const scope = scopeOf(currentContext()?.principal, 'fm.property.manage');
    return this.tx
      .selectFrom('fm.properties')
      .selectAll()
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'id', region: 'region_id', client: 'client_id' }));
  }

  async getProperty(id: string) {
    const row = await this.propertiesQuery().where('id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  async updateProperty(id: string, patch: Partial<PropertyInput>) {
    const before = await this.getProperty(id);
    await this.assertRef('fm.regions', patch.regionId, '/regionId');
    await this.assertRef('fm.clients', patch.clientId, '/clientId');
    const set: Row = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.code !== undefined) set.code = patch.code;
    if (patch.regionId !== undefined) set.region_id = patch.regionId;
    if (patch.clientId !== undefined) set.client_id = patch.clientId;
    if (patch.address !== undefined) set.address = JSON.stringify(patch.address);
    if (patch.geo !== undefined) set.geo = sql`point(${patch.geo.lng}, ${patch.geo.lat})`;
    if (patch.flags !== undefined) set.flags = patch.flags;
    if (Object.keys(set).length === 0) return propertyDto(before);
    const row = await this.tx.updateTable('fm.properties').set(set).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    await this.record('fm.property.updated', 'property', id, propertyDto(row), { propertyId: id, fields: Object.keys(patch) }, propertyDto(before));
    return propertyDto(row);
  }

  // ---------------------------------------------------------------- locations

  /** A location's parent must belong to the same property (VALIDATION.md: LOCATION_PROPERTY_MISMATCH). */
  async createLocation(propertyId: string, input: { name: string; type: string; parentId?: string }) {
    await this.getProperty(propertyId);
    let parentPath: string | null = null;
    if (input.parentId) {
      const parent = await this.tx.selectFrom('fm.locations').select(['id', 'property_id', 'path']).where('id', '=', input.parentId).executeTakeFirst();
      if (!parent) throw Errors.validation([{ path: '/parentId', code: 'NOT_FOUND', message: 'parent location not found' }]);
      if (parent.property_id !== propertyId) {
        throw new AppError(422, 'LOCATION_PROPERTY_MISMATCH', {
          detail: 'The parent location belongs to another property',
          errors: [{ path: '/parentId', code: 'LOCATION_PROPERTY_MISMATCH', message: 'must be a location of the same property' }],
        });
      }
      parentPath = parent.path as string;
    }
    const id = randomUUID();
    const path = parentPath ? `${parentPath}.${label(id)}` : label(id);
    const row = await this.tx
      .insertInto('fm.locations')
      .values({ id, tenant_id: this.tenantId, property_id: propertyId, parent_id: input.parentId ?? null, name: input.name, type: input.type, path: sql`${path}::ltree` })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.record('fm.location.created', 'location', id, locationDto(row), { propertyId, locationId: id });
    return locationDto(row);
  }

  async locations(propertyId: string) {
    await this.getProperty(propertyId);
    const rows = await this.tx.selectFrom('fm.locations').selectAll().where('property_id', '=', propertyId).orderBy('path').execute();
    return rows.map(locationDto);
  }

  /** A location whose property the caller reaches for fm.property.manage (BRD SF-07); 404 otherwise. */
  async getLocation(id: string) {
    const scope = scopeOf(currentContext()?.principal, 'fm.property.manage');
    const row = await this.tx
      .selectFrom('fm.locations as l')
      .innerJoin('fm.properties as p', 'p.id', 'l.property_id')
      .selectAll('l')
      .where('l.id', '=', id)
      .where('p.deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'p.id', region: 'p.region_id', client: 'p.client_id' }))
      .executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  async renameLocation(id: string, patch: { name?: string; type?: string }) {
    const before = await this.getLocation(id);
    const set: Row = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.type !== undefined) set.type = patch.type;
    if (Object.keys(set).length === 0) return locationDto(before);
    const row = await this.tx.updateTable('fm.locations').set(set).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    await this.record('fm.location.updated', 'location', id, locationDto(row), { locationId: id }, locationDto(before));
    return locationDto(row);
  }

  // ---------------------------------------------------------------- asset types

  async createAssetType(input: { name: string; category: string; defaultUsefulLifeYears: number; defaultReplacementCostCents?: number; attributeSchema?: Record<string, unknown> }) {
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('fm.asset_types')
          .values({ id: randomUUID(), tenant_id: this.tenantId, name: input.name, category: input.category, default_useful_life_years: input.defaultUsefulLifeYears, default_replacement_cost_cents: input.defaultReplacementCostCents ?? null, attribute_schema: JSON.stringify(input.attributeSchema ?? {}) })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [{ match: 'name', code: 'DUPLICATE_ASSET_TYPE', detail: 'An asset type with this name already exists' }],
    );
    await this.record('fm.asset_type.created', 'asset_type', row.id, row, { assetTypeId: row.id });
    return assetTypeDto(row);
  }

  async assetTypes() {
    const rows = await this.tx.selectFrom('fm.asset_types').selectAll().orderBy('category').orderBy('name').execute();
    return rows.map(assetTypeDto);
  }

  // ---------------------------------------------------------------- assets

  /** Assets the caller reaches for fm.asset.read: tenant, region, property or client scope (via the asset's property). */
  assetsQuery() {
    const scope = scopeOf(currentContext()?.principal, 'fm.asset.read');
    return this.tx
      .selectFrom('fm.assets as a')
      .innerJoin('fm.asset_types as t', 't.id', 'a.asset_type_id')
      .innerJoin('fm.properties as p', 'p.id', 'a.property_id')
      .selectAll('a')
      .select(['t.name as type_name', 't.default_useful_life_years as type_life'])
      .where('a.deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'a.property_id', region: 'p.region_id', client: 'p.client_id' }));
  }

  async getAsset(id: string) {
    const row = await this.assetsQuery().where('a.id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  private async checkPlacement(propertyId: string, locationId?: string) {
    // Placement is checked against the fm.asset.manage reach (technicians capture assets without fm.property.manage).
    const scope = scopeOf(currentContext()?.principal, 'fm.asset.manage');
    const property = await this.tx
      .selectFrom('fm.properties')
      .select('id')
      .where('id', '=', propertyId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, scope, { property: 'id', region: 'region_id', client: 'client_id' }))
      .executeTakeFirst();
    if (!property) throw Errors.validation([{ path: '/propertyId', code: 'NOT_FOUND', message: 'property not found' }]);
    if (locationId) {
      const loc = await this.tx.selectFrom('fm.locations').select(['property_id']).where('id', '=', locationId).executeTakeFirst();
      if (!loc) throw Errors.validation([{ path: '/locationId', code: 'NOT_FOUND', message: 'location not found' }]);
      if (loc.property_id !== propertyId) {
        throw new AppError(422, 'LOCATION_PROPERTY_MISMATCH', { detail: 'The location belongs to another property', errors: [{ path: '/locationId', code: 'LOCATION_PROPERTY_MISMATCH', message: 'must be a location of the asset’s property' }] });
      }
    }
  }

  async createAsset(input: AssetInput) {
    await this.checkPlacement(input.propertyId, input.locationId);
    const type = await this.tx.selectFrom('fm.asset_types').selectAll().where('id', '=', input.assetTypeId).executeTakeFirst();
    if (!type) throw Errors.validation([{ path: '/assetTypeId', code: 'NOT_FOUND', message: 'asset type not found' }]);
    if (input.installDate && input.warrantyExpiry && input.warrantyExpiry < input.installDate) {
      throw Errors.validation([{ path: '/warrantyExpiry', code: 'BEFORE_INSTALL', message: 'must not be before installDate' }]);
    }
    const id = randomUUID();
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('fm.assets')
          .values({
            id,
            tenant_id: this.tenantId,
            property_id: input.propertyId,
            location_id: input.locationId ?? null,
            asset_type_id: input.assetTypeId,
            code: input.code,
            name: input.name,
            make: input.make ?? null,
            model: input.model ?? null,
            serial: input.serial ?? null,
            install_date: input.installDate ?? null,
            warranty_expiry: input.warrantyExpiry ?? null,
            condition: input.condition ?? null,
            criticality: input.criticality ?? null,
            // WF-15: asset type defaults are applied when not given.
            replacement_cost_cents: input.replacementCostCents ?? type.default_replacement_cost_cents ?? null,
            useful_life_years: input.usefulLifeYears ?? null,
            geo_lat: input.geo?.lat ?? null,
            geo_lng: input.geo?.lng ?? null,
            geo_accuracy_m: input.geo?.accuracyM ?? null,
            attributes: JSON.stringify(input.attributes ?? {}),
          })
          .returning('id')
          .executeTakeFirstOrThrow(),
      [{ match: 'code', code: 'DUPLICATE_ASSET_CODE', detail: 'An asset with this code already exists' }],
    );
    const full = await this.getAsset(row.id);
    const ctx = await this.tenantContext();
    const dto = assetDto(full, ctx.today, ctx.currency);
    await this.record('fm.asset.created', 'asset', id, dto, { assetId: id, propertyId: input.propertyId, assetTypeId: input.assetTypeId });
    return dto;
  }

  async updateAsset(id: string, patch: Partial<Omit<AssetInput, 'assetTypeId' | 'code'>> & { status?: 'active' | 'inactive' | 'disposed' }) {
    const before = await this.getAsset(id);
    const propertyId = patch.propertyId ?? before.property_id;
    if (patch.propertyId !== undefined || patch.locationId !== undefined) await this.checkPlacement(propertyId, patch.locationId ?? (patch.propertyId ? undefined : before.location_id));
    const map: Record<string, string> = { propertyId: 'property_id', locationId: 'location_id', name: 'name', make: 'make', model: 'model', serial: 'serial', installDate: 'install_date', warrantyExpiry: 'warranty_expiry', condition: 'condition', criticality: 'criticality', replacementCostCents: 'replacement_cost_cents', usefulLifeYears: 'useful_life_years', status: 'status' };
    const set: Row = {};
    for (const [k, col] of Object.entries(map)) if ((patch as Row)[k] !== undefined) set[col] = (patch as Row)[k];
    if (patch.propertyId && patch.locationId === undefined) set.location_id = null;
    if (patch.geo !== undefined) Object.assign(set, { geo_lat: patch.geo.lat, geo_lng: patch.geo.lng, geo_accuracy_m: patch.geo.accuracyM ?? null });
    if (patch.attributes !== undefined) set.attributes = JSON.stringify(patch.attributes);
    const ctx = await this.tenantContext();
    if (Object.keys(set).length === 0) return assetDto(before, ctx.today, ctx.currency);
    await this.tx.updateTable('fm.assets').set(set).where('id', '=', id).execute();
    const after = await this.getAsset(id);
    const dto = assetDto(after, ctx.today, ctx.currency);
    await this.record('fm.asset.updated', 'asset', id, dto, { assetId: id, fields: Object.keys(patch) }, assetDto(before, ctx.today, ctx.currency));
    return dto;
  }

  /** Asset history (FR-FM-02): its audit timeline and the work orders raised against it (VX-043). */
  async history(id: string) {
    await this.getAsset(id);
    const events = await this.tx
      .selectFrom('platform.audit_events')
      .select(['id', 'occurred_at', 'actor_type', 'actor_id', 'action'])
      .where('entity_type', '=', 'asset')
      .where('entity_id', '=', id)
      .orderBy('occurred_at', 'desc')
      .limit(200)
      .execute();
    const workOrders = await this.tx
      .selectFrom('fm.work_orders')
      .select(['id', 'number', 'status', 'priority', 'category', 'cost_cents', 'created_at', 'completed_at'])
      .where('asset_id', '=', id)
      .orderBy('created_at', 'desc')
      .limit(200)
      .execute();
    return {
      assetId: id,
      events: events.map((e) => ({ id: e.id, occurredAt: e.occurred_at, actorType: e.actor_type, actorId: e.actor_id, action: e.action })),
      workOrders: workOrders.map((w) => ({ id: w.id, number: w.number, status: w.status, priority: w.priority, category: w.category, costCents: Number(w.cost_cents), createdAt: w.created_at, completedAt: w.completed_at })),
    };
  }
}

export const assetTypeDto = (r: Row) => ({
  id: r.id,
  name: r.name,
  category: r.category,
  defaultUsefulLifeYears: r.default_useful_life_years,
  defaultReplacementCostCents: r.default_replacement_cost_cents == null ? null : Number(r.default_replacement_cost_cents),
  attributeSchema: r.attribute_schema,
});
