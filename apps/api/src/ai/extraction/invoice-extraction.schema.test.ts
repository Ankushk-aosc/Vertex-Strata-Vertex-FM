import { describe, expect, it } from 'vitest';
import {
  extractedInvoiceFieldsSchema,
  fieldConfidenceSchema,
  isValidAbn,
} from './invoice-extraction.schema';

describe('FX-12 Invoice Extraction Schema & Validation Logic', () => {
  describe('Australian ABN Modulus-89 Verification', () => {
    it('validates authentic Australian ABNs with valid modulus-89 checksum', () => {
      // ATO sample valid ABN: 51 824 753 556
      expect(isValidAbn('51824753556')).toBe(true);
      expect(isValidAbn('51 824 753 556')).toBe(true);
      // Qantas ABN: 16 009 661 901
      expect(isValidAbn('16009661901')).toBe(true);
      // Telstra ABN: 33 051 775 556
      expect(isValidAbn('33051775556')).toBe(true);
    });

    it('rejects invalid ABNs failing checksum or format', () => {
      expect(isValidAbn('12345678901')).toBe(false);
      expect(isValidAbn('11111111111')).toBe(false);
      expect(isValidAbn('12345')).toBe(false);
      expect(isValidAbn('letters-not-digits')).toBe(false);
      expect(isValidAbn('')).toBe(false);
    });
  });

  describe('Extracted Fields Zod Schema', () => {
    it('accepts valid invoice extraction payloads', () => {
      const validPayload = {
        supplierName: 'Apex Plumbing Pty Ltd',
        abn: '51824753556',
        invoiceNo: 'INV-2026-001',
        invoiceDate: '2026-11-20',
        dueDate: '2026-12-04',
        subtotalCents: 100000,
        gstCents: 10000,
        discountCents: 0,
        amountCents: 110000,
        currency: 'AUD',
        suggestedAccountCode: '5200',
        lineItems: [
          { description: 'Emergency pipe repair', amountCents: 100000, gstCents: 10000 },
        ],
        bankDetails: { bsb: '064-000', accountNo: '12345678' },
      };

      const parsed = extractedInvoiceFieldsSchema.parse(validPayload);
      expect(parsed.supplierName).toBe('Apex Plumbing Pty Ltd');
      expect(parsed.amountCents).toBe(110000);
      expect(parsed.currency).toBe('AUD');
    });

    it('rejects malformed dates or negative amounts', () => {
      expect(() =>
        extractedInvoiceFieldsSchema.parse({
          supplierName: 'Apex Plumbing',
          invoiceNo: 'INV-1',
          invoiceDate: '20-11-2026', // Bad format: must be YYYY-MM-DD
          amountCents: -500, // Negative amount
        }),
      ).toThrow();
    });
  });

  describe('Field Confidence Schema', () => {
    it('validates confidence scores within 0.0 to 1.0 interval', () => {
      const confidence = {
        supplierName: 0.98,
        abn: 1.0,
        invoiceNo: 0.95,
        invoiceDate: 0.96,
        amountCents: 0.99,
        gstCents: 0.99,
        overall: 0.97,
      };

      const parsed = fieldConfidenceSchema.parse(confidence);
      expect(parsed.overall).toBe(0.97);
      expect(parsed.overall).toBeGreaterThanOrEqual(0.85); // Above WF-25 gate
    });

    it('rejects confidence scores outside [0, 1]', () => {
      expect(() =>
        fieldConfidenceSchema.parse({
          supplierName: 1.5, // Invalid: > 1
          invoiceNo: 0.9,
          invoiceDate: 0.9,
          amountCents: 0.9,
          gstCents: 0.9,
          overall: 0.9,
        }),
      ).toThrow();
    });
  });
});
