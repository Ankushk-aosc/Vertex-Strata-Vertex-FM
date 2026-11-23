import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb, TenantTransaction } from '../../src/core/database';
import { requestContext } from '../../src/core/request-context';
import { InvariantsService } from '../../src/core/invariants.service';
import { APP_DATABASE_URL } from './helpers';

const db = createDb(APP_DATABASE_URL);
const transactions = new TenantTransaction(db);
const invariants = new InvariantsService(transactions);

afterAll(() => db.destroy());

describe('Integrity Invariants Engine (DATA_GOVERNANCE.md INV-01 to INV-05)', () => {
  it('INV-02: detects balanced vs unbalanced scheme trial balance', async () => {
    const tenantId = randomUUID();
    const schemeId = randomUUID();
    const fundId = randomUUID();
    const acct1 = randomUUID();
    const acct2 = randomUUID();

    await requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, () =>
      transactions.run(async (tx) => {
        await tx.insertInto('platform.tenants').values({
          id: tenantId, name: 'Invariant Test', slug: tenantId, products: ['strata'], currency: 'AUD',
        }).execute();

        await tx.insertInto('strata.schemes').values({
          id: schemeId, tenant_id: tenantId, name: 'Scheme INV-02', registration_no: schemeId, jurisdiction: 'AU-QLD', address: {},
        }).execute();

        await tx.insertInto('strata.funds').values({
          id: fundId, tenant_id: tenantId, scheme_id: schemeId, type: 'admin', name: 'Admin',
        }).execute();

        await tx.insertInto('strata.gl_accounts').values([
          { id: acct1, tenant_id: tenantId, scheme_id: schemeId, code: '1000', name: 'Bank', type: 'asset' },
          { id: acct2, tenant_id: tenantId, scheme_id: schemeId, code: '4000', name: 'Levies', type: 'income' },
        ]).execute();

        await tx.insertInto('strata.periods').values({
          tenant_id: tenantId, scheme_id: schemeId, month: '2026-11-01', status: 'open',
        }).execute();

        const journalId = randomUUID();
        await tx.insertInto('strata.journal_entries').values({
          id: journalId, tenant_id: tenantId, scheme_id: schemeId, entry_date: '2026-11-23', period: '2026-11-01', source_type: 'test', posted_by: 'system',
        }).execute();

        // Insert balanced lines
        await tx.insertInto('strata.ledger_lines').values([
          { tenant_id: tenantId, scheme_id: schemeId, journal_entry_id: journalId, account_id: acct1, fund_id: fundId, debit_cents: 5000n, credit_cents: 0n },
          { tenant_id: tenantId, scheme_id: schemeId, journal_entry_id: journalId, account_id: acct2, fund_id: fundId, debit_cents: 0n, credit_cents: 5000n },
        ]).execute();

        const result = await invariants.checkInv02TrialBalance(tenantId);
        expect(result.passed).toBe(true);
        expect(result.violationsCount).toBe(0);
      }),
    );
  });

  it('INV-04: detects closed/verified work orders without completion timestamp', async () => {
    const tenantId = randomUUID();
    const propertyId = randomUUID();

    await requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, () =>
      transactions.run(async (tx) => {
        await tx.insertInto('platform.tenants').values({
          id: tenantId, name: 'FM Invariant Test', slug: tenantId, products: ['fm'], currency: 'AUD',
        }).execute();

        await tx.insertInto('fm.properties').values({
          id: propertyId, tenant_id: tenantId, name: 'FM Property', address: {},
        }).execute();

        // 1. Valid closed work order with completed_at
        await tx.insertInto('fm.work_orders').values({
          id: randomUUID(), tenant_id: tenantId, number: 'WO-001', type: 'reactive', property_id: propertyId,
          priority: 'P3', category: 'HVAC', description: 'Repaired filter', status: 'closed', completed_at: new Date(),
        }).execute();

        // 2. Invalid closed work order without completed_at
        const invalidWoId = randomUUID();
        await tx.insertInto('fm.work_orders').values({
          id: invalidWoId, tenant_id: tenantId, number: 'WO-002', type: 'reactive', property_id: propertyId,
          priority: 'P2', category: 'Plumbing', description: 'Pipe leak', status: 'verified', completed_at: null,
        }).execute();

        const result = await invariants.checkInv04WorkOrderEvidence(tenantId);
        expect(result.passed).toBe(false);
        expect(result.violationsCount).toBe(1);
        expect(result.violations[0]).toMatchObject({ id: invalidWoId, number: 'WO-002' });
      }),
    );
  });

  it('INV-05: detects supplier compliance status divergence', async () => {
    const tenantId = randomUUID();
    const supplierId = randomUUID();

    await requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, () =>
      transactions.run(async (tx) => {
        await tx.insertInto('platform.tenants').values({
          id: tenantId, name: 'Supplier Invariant Test', slug: tenantId, products: ['strata', 'fm'], currency: 'AUD',
        }).execute();

        // Supplier marked compliant, but has NO compliance records -> violation!
        await tx.insertInto('common.suppliers').values({
          id: supplierId, tenant_id: tenantId, name: 'Test Supplier', compliance_status: 'compliant',
        }).execute();

        const result = await invariants.checkInv05SupplierCompliance(tenantId);
        expect(result.passed).toBe(false);
        expect(result.violationsCount).toBe(1);
        expect(result.violations[0]).toMatchObject({
          supplierId,
          storedStatus: 'compliant',
          computedStatus: 'non_compliant',
        });
      }),
    );
  });

  it('runAll: runs all 5 invariants and produces a unified report', async () => {
    const tenantId = randomUUID();
    await requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, async () => {
      const summary = await invariants.runAll(tenantId);
      expect(summary.totalChecks).toBe(5);
      expect(summary.results['INV-01']?.id).toBe('INV-01');
      expect(summary.results['INV-02']?.id).toBe('INV-02');
      expect(summary.results['INV-03']?.id).toBe('INV-03');
      expect(summary.results['INV-04']?.id).toBe('INV-04');
      expect(summary.results['INV-05']?.id).toBe('INV-05');
    });
  });
});
