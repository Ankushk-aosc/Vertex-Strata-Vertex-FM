import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError } from '../core/errors';
import type { Tx } from '../core/request-context';

export interface ComplianceTypeRecord {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  requires_expiry: boolean;
  min_cover_cents: number | null;
  applies_to_trades: string[] | null;
  applies_to_property_flags: string[] | null;
}

export interface ComplianceRecord {
  id: string;
  tenant_id: string;
  supplier_id: string;
  type_id: string;
  type_code?: string;
  number: string | null;
  issuer: string | null;
  cover_cents: number | null;
  issue_date: string | null;
  expiry_date: string | null;
  status: 'pending_review' | 'verified' | 'rejected' | 'expired';
}

export interface AssignabilityResult {
  assignable: boolean;
  code?: string;
  reason?: string;
}

@Injectable()
export class ComplianceService {
  /**
   * Registers a compliance type (e.g. Public Liability, Workers Comp, Trade License, WWC).
   */
  async createComplianceType(
    tx: Tx,
    tenantId: string,
    input: {
      code: string;
      name: string;
      requiresExpiry?: boolean;
      minCoverCents?: number;
      appliesToTrades?: string[];
      appliesToPropertyFlags?: string[];
    },
  ): Promise<ComplianceTypeRecord> {
    const id = randomUUID();

    const res = await sql<ComplianceTypeRecord>`
      INSERT INTO common.compliance_types (
        id, tenant_id, code, name, requires_expiry, min_cover_cents, applies_to_trades, applies_to_property_flags
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.code},
        ${input.name},
        ${input.requiresExpiry ?? true},
        ${input.minCoverCents ? sql`${input.minCoverCents}::bigint` : null},
        ${input.appliesToTrades ? sql`${input.appliesToTrades}::text[]` : null},
        ${input.appliesToPropertyFlags ? sql`${input.appliesToPropertyFlags}::text[]` : null}
      )
      RETURNING id, tenant_id, code, name, requires_expiry, min_cover_cents, applies_to_trades, applies_to_property_flags
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create compliance type');
    return row;
  }

  /**
   * Records a supplier compliance document/certificate.
   */
  async addComplianceRecord(
    tx: Tx,
    tenantId: string,
    input: {
      supplierId: string;
      typeId: string;
      number?: string;
      issuer?: string;
      coverCents?: number;
      issueDate?: string;
      expiryDate?: string;
      status?: 'pending_review' | 'verified' | 'rejected' | 'expired';
    },
  ): Promise<ComplianceRecord> {
    const id = randomUUID();

    const res = await sql<ComplianceRecord>`
      INSERT INTO common.compliance_records (
        id, tenant_id, supplier_id, type_id, number, issuer, cover_cents, issue_date, expiry_date, status
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.supplierId}::uuid,
        ${input.typeId}::uuid,
        ${input.number ?? null},
        ${input.issuer ?? null},
        ${input.coverCents ? sql`${input.coverCents}::bigint` : null},
        ${input.issueDate ? sql`${input.issueDate}::date` : null},
        ${input.expiryDate ? sql`${input.expiryDate}::date` : null},
        ${input.status ?? 'pending_review'}
      )
      RETURNING id, tenant_id, supplier_id, type_id, number, issuer, cover_cents, issue_date::text as issue_date, expiry_date::text as expiry_date, status
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create compliance record');
    return row;
  }

  /**
   * Evaluates overall supplier compliance status: 'compliant' | 'expiring' | 'non_compliant' (FT-FM-13).
   * Also updates the supplier row.
   */
  async evaluateSupplierStatus(
    tx: Tx,
    tenantId: string,
    supplierId: string,
    asOfDate: Date = new Date(),
  ): Promise<'compliant' | 'expiring' | 'non_compliant'> {
    const records = await sql<{
      id: string;
      status: string;
      expiry_date: string | null;
      code: string;
    }>`
      SELECT r.id, r.status, r.expiry_date::text as expiry_date, t.code
      FROM common.compliance_records r
      JOIN common.compliance_types t ON t.id = r.type_id
      WHERE r.supplier_id = ${supplierId}::uuid AND r.tenant_id = ${tenantId}::uuid
    `.execute(tx);

    if (records.rows.length === 0) {
      await this.setSupplierComplianceStatus(tx, tenantId, supplierId, 'non_compliant');
      return 'non_compliant';
    }

    let hasExpiredOrInvalid = false;
    let hasExpiringSoon = false;
    const nowMs = asOfDate.getTime();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    for (const r of records.rows) {
      if (r.status !== 'verified') {
        hasExpiredOrInvalid = true;
        break;
      }

      if (r.expiry_date) {
        const expiryMs = new Date(r.expiry_date).getTime();
        if (expiryMs < nowMs) {
          hasExpiredOrInvalid = true;
          break;
        }
        if (expiryMs <= nowMs + thirtyDaysMs) {
          hasExpiringSoon = true;
        }
      }
    }

    const overall: 'compliant' | 'expiring' | 'non_compliant' = hasExpiredOrInvalid
      ? 'non_compliant'
      : hasExpiringSoon
        ? 'expiring'
        : 'compliant';

    await this.setSupplierComplianceStatus(tx, tenantId, supplierId, overall);
    return overall;
  }

  private async setSupplierComplianceStatus(
    tx: Tx,
    tenantId: string,
    supplierId: string,
    status: 'compliant' | 'expiring' | 'non_compliant',
  ): Promise<void> {
    await sql`
      UPDATE common.suppliers
      SET compliance_status = ${status}
      WHERE id = ${supplierId}::uuid AND tenant_id = ${tenantId}::uuid
    `.execute(tx);
  }

  /**
   * Contractor Assignment Gate (FT-FM-13, FT-FM-14, D-12).
   * Validates supplier status, insurance compliance, and Working With Children (WWC) check on child_safe properties.
   */
  async isAssignable(
    tx: Tx,
    tenantId: string,
    supplierId: string,
    propertyId: string,
    asOfDate: Date = new Date(),
  ): Promise<AssignabilityResult> {
    // 1. Fetch supplier
    const supRes = await sql<{ id: string; status: string; compliance_status: string }>`
      SELECT id, status, compliance_status
      FROM common.suppliers
      WHERE id = ${supplierId}::uuid AND tenant_id = ${tenantId}::uuid
    `.execute(tx);

    const supplier = supRes.rows[0];
    if (!supplier) {
      return { assignable: false, code: 'SUPPLIER_NOT_FOUND', reason: 'Supplier does not exist' };
    }

    if (supplier.status !== 'active') {
      return { assignable: false, code: 'SUPPLIER_INACTIVE', reason: 'Supplier is inactive' };
    }

    // 2. Evaluate compliance status
    const complianceStatus = await this.evaluateSupplierStatus(tx, tenantId, supplierId, asOfDate);
    if (complianceStatus === 'non_compliant') {
      return {
        assignable: false,
        code: 'SUPPLIER_NON_COMPLIANT',
        reason: 'Supplier has missing, unverified or expired mandatory compliance records',
      };
    }

    // 3. Inspect Property flags
    const propRes = await sql<{ id: string; flags: string[] }>`
      SELECT id, flags
      FROM fm.properties
      WHERE id = ${propertyId}::uuid AND tenant_id = ${tenantId}::uuid
    `.execute(tx);

    const property = propRes.rows[0];
    if (property && property.flags.includes('child_safe')) {
      // FT-FM-14: Child-safe property requires verified WWC check
      const wwcRes = await sql<{ id: string }>`
        SELECT r.id
        FROM common.compliance_records r
        JOIN common.compliance_types t ON t.id = r.type_id
        WHERE r.supplier_id = ${supplierId}::uuid
          AND r.tenant_id = ${tenantId}::uuid
          AND t.code = 'wwc'
          AND r.status = 'verified'
          AND (r.expiry_date IS NULL OR r.expiry_date >= ${asOfDate.toISOString().slice(0, 10)}::date)
        LIMIT 1
      `.execute(tx);

      if (wwcRes.rows.length === 0) {
        return {
          assignable: false,
          code: 'WWC_REQUIRED_FOR_CHILD_SAFE_PROPERTY',
          reason: 'Property is designated child_safe and supplier lacks a verified Working With Children certificate',
        };
      }
    }

    return { assignable: true };
  }
}
