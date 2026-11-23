import { describe, expect, it } from 'vitest';
import { isUnderWarranty } from './assets.service';
import { formatLtreeLabel } from './properties.service';
import { encryptBankDetails } from './suppliers.service';

describe('FM Properties & Location Tree (VX-041 / FT-FM-01)', () => {
  it('formats ltree labels safely for Postgres ltree syntax', () => {
    expect(formatLtreeLabel('Tower A')).toBe('Tower_A');
    expect(formatLtreeLabel('Level-3/Room.101')).toBe('Level_3_Room_101');
    expect(formatLtreeLabel('0192f000-0000-7000-8000-000000000001')).toBe('0192f000_0000_7000_8000_000000000001');
    expect(formatLtreeLabel('')).toBe('loc');
  });
});

describe('Asset Register & Warranty Detection (VX-041 / FT-FM-02)', () => {
  it('computes dynamic under_warranty flag accurately based on asOfDate', () => {
    const today = new Date('2026-11-23T00:00:00.000Z');

    // Warranty expiring in 2028 -> Under warranty
    expect(isUnderWarranty('2028-05-15', today)).toBe(true);

    // Warranty expiring today -> Under warranty
    expect(isUnderWarranty('2026-11-23', today)).toBe(true);

    // Warranty expired yesterday -> NOT under warranty
    expect(isUnderWarranty('2026-11-22', today)).toBe(false);

    // Null or undefined warranty -> NOT under warranty
    expect(isUnderWarranty(null, today)).toBe(false);
    expect(isUnderWarranty(undefined, today)).toBe(false);
  });
});

describe('Supplier Bank Account Tokenization & Encryption (SEC-21)', () => {
  it('encrypts bank details at rest and exposes only last 4 digits', () => {
    const bankDetails = {
      bsb: '062-000',
      accountNumber: '12345678',
      accountName: 'ABC Plumbing Services Pty Ltd',
    };

    const { encryptedBuffer, last4 } = encryptBankDetails(bankDetails);

    // Assert last 4 digits are extracted correctly
    expect(last4).toBe('5678');

    // Assert plain text account number is NOT present in the encrypted payload
    const rawEncryptedString = encryptedBuffer.toString('utf8');
    expect(rawEncryptedString).not.toContain('12345678');
    expect(rawEncryptedString).not.toContain('ABC Plumbing');

    // Assert buffer length includes IV (12) + Tag (16) + ciphertext
    expect(encryptedBuffer.length).toBeGreaterThan(28);
  });
});
