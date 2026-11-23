import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Tx } from '../core/request-context';

export interface AssetTypeRecord {
  id: string;
  tenant_id: string;
  name: string;
  category: string;
  default_useful_life_years: number;
  default_replacement_cost_cents: number | null;
  attribute_schema: Record<string, unknown>;
}

export interface AssetRecord {
  id: string;
  tenant_id: string;
  property_id: string;
  location_id: string | null;
  asset_type_id: string;
  code: string;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  install_date: string | null;
  warranty_expiry: string | null;
  condition: number | null;
  criticality: number | null;
  replacement_cost_cents: number | null;
  useful_life_years: number | null;
  status: 'active' | 'inactive' | 'disposed';
  under_warranty: boolean;
  attributes: Record<string, unknown>;
}

export interface CreateAssetInput {
  propertyId: string;
  assetTypeId: string;
  code: string;
  name: string;
  locationId?: string;
  make?: string;
  model?: string;
  serial?: string;
  installDate?: string;
  warrantyExpiry?: string;
  condition?: number;
  criticality?: number;
  replacementCostCents?: number;
  usefulLifeYears?: number;
  attributes?: Record<string, unknown>;
}

export function isUnderWarranty(warrantyExpiry: string | null | undefined, asOfDate: Date = new Date()): boolean {
  if (!warrantyExpiry) return false;
  const expiryDate = new Date(warrantyExpiry);
  return expiryDate.getTime() >= asOfDate.getTime();
}

@Injectable()
export class AssetsService {
  /**
   * Creates an asset type (e.g. Pump, Chiller, Fire Extinguisher, Lift).
   */
  async createAssetType(
    tx: Tx,
    tenantId: string,
    input: {
      name: string;
      category: string;
      defaultUsefulLifeYears: number;
      defaultReplacementCostCents?: number;
      attributeSchema?: Record<string, unknown>;
    },
  ): Promise<AssetTypeRecord> {
    const id = randomUUID();
    const schemaJson = JSON.stringify(input.attributeSchema ?? {});

    const res = await sql<AssetTypeRecord>`
      INSERT INTO fm.asset_types (
        id, tenant_id, name, category, default_useful_life_years, default_replacement_cost_cents, attribute_schema
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.name},
        ${input.category},
        ${input.defaultUsefulLifeYears},
        ${input.defaultReplacementCostCents ? sql`${input.defaultReplacementCostCents}::bigint` : null},
        ${schemaJson}::jsonb
      )
      RETURNING id, tenant_id, name, category, default_useful_life_years, default_replacement_cost_cents, attribute_schema
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create asset type');
    return row;
  }

  /**
   * Registers a new asset with physical specifications and warranty dates (FT-FM-02).
   */
  async createAsset(tx: Tx, tenantId: string, input: CreateAssetInput): Promise<AssetRecord> {
    const id = randomUUID();
    const attributesJson = JSON.stringify(input.attributes ?? {});

    const res = await sql<Omit<AssetRecord, 'under_warranty'>>`
      INSERT INTO fm.assets (
        id, tenant_id, property_id, location_id, asset_type_id, code, name,
        make, model, serial, install_date, warranty_expiry, condition, criticality,
        replacement_cost_cents, useful_life_years, attributes
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.propertyId}::uuid,
        ${input.locationId ? sql`${input.locationId}::uuid` : null},
        ${input.assetTypeId}::uuid,
        ${input.code},
        ${input.name},
        ${input.make ?? null},
        ${input.model ?? null},
        ${input.serial ?? null},
        ${input.installDate ? sql`${input.installDate}::date` : null},
        ${input.warrantyExpiry ? sql`${input.warrantyExpiry}::date` : null},
        ${input.condition ?? 3},
        ${input.criticality ?? 3},
        ${input.replacementCostCents ? sql`${input.replacementCostCents}::bigint` : null},
        ${input.usefulLifeYears ?? 10},
        ${attributesJson}::jsonb
      )
      RETURNING
        id, tenant_id, property_id, location_id, asset_type_id, code, name,
        make, model, serial, install_date::text as install_date,
        warranty_expiry::text as warranty_expiry, condition, criticality,
        replacement_cost_cents, useful_life_years, status, attributes
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create asset');

    const underWarranty = isUnderWarranty(row.warranty_expiry);
    return { ...row, under_warranty: underWarranty };
  }

  /**
   * Retrieves an asset and computes the dynamic under_warranty flag.
   */
  async getAsset(tx: Tx, tenantId: string, assetId: string, asOfDate?: Date): Promise<AssetRecord | null> {
    const res = await sql<Omit<AssetRecord, 'under_warranty'>>`
      SELECT
        id, tenant_id, property_id, location_id, asset_type_id, code, name,
        make, model, serial, install_date::text as install_date,
        warranty_expiry::text as warranty_expiry, condition, criticality,
        replacement_cost_cents, useful_life_years, status, attributes
      FROM fm.assets
      WHERE id = ${assetId}::uuid AND tenant_id = ${tenantId}::uuid
    `.execute(tx);

    const row = res.rows[0];
    if (!row) return null;

    const underWarranty = isUnderWarranty(row.warranty_expiry, asOfDate);
    return { ...row, under_warranty: underWarranty };
  }
}
