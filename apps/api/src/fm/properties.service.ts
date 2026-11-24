import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError } from '../core/errors';
import type { Tx } from '../core/request-context';

export interface PropertyRecord {
  id: string;
  tenant_id: string;
  region_id: string | null;
  name: string;
  code: string;
  address: Record<string, unknown>;
  flags: string[];
  timezone: string;
  created_at: string;
}

export interface LocationRecord {
  id: string;
  tenant_id: string;
  property_id: string;
  parent_id: string | null;
  name: string;
  type: string;
  path: string;
}

export interface CreatePropertyInput {
  name: string;
  code: string;
  regionId?: string;
  address?: Record<string, unknown>;
  flags?: string[];
  timezone?: string;
}

export interface CreateLocationInput {
  propertyId: string;
  name: string;
  type: string;
  parentId?: string;
}

/**
 * Normalizes an identifier or slug for safe inclusion in an ltree path.
 * ltree labels must match [A-Za-z0-9_] and be <= 256 bytes.
 */
export function formatLtreeLabel(idOrName: string): string {
  const sanitized = idOrName.replace(/[^A-Za-z0-9_]/g, '_');
  return sanitized.length > 0 ? sanitized : 'loc';
}

@Injectable()
export class PropertiesService {
  /**
   * Creates a property within the current tenant transaction.
   */
  async createProperty(tx: Tx, tenantId: string, input: CreatePropertyInput): Promise<PropertyRecord> {
    const id = randomUUID();
    const addressJson = JSON.stringify(input.address ?? {});
    const flags = input.flags ?? [];
    const timezone = input.timezone ?? 'Australia/Sydney';

    const res = await sql<PropertyRecord>`
      INSERT INTO fm.properties (
        id, tenant_id, region_id, name, code, address, flags, timezone
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.regionId ? sql`${input.regionId}::uuid` : null},
        ${input.name},
        ${input.code},
        ${addressJson}::jsonb,
        ${flags}::text[],
        ${timezone}
      )
      RETURNING id, tenant_id, region_id, name, code, address, flags, timezone, created_at
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create property');
    return row;
  }

  /**
   * Creates a location within the property's hierarchical ltree (FT-FM-01).
   * Enforces property boundary: parent location MUST belong to the same property.
   */
  async createLocation(tx: Tx, tenantId: string, input: CreateLocationInput): Promise<LocationRecord> {
    const id = randomUUID();
    const idLabel = formatLtreeLabel(id.replace(/-/g, '_'));

    let path = idLabel;

    if (input.parentId) {
      // 1. Verify parent location exists and belongs to the same property
      const parentRes = await sql<{ id: string; property_id: string; path: string }>`
        SELECT id, property_id, path::text as path
        FROM fm.locations
        WHERE id = ${input.parentId}::uuid AND tenant_id = ${tenantId}::uuid
      `.execute(tx);

      const parent = parentRes.rows[0];
      if (!parent) {
        throw new AppError(404, 'NOT_FOUND', { detail: `Parent location ${input.parentId} not found` });
      }

      // 2. Reject location-property mismatch
      if (parent.property_id !== input.propertyId) {
        throw new AppError(422, 'LOCATION_PROPERTY_MISMATCH', {
          detail: `Parent location belongs to property ${parent.property_id}, but child requested under property ${input.propertyId}`,
        });
      }

      path = `${parent.path}.${idLabel}`;
    }

    const res = await sql<LocationRecord>`
      INSERT INTO fm.locations (
        id, tenant_id, property_id, parent_id, name, type, path
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.propertyId}::uuid,
        ${input.parentId ? sql`${input.parentId}::uuid` : null},
        ${input.name},
        ${input.type},
        ${path}::ltree
      )
      RETURNING id, tenant_id, property_id, parent_id, name, type, path::text as path
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create location');
    return row;
  }

  /**
   * Retrieves all descendant locations under a given parent location using ltree `<@`.
   */
  async getDescendants(tx: Tx, tenantId: string, parentLocationId: string): Promise<LocationRecord[]> {
    const res = await sql<LocationRecord>`
      SELECT l.id, l.tenant_id, l.property_id, l.parent_id, l.name, l.type, l.path::text as path
      FROM fm.locations l
      JOIN fm.locations p ON p.id = ${parentLocationId}::uuid AND p.tenant_id = ${tenantId}::uuid
      WHERE l.tenant_id = ${tenantId}::uuid AND l.path <@ p.path AND l.id != p.id
      ORDER BY l.path ASC
    `.execute(tx);

    return res.rows;
  }
}
