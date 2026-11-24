import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { TenantTransaction } from '../core/database';
import { type Db, requestContext } from '../core/request-context';
import { numericPocCrn } from './lot-crn';
import { SchemeProvisioning } from './scheme-provisioning';

const tenants = [
  {
    slug: 'northshore-strata',
    name: 'Northshore Strata & Facilities',
    schemes: [
      { name: 'Harbour View', registrationNo: 'CTS 50123', jurisdiction: 'AU-QLD', frequency: 'quarterly', lotCount: 12 },
      { name: 'Garden Terrace', registrationNo: 'SP 77881', jurisdiction: 'AU-NSW', frequency: 'monthly', lotCount: 6 },
    ],
  },
  {
    slug: 'riverbend-property',
    name: 'Riverbend Property Services',
    schemes: [
      { name: 'Harbour View', registrationNo: 'CTS 50123', jurisdiction: 'AU-QLD', frequency: 'quarterly', lotCount: 2 },
    ],
  },
] as const;

function fixtureId(key: string): string {
  const bytes = createHash('sha256').update(`vertex-strata:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes.readUInt8(6) & 0x0f) | 0x80;
  bytes[8] = (bytes.readUInt8(8) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function demoTrustAccount() {
  const iv = randomBytes(12);
  // The demo account is a placeholder for display and is never decrypted for payment.
  const cipher = createCipheriv('aes-256-gcm', randomBytes(32), iv);
  const ciphertext = Buffer.concat([cipher.update('00000000', 'utf8'), cipher.final()]);
  return {
    bank: 'Synthetic trust bank', bsb: '000-000', last4: '0000',
    encryptedAccountNumber: Buffer.concat([iv, cipher.getAuthTag(), ciphertext]),
  };
}

export async function seedStrataDemo(db: Db, namespace = 'demo') {
  const transactions = new TenantTransaction(db);
  const provisioning = new SchemeProvisioning(transactions);
  const result: Array<{ id: string; name: string; schemes: Array<{ id: string; name: string; lotCount: number }> }> = [];
  for (const fixture of tenants) {
    const namespaceKey = `${namespace}:${fixture.slug}`;
    const tenantId = fixtureId(namespaceKey);
    const tenant = { id: tenantId, name: fixture.name, schemes: [] as Array<{ id: string; name: string; lotCount: number }> };
    await requestContext.run({ principal: { tenantId, actorId: fixtureId(`${namespaceKey}:seed`), actorType: 'service' } }, () =>
      transactions.run(async (tx) => {
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${namespaceKey}, 0))`.execute(tx);
        await tx.insertInto('platform.tenants').values({
          id: tenantId, name: fixture.name,
          slug: namespace === 'demo' ? fixture.slug : `${fixture.slug}-${tenantId}`,
          products: ['strata', 'fm'], status: 'active',
        }).onConflict((conflict) => conflict.column('id').doNothing()).execute();

        for (const scheme of fixture.schemes) {
          const idFor = (record: string) => fixtureId(`${namespaceKey}:${scheme.registrationNo}:${record}`);
          const schemeId = idFor('scheme');
          const scope = { tenant_id: tenantId, scheme_id: schemeId };
          const exists = await tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).executeTakeFirst();
          if (!exists) {
            await provisioning.create({
              name: scheme.name, registrationNo: scheme.registrationNo, jurisdiction: scheme.jurisdiction,
              address: { line1: '1 Example Street', country: 'AU' },
              levyFrequency: scheme.frequency, firstDueDate: '2026-01-01', trustAccount: demoTrustAccount(),
            }, idFor);
          }

          const blocks = scheme.lotCount === 12 ? ['A', 'B'] : ['A'];
          await tx.insertInto('strata.buildings').values(blocks.map((block) => ({
            ...scope, id: idFor(`building-${block}`), name: `Block ${block}`,
          }))).onConflict((conflict) => conflict.column('id').doNothing()).execute();

          const lots = Array.from({ length: scheme.lotCount }, (_, index) => index + 1);
          await tx.insertInto('strata.lots').values(lots.map((number) => ({
            ...scope, id: idFor(`lot-${number}`), building_id: idFor(number <= 6 ? 'building-A' : 'building-B'),
            lot_number: String(number), unit_label: `Unit ${number}`, entitlement: 8 + ((number - 1) % 5),
            crn: numericPocCrn(scheme.registrationNo.replace(/\D/g, ''), String(number)),
            crn_profile: 'numeric-luhn-poc-v1', crn_uniqueness_scope: 'tenant',
          }))).onConflict((conflict) => conflict.column('id').doNothing()).execute();
          await tx.insertInto('platform.contacts').values(lots.map((number) => ({
            tenant_id: tenantId, id: idFor(`owner-${number}`), kind: 'person',
            first_name: 'Demo', last_name: `Owner ${number}`,
            email: `owner-${number}-${scheme.registrationNo.replace(/\D/g, '')}@${fixture.slug}.example.test`,
            postal_address: { line1: `Unit ${number}, 1 Example Street`, country: 'AU' },
          }))).onConflict((conflict) => conflict.column('id').doNothing()).execute();
          await tx.insertInto('strata.ownerships').values(lots.map((number) => ({
            tenant_id: tenantId, id: idFor(`ownership-${number}`), lot_id: idFor(`lot-${number}`),
            contact_id: idFor(`owner-${number}`), valid_from: '2025-07-01',
          }))).onConflict((conflict) => conflict.column('id').doNothing()).execute();
          await tx.insertInto('strata.occupancies').values({
            tenant_id: tenantId, id: idFor('occupancy-1'), lot_id: idFor('lot-1'),
            contact_id: idFor('owner-1'), valid_from: '2025-07-01',
          }).onConflict((conflict) => conflict.column('id').doNothing()).execute();
          tenant.schemes.push({ id: schemeId, name: scheme.name, lotCount: scheme.lotCount });
        }
      }),
    );
    result.push(tenant);
  }
  return result;
}
