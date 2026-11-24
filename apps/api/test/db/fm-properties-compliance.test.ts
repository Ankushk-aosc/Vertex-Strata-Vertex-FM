/**
 * VX-041 & VX-042 DB Acceptance Tests:
 *   - FT-FM-01: Location tree with ltree paths & cross-property mismatch rejection
 *   - FT-FM-02: Asset register & dynamic warranty detection
 *   - FT-FM-13: Contractor compliance evaluation & assignment gate (insurance check)
 *   - FT-FM-14: Working With Children (WWC) check on child_safe properties
 *   - SEC-21: Bank account tokenization and encryption at rest
 */
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, TenantTransaction } from '../../src/core/database';
import { AppError } from '../../src/core/errors';
import { AssetsService } from '../../src/fm/assets.service';
import { ComplianceService } from '../../src/fm/compliance.service';
import { PropertiesService } from '../../src/fm/properties.service';
import { SuppliersService } from '../../src/fm/suppliers.service';
import { APP_DATABASE_URL, connectAsApp, setTenant } from './helpers';

describe('FM Properties, Assets & Contractor Compliance DB Tests (VX-041 & VX-042)', () => {
  let rawClient: pg.Client;
  const db = createDb(APP_DATABASE_URL);
  const txHelper = new TenantTransaction(db);
  const tenantId = randomUUID();

  const propertiesService = new PropertiesService();
  const assetsService = new AssetsService();
  const suppliersService = new SuppliersService();
  const complianceService = new ComplianceService();

  beforeAll(async () => {
    try {
      rawClient = await connectAsApp();
      await rawClient.query(
        "INSERT INTO platform.tenants (id, name, slug, products) VALUES ($1, 'FM Module Test', $2, ARRAY['fm'])",
        [tenantId, `fm-test-${tenantId}`],
      );
    } catch {
      // Postgres not available in local headless unit environment; tests will skip if unconnectable
    }
  });

  afterAll(async () => {
    if (rawClient) {
      await setTenant(rawClient, tenantId);
      await rawClient.query('DELETE FROM common.compliance_records WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM common.compliance_types WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM common.suppliers WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM fm.assets WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM fm.asset_types WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM fm.locations WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM fm.properties WHERE tenant_id = $1', [tenantId]).catch(() => undefined);
      await rawClient.query('DELETE FROM platform.tenants WHERE id = $1', [tenantId]).catch(() => undefined);
      await rawClient.end().catch(() => undefined);
    }
    await db.destroy();
  });

  it('FT-FM-01: Creates location tree using ltree paths and rejects cross-property mismatch', async (ctx) => {
    if (!rawClient) return ctx.skip();

    await txHelper.run(
      async (tx) => {
        // Create Property 1
        const prop1 = await propertiesService.createProperty(tx, tenantId, {
          name: 'Harbour View Tower',
          code: `HVT-${randomUUID().slice(0, 6)}`,
        });

        // Create Root Location under Property 1 (Building)
        const rootLoc = await propertiesService.createLocation(tx, tenantId, {
          propertyId: prop1.id,
          name: 'Main Tower',
          type: 'building',
        });
        expect(rootLoc.parent_id).toBeNull();
        expect(rootLoc.path).toBeDefined();

        // Create Child Location under Root Location (Level 1)
        const childLoc = await propertiesService.createLocation(tx, tenantId, {
          propertyId: prop1.id,
          parentId: rootLoc.id,
          name: 'Level 1',
          type: 'floor',
        });
        expect(childLoc.parent_id).toBe(rootLoc.id);
        expect(childLoc.path).toContain(rootLoc.path);

        // Verify descendant lookup
        const descendants = await propertiesService.getDescendants(tx, tenantId, rootLoc.id);
        expect(descendants.length).toBeGreaterThanOrEqual(1);
        expect(descendants.some((d) => d.id === childLoc.id)).toBe(true);

        // Create Property 2
        const prop2 = await propertiesService.createProperty(tx, tenantId, {
          name: 'Pacific Heights',
          code: `PAC-${randomUUID().slice(0, 6)}`,
        });

        // Attempting to create child under prop2 with parent from prop1 must fail with LOCATION_PROPERTY_MISMATCH
        await expect(
          propertiesService.createLocation(tx, tenantId, {
            propertyId: prop2.id,
            parentId: rootLoc.id, // parent is in prop1!
            name: 'Basement',
            type: 'substructure',
          }),
        ).rejects.toThrow(AppError);
      },
      { tenantId },
    );
  });

  it('FT-FM-02: Registers asset and detects warranty coverage dynamically', async (ctx) => {
    if (!rawClient) return ctx.skip();

    await txHelper.run(
      async (tx) => {
        const prop = await propertiesService.createProperty(tx, tenantId, {
          name: 'Asset Test Property',
          code: `ATP-${randomUUID().slice(0, 6)}`,
        });

        const assetType = await assetsService.createAssetType(tx, tenantId, {
          name: `Water Pump ${randomUUID().slice(0, 6)}`,
          category: 'hydraulic',
          defaultUsefulLifeYears: 12,
        });

        // Create asset with warranty expiring in 2030
        const asset = await assetsService.createAsset(tx, tenantId, {
          propertyId: prop.id,
          assetTypeId: assetType.id,
          code: `PUMP-${randomUUID().slice(0, 6)}`,
          name: 'Main Booster Pump',
          warrantyExpiry: '2030-01-01',
          installDate: '2025-01-01',
        });

        expect(asset.under_warranty).toBe(true);

        // Fetch asset as of today
        const fetched = await assetsService.getAsset(tx, tenantId, asset.id, new Date('2026-11-23'));
        expect(fetched?.under_warranty).toBe(true);

        // Fetch asset as of year 2035 (after warranty expiry)
        const fetchedFuture = await assetsService.getAsset(tx, tenantId, asset.id, new Date('2035-01-01'));
        expect(fetchedFuture?.under_warranty).toBe(false);
      },
      { tenantId },
    );
  });

  it('FT-FM-13 & FT-FM-14: Enforces contractor compliance gate and child_safe WWC check', async (ctx) => {
    if (!rawClient) return ctx.skip();

    await txHelper.run(
      async (tx) => {
        // Create standard property
        const standardProp = await propertiesService.createProperty(tx, tenantId, {
          name: 'Standard Office Park',
          code: `SOP-${randomUUID().slice(0, 6)}`,
          flags: [],
        });

        // Create child-safe property
        const childSafeProp = await propertiesService.createProperty(tx, tenantId, {
          name: 'Community Daycare Centre',
          code: `CDC-${randomUUID().slice(0, 6)}`,
          flags: ['child_safe'],
        });

        // Create compliance types
        const publicLiability = await complianceService.createComplianceType(tx, tenantId, {
          code: `pl-${randomUUID().slice(0, 6)}`,
          name: 'Public Liability Insurance',
          minCoverCents: 2000000000, // $20M
        });

        const wwc = await complianceService.createComplianceType(tx, tenantId, {
          code: 'wwc',
          name: 'Working With Children Check',
        });

        // Create supplier
        const supplier = await suppliersService.createSupplier(tx, tenantId, {
          name: 'Apex Electrical Pty Ltd',
          bankAccount: {
            bsb: '082-999',
            accountNumber: '87654321',
            accountName: 'Apex Electrical',
          },
        });

        // SEC-21: Only last 4 digits exposed
        expect(supplier.bank_account_last4).toBe('4321');

        // Initial state: supplier has no compliance records -> non_compliant
        const gate1 = await complianceService.isAssignable(tx, tenantId, supplier.id, standardProp.id);
        expect(gate1.assignable).toBe(false);
        expect(gate1.code).toBe('SUPPLIER_NON_COMPLIANT');

        // Add valid, verified Public Liability insurance expiring in 2028
        await complianceService.addComplianceRecord(tx, tenantId, {
          supplierId: supplier.id,
          typeId: publicLiability.id,
          coverCents: 2000000000,
          expiryDate: '2028-12-31',
          status: 'verified',
        });

        // Supplier is now compliant for standard property
        const gate2 = await complianceService.isAssignable(tx, tenantId, supplier.id, standardProp.id);
        expect(gate2.assignable).toBe(true);

        // FT-FM-14: Supplier attempting assignment on child_safe property without WWC -> blocked!
        const gate3 = await complianceService.isAssignable(tx, tenantId, supplier.id, childSafeProp.id);
        expect(gate3.assignable).toBe(false);
        expect(gate3.code).toBe('WWC_REQUIRED_FOR_CHILD_SAFE_PROPERTY');

        // Add verified WWC certificate
        await complianceService.addComplianceRecord(tx, tenantId, {
          supplierId: supplier.id,
          typeId: wwc.id,
          number: 'WWC-99887766',
          expiryDate: '2029-06-30',
          status: 'verified',
        });

        // Supplier is now assignable even on child_safe property
        const gate4 = await complianceService.isAssignable(tx, tenantId, supplier.id, childSafeProp.id);
        expect(gate4.assignable).toBe(true);
      },
      { tenantId },
    );
  });
});
