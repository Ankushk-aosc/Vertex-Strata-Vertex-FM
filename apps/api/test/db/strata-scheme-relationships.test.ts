import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { connectAsApp, errorOf, inRolledBackTx, seedScheme, setTenant } from './helpers';

it('keeps buildings and lots within their tenant and scheme', async () => {
  const client = await connectAsApp();
  try {
    await inRolledBackTx(client, async () => {
      const own = await seedScheme(client);
      const other = await seedScheme(client);
      await setTenant(client, own.tenantId);
      const secondScheme = randomUUID();
      await client.query(
        `INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address)
         VALUES ($1, $2, 'Second scheme', $1::uuid::text, 'AU-QLD', '{}')`,
        [secondScheme, own.tenantId],
      );
      const buildingId = randomUUID();
      const buildingSql = 'INSERT INTO strata.buildings (id, tenant_id, scheme_id, name) VALUES ($1, $2, $3, $4)';
      expect(await errorOf(client, buildingSql, [buildingId, own.tenantId, other.schemeId, 'Block A']))
        .toMatchObject({ code: '23503', constraint: 'buildings_tenant_scheme_fk' });
      await client.query(buildingSql, [buildingId, own.tenantId, own.schemeId, 'Block A']);

      const lotSql = `INSERT INTO strata.lots (id, tenant_id, scheme_id, building_id, lot_number, entitlement, crn)
                      VALUES ($1, $2, $3, $4, $5, 1, $1::uuid::text)`;
      expect(await errorOf(client, lotSql, [randomUUID(), own.tenantId, other.schemeId, null, '1']))
        .toMatchObject({ code: '23503', constraint: 'lots_tenant_scheme_fk' });
      expect(await errorOf(client, lotSql, [randomUUID(), own.tenantId, secondScheme, buildingId, '1']))
        .toMatchObject({ code: '23503', constraint: 'lots_tenant_scheme_building_fk' });
      await client.query(lotSql, [randomUUID(), own.tenantId, own.schemeId, buildingId, '1']);
      await client.query(lotSql, [randomUUID(), own.tenantId, secondScheme, null, '1']);
      expect(await errorOf(client, lotSql, [randomUUID(), own.tenantId, own.schemeId, null, '1']))
        .toMatchObject({ code: '23505', constraint: 'lots_scheme_id_lot_number_key' });
    });
  } finally {
    await client.end();
  }
});
