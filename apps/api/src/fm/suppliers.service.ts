import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Tx } from '../core/request-context';

export interface SupplierRecord {
  id: string;
  tenant_id: string;
  name: string;
  tax_id: string | null;
  trades: string[];
  email: string | null;
  phone: string | null;
  address: Record<string, unknown> | null;
  bank_account_last4: string | null;
  status: 'active' | 'inactive';
  compliance_status: 'compliant' | 'expiring' | 'non_compliant';
  created_at: string;
}

export interface CreateSupplierInput {
  name: string;
  taxId?: string; // ABN
  trades?: string[];
  email?: string;
  phone?: string;
  address?: Record<string, unknown>;
  bankAccount?: {
    bsb: string;
    accountNumber: string;
    accountName: string;
  };
}

/**
 * Mock deterministic encryption key for bank account payload at rest (SEC-21).
 */
const ENCRYPTION_KEY = createHash('sha256').update('dev-bank-details-aes-256-key').digest();

export function encryptBankDetails(details: { bsb: string; accountNumber: string; accountName: string }): {
  encryptedBuffer: Buffer;
  last4: string;
} {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const plainText = JSON.stringify(details);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  // Combine iv (12) + tag (16) + encrypted
  const combined = Buffer.concat([iv, tag, encrypted]);
  const last4 = details.accountNumber.slice(-4).padStart(4, '0');

  return { encryptedBuffer: combined, last4 };
}

@Injectable()
export class SuppliersService {
  /**
   * Registers a supplier with tokenized/encrypted bank details (SEC-21).
   */
  async createSupplier(tx: Tx, tenantId: string, input: CreateSupplierInput): Promise<SupplierRecord> {
    const id = randomUUID();
    const trades = input.trades ?? [];
    const addressJson = input.address ? JSON.stringify(input.address) : null;

    let bankEnc: Buffer | null = null;
    let bankLast4: string | null = null;

    if (input.bankAccount) {
      const { encryptedBuffer, last4 } = encryptBankDetails(input.bankAccount);
      bankEnc = encryptedBuffer;
      bankLast4 = last4;
    }

    const res = await sql<SupplierRecord>`
      INSERT INTO common.suppliers (
        id, tenant_id, name, tax_id, trades, email, phone, address,
        bank_account_enc, bank_account_last4, bank_details_changed_at, status, compliance_status
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${input.name},
        ${input.taxId ?? null},
        ${trades}::text[],
        ${input.email ?? null},
        ${input.phone ?? null},
        ${addressJson ? sql`${addressJson}::jsonb` : null},
        ${bankEnc ? sql`decode(${bankEnc.toString('hex')}, 'hex')` : null},
        ${bankLast4},
        ${bankEnc ? sql`now()` : null},
        'active',
        'non_compliant'
      )
      RETURNING
        id, tenant_id, name, tax_id, trades, email, phone, address,
        bank_account_last4, status, compliance_status, created_at
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create supplier');
    return row;
  }

  /**
   * Retrieves a supplier (exposing only last4 of bank details, never raw account numbers).
   */
  async getSupplier(tx: Tx, tenantId: string, supplierId: string): Promise<SupplierRecord | null> {
    const res = await sql<SupplierRecord>`
      SELECT
        id, tenant_id, name, tax_id, trades, email, phone, address,
        bank_account_last4, status, compliance_status, created_at
      FROM common.suppliers
      WHERE id = ${supplierId}::uuid AND tenant_id = ${tenantId}::uuid
    `.execute(tx);

    return res.rows[0] ?? null;
  }
}
