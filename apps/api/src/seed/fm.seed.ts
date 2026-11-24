/**
 * FM seed for T1 (VX-041; docs/15-build/SEED_DATA.md "FM"): regions Metro/Regional, client Acme Care Group with three
 * properties (2 aged_care, 1 child_safe) plus Harbour View common property, 60 locations, 30 asset types, 220 assets
 * (15 under warranty), the Mon–Fri 8–17 calendar, SLA policies "Standard" and "24×7 Critical", technicians Tara and
 * Tom. Synthetic data from seed/fm.json; register rows go through FmRegisterService. Maintenance plans, work orders
 * and service requests from the same SEED_DATA section belong to later items (VX-043+), not Day 2.
 * Idempotent: skipped when the tenant already has the seed's first property code.
 *
 * Run: pnpm --filter @vertex/api seed:fm (after migrate and seed:identity).
 */
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '../core/config.module';
import { CoreModule } from '../core/core.module';
import { TenantTransaction } from '../core/database';
import { EventsModule } from '../events/events.module';
import { FmModule } from '../fm/fm.module';
import { FmRegisterService } from '../fm/register/fm-register.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Seed = any;

@Module({ imports: [ConfigModule, CoreModule, EventsModule, FmModule] })
class SeedModule {}

export async function seedFm(file = resolve(__dirname, '../../../../seed/fm.json')) {
  const data: Seed = JSON.parse(readFileSync(file, 'utf8'));
  const app = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn'] });
  const tenantTx = app.get(TenantTransaction);
  const fm = app.get(FmRegisterService);
  try {
    return await tenantTx.run(
      async (tx) => {
        const existing = await tx.selectFrom('fm.properties').select('id').where('code', '=', data.properties[0].code).executeTakeFirst();
        if (existing) return ['= FM seed already loaded'];
        const tenantId = tenantTx.currentTenantId();

        const regions = new Map<string, string>();
        for (const r of data.regions) regions.set(r, (await fm.createRegion(r)).id);
        const clients = new Map<string, string>();
        for (const c of data.clients) clients.set(c, (await fm.createClient(c)).id);

        const calendars = new Map<string, string>();
        for (const c of data.calendars) {
          const id = randomUUID();
          await tx.insertInto('fm.business_calendars').values({ id, tenant_id: tenantId, name: c.name, timezone: c.timezone, weekly_hours: JSON.stringify(c.weekly_hours), holidays: c.holidays }).execute();
          calendars.set(c.name, id);
        }
        const policies = new Map<string, string>();
        for (const p of data.slaPolicies) {
          const id = randomUUID();
          await tx.insertInto('fm.sla_policies').values({ id, tenant_id: tenantId, name: p.name, calendar_id: p.calendar ? calendars.get(p.calendar)! : null, targets: JSON.stringify(p.targets) }).execute();
          policies.set(p.name, id);
        }

        const properties = new Map<string, string>();
        for (const p of data.properties) {
          const created = await fm.createProperty({ name: p.name, code: p.code, regionId: regions.get(p.region), clientId: p.client ? clients.get(p.client) : undefined, flags: p.flags, geo: p.geo, address: p.address });
          await tx.updateTable('fm.properties').set({ calendar_id: calendars.values().next().value!, sla_policy_id: policies.get('Standard')! }).where('id', '=', created.id).execute();
          properties.set(p.key, created.id);
        }
        const locations = new Map<string, string>();
        for (const l of data.locations) {
          locations.set(l.key, (await fm.createLocation(properties.get(l.property)!, { name: l.name, type: l.type, parentId: l.parent ? locations.get(l.parent) : undefined })).id);
        }
        const types = new Map<string, string>();
        for (const t of data.assetTypes) types.set(t.name, (await fm.createAssetType(t)).id);
        for (const a of data.assets) {
          await fm.createAsset({ code: a.code, name: a.name, propertyId: properties.get(a.property)!, locationId: locations.get(a.location), assetTypeId: types.get(a.type)!, installDate: a.installDate, warrantyExpiry: a.warrantyExpiry, condition: a.condition, criticality: a.criticality, make: a.make, serial: a.serial });
        }
        for (const t of data.technicians) {
          await tx.insertInto('fm.technicians').values({ id: randomUUID(), tenant_id: tenantId, user_id: t.userId, trades: t.trades, hourly_rate_cents: t.hourlyRateCents, region_id: regions.get(t.region) ?? null, calendar_id: calendars.values().next().value! }).execute();
        }
        return [
          `+ ${regions.size} regions, ${clients.size} client, ${properties.size} properties, ${locations.size} locations`,
          `+ ${types.size} asset types, ${data.assets.length} assets, ${calendars.size} calendar, ${policies.size} SLA policies, ${data.technicians.length} technicians`,
        ];
      },
      { tenantId: data.tenant },
    );
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  seedFm()
    .then((lines) => {
      for (const l of lines) process.stdout.write(`${l}\n`);
    })
    .catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
      process.exit(1);
    });
}
