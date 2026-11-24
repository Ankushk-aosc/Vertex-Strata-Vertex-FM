/**
 * Strata register seed (VX-021; docs/15-build/SEED_DATA.md "Strata"): Harbour View (12 lots, Blocks A/B) and Garden
 * Terrace (6 lots) for T1, and the look-alike "Harbour View" for T2 (isolation tests). Synthetic data from
 * seed/strata.json. Goes through RegisterService, so seeded schemes are provisioned exactly like API-created ones.
 * Idempotent: an existing scheme (same tenant, jurisdiction and registration number) is left untouched.
 *
 * Run: pnpm --filter @vertex/api seed:strata (after migrate and seed:identity).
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
import { RegisterService, type SchemeInput } from '../strata/register/register.service';
import { StrataModule } from '../strata/strata.module';

interface SeedLot {
  lotNumber: string;
  unitLabel: string;
  building?: string;
  entitlement: number;
  owner: string;
}
interface SeedScheme extends SchemeInput {
  tenant: string;
  buildings: string[];
  lots: SeedLot[];
  ownerEmailDomain: string;
}

@Module({ imports: [ConfigModule, CoreModule, EventsModule, StrataModule] })
class SeedModule {}

export async function seedStrata(file = resolve(__dirname, '../../../../seed/strata.json')) {
  const data = JSON.parse(readFileSync(file, 'utf8')) as { ownershipsFrom: string; schemes: SeedScheme[] };
  const app = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn'] });
  const tenantTx = app.get(TenantTransaction);
  const register = app.get(RegisterService);
  const summary: string[] = [];
  try {
    for (const s of data.schemes) {
      await tenantTx.run(
        async (tx) => {
          const existing = await tx
            .selectFrom('strata.schemes')
            .select('id')
            .where('jurisdiction', '=', s.jurisdiction)
            .where('registration_no', '=', s.registrationNo)
            .executeTakeFirst();
          if (existing) {
            summary.push(`= ${s.name} (${s.registrationNo}) already seeded`);
            return;
          }
          const { tenant, buildings, lots, ownerEmailDomain, ...input } = s;
          void tenant;
          const scheme = await register.createScheme(input);
          const buildingIds = new Map<string, string>();
          for (const name of buildings) buildingIds.set(name, (await register.createBuilding(scheme.id, { name })).id);
          for (const l of lots) {
            const lot = await register.createLot(scheme.id, { lotNumber: l.lotNumber, unitLabel: l.unitLabel, entitlement: l.entitlement, buildingId: l.building ? buildingIds.get(l.building) : undefined });
            const email = `${l.owner}@${ownerEmailDomain}`;
            let contact = await tx.selectFrom('platform.contacts').select('id').where('email', '=', email).executeTakeFirst();
            if (!contact) {
              contact = await tx
                .insertInto('platform.contacts')
                .values({ id: randomUUID(), tenant_id: tenantTx.currentTenantId(), kind: 'person', first_name: 'Owner', last_name: `${s.name} ${l.lotNumber}`, email, roles: ['owner'] })
                .returning('id')
                .executeTakeFirstOrThrow();
            }
            await register.addOwnership(lot.id, { contactId: contact.id, validFrom: data.ownershipsFrom });
          }
          summary.push(`+ ${s.name} (${s.registrationNo}): ${lots.length} lots, ${buildings.length} buildings`);
        },
        { tenantId: s.tenant },
      );
    }
  } finally {
    await app.close();
  }
  return summary;
}

if (require.main === module) {
  seedStrata()
    .then((lines) => {
      for (const l of lines) process.stdout.write(`${l}\n`);
    })
    .catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
      process.exit(1);
    });
}
