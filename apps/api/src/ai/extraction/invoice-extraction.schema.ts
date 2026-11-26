/**
 * Zod schemas and validation helpers for invoice extraction (FX-12).
 */
import { z } from 'zod';
import { PROCESSING_STATUSES } from './invoice-processing-status';

export const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
export const abnRegex = /^\d{11}$/;

/**
 * Australian ABN Modulus-89 checksum verification.
 * Weights: [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19], subtract 1 from first digit.
 */
export function isValidAbn(abn: string): boolean {
  const clean = abn.replace(/\s+/g, '');
  if (!abnRegex.test(clean)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const digits = clean.split('').map(Number);
  digits[0] = digits[0]! - 1;
  const sum = digits.reduce((acc, d, i) => acc + d * weights[i]!, 0);
  return sum % 89 === 0;
}

export const invoiceLineItemSchema = z.object({
  description: z.string().trim().min(1).max(255),
  amountCents: z.number().int().min(0),
  gstCents: z.number().int().min(0).default(0),
}).strict();

export const extractedInvoiceFieldsSchema = z.object({
  supplierName: z.string().trim().min(1).max(150),
  abn: z.string().regex(abnRegex).optional(),
  invoiceNo: z.string().trim().min(1).max(80),
  invoiceDate: z.string().regex(dateRegex),
  dueDate: z.string().regex(dateRegex).optional(),
  subtotalCents: z.number().int().min(0).optional(),
  gstCents: z.number().int().min(0).default(0),
  discountCents: z.number().int().min(0).default(0),
  amountCents: z.number().int().positive(),
  currency: z.string().length(3).default('AUD'),
  suggestedAccountCode: z.string().regex(/^5\d{3}$/).optional(),
  lineItems: z.array(invoiceLineItemSchema).default([]),
  bankDetails: z.object({
    bsb: z.string().regex(/^\d{3}-?\d{3}$/).optional(),
    accountNo: z.string().regex(/^\d{6,10}$/).optional(),
    accountName: z.string().max(100).optional(),
  }).optional(),
}).strict();

export type ExtractedInvoiceFields = z.infer<typeof extractedInvoiceFieldsSchema>;

export const fieldConfidenceSchema = z.object({
  supplierName: z.number().min(0).max(1),
  abn: z.number().min(0).max(1).optional(),
  invoiceNo: z.number().min(0).max(1),
  invoiceDate: z.number().min(0).max(1),
  dueDate: z.number().min(0).max(1).optional(),
  amountCents: z.number().min(0).max(1),
  gstCents: z.number().min(0).max(1),
  ocr: z.number().min(0).max(1).optional(),
  overall: z.number().min(0).max(1),
}).strict();

export type FieldConfidence = z.infer<typeof fieldConfidenceSchema>;

export const triggerExtractionSchema = z.object({
  documentId: z.string().uuid(),
  schemeId: z.string().uuid().optional(),
  kind: z.enum(['supplier_invoice']).default('supplier_invoice'),
}).strict();

export const confirmExtractionSchema = z.object({
  schemeId: z.string().uuid(),
  supplierId: z.string().uuid(),
  invoiceNo: z.string().trim().min(1).max(80),
  invoiceDate: z.string().regex(dateRegex),
  dueDate: z.string().regex(dateRegex).optional(),
  amountCents: z.number().int().positive(),
  gstCents: z.number().int().min(0).default(0),
  subtotalCents: z.number().int().min(0).optional(),
  discountCents: z.number().int().min(0).default(0),
  currency: z.string().length(3).default('AUD'),
  fundId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  workOrderId: z.string().uuid().optional(),
}).strict();

export type ConfirmExtractionInput = z.infer<typeof confirmExtractionSchema>;

export const uploadInvoicePdfSchema = z.object({
  schemeId: z.string().uuid(),
  invoiceId: z.string().uuid().optional(),
  fileName: z.string().trim().min(1).max(255).default('invoice.pdf'),
  fileBase64: z.string().min(1, 'File content cannot be empty'),
  mime: z.literal('application/pdf').default('application/pdf'),
}).strict();

export type UploadInvoicePdfInput = z.infer<typeof uploadInvoicePdfSchema>;

export interface UploadInvoicePdfResult {
  invoiceId: string;
  documentId: string;
  extractionId: string;
  processingStatus: 'UPLOADED';
  metadata: {
    fileName: string;
    sizeBytes: number;
    mime: string;
    sha256: string;
    uploadedAt: string;
  };
}

/**
 * Validates the binary structure of a PDF to ensure it is not corrupt or truncated.
 * Checks for valid %PDF- magic bytes, trailer/%%EOF markers, and structural dictionary tokens.
 */
export function validatePdfStructure(buf: Buffer): { ok: boolean; reason?: string } {
  if (buf.length < 32) {
    return { ok: false, reason: 'The file is too small to be a valid PDF' };
  }
  const latin = buf.toString('latin1');
  if (!latin.startsWith('%PDF-')) {
    return { ok: false, reason: 'Invalid PDF header: missing %PDF- magic bytes' };
  }
  if (!latin.includes('%%EOF')) {
    return { ok: false, reason: 'Corrupted PDF: missing %%EOF trailer marker' };
  }
  const hasStructure = latin.includes('obj') || latin.includes('xref') || latin.includes('trailer') || latin.includes('/Root');
  if (!hasStructure) {
    return { ok: false, reason: 'Corrupted PDF: missing PDF dictionary object structure' };
  }
  return { ok: true };
}

export interface ValidationRuleResult {
  ruleName: string;
  status: 'passed' | 'failed' | 'warning';
  expectedValues?: Record<string, unknown>;
  actualValues?: Record<string, unknown>;
  differences?: Record<string, unknown>;
  message: string;
}
