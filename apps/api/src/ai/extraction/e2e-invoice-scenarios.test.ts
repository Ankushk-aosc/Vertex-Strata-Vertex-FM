/**
 * End-to-End Invoice Processing Multi-Scenario Test Suite (FX-12).
 * Verifies all 9 real-world scenarios:
 * 1. Standard Digital PDF Extraction & Validation (Apex Plumbing)
 * 2. Scanned PDF Invoice via OCR Pipeline (ElectroTech Services)
 * 3. Mixed-Content Multi-Page PDF (Digital + Scanned)
 * 4. Poor-Quality Scanned PDF (Quality detection & Review Required)
 * 5. Arithmetic Mismatch Invoice (AIT-17, Math validation failure & Review Required)
 * 6. Corrupted / Truncated PDF Rejection (Security & Validation)
 * 7. Empty & Blank PDF Handling (Empty file rejection)
 * 8. Script / Active Content Security Rejection (Malicious PDF)
 * 9. Document Upload & Metadata Hash Integrity (Tenant isolation)
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { PdfTextExtractorService } from './pdf-text-extractor.service';
import { LocalOcrEngine, OcrService } from './ocr.service';
import { InvoiceExtractionService } from './invoice-extraction.service';
import { ragPdf } from '../../../test/support/rag-pdf';
import { createMultiTypePdf, createEmptyPdf } from '../../../test/support/scanned-pdf';
import { AppError } from '../../core/errors';

const mockPrincipal = {
  actorId: 'user-00000000-0000-0000-0000-000000000001',
  tenantId: '11111111-1111-1111-1111-111111111111',
  roles: ['strata_manager'],
};

vi.mock('../../core/request-context', async () => {
  const actual = await vi.importActual<any>('../../core/request-context');
  return {
    ...actual,
    currentContext: () => ({
      principal: mockPrincipal,
    }),
  };
});

describe('FX-12 Multi-Scenario End-to-End Test Suite', { timeout: 30_000 }, () => {
  let extractorService: PdfTextExtractorService;
  let ocrEngine: LocalOcrEngine;
  let ocrService: OcrService;
  let pipelineService: InvoiceExtractionService;

  let mockTenantTx: any;
  let mockStorage: any;
  let mockAiGateway: any;
  let mockInvoicesService: any;
  let mockChanges: any;
  let mockTx: any;

  const validSchemeId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const userId = 'user-00000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    ocrEngine = new LocalOcrEngine();
    ocrService = new OcrService(ocrEngine);
    extractorService = new PdfTextExtractorService(ocrService);

    mockTx = {
      selectFrom: vi.fn().mockImplementation((table: string) => {
        if (table === 'strata.schemes') {
          return {
            select: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                executeTakeFirst: vi.fn().mockResolvedValue({ id: validSchemeId }),
              }),
            }),
          };
        }
        if (table === 'common.suppliers') {
          return {
            select: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                  executeTakeFirst: vi.fn().mockResolvedValue({ id: 'supp-001' }),
                }),
                executeTakeFirst: vi.fn().mockResolvedValue({ id: 'supp-001' }),
              }),
            }),
          };
        }
        return {
          selectAll: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              executeTakeFirst: vi.fn().mockResolvedValue(null),
            }),
          }),
        };
      }),
      insertInto: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          execute: vi.fn().mockResolvedValue({}),
        }),
      }),
      updateTable: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            execute: vi.fn().mockResolvedValue({}),
          }),
        }),
      }),
    };

    mockTenantTx = {
      current: vi.fn().mockReturnValue(mockTx),
      currentTenantId: vi.fn().mockReturnValue(tenantId),
      currentUserId: vi.fn().mockReturnValue(userId),
      run: vi.fn().mockImplementation((fn: any) => fn(mockTx)),
    };

    mockStorage = {
      docs: 'vertex-docs',
      quarantine: 'vertex-quarantine',
      read: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4 mock')),
      putQuarantine: vi.fn().mockResolvedValue({}),
      promote: vi.fn().mockResolvedValue({}),
    };

    mockAiGateway = {
      generateStructured: vi.fn().mockResolvedValue({
        supplierName: 'Apex Plumbing Pty Ltd',
        abn: '12345678901',
        invoiceNo: 'INV-1042',
        invoiceDate: '2026-11-15',
        subtotalCents: 100_000,
        gstCents: 10_000,
        discountCents: 0,
        amountCents: 110_000,
        currency: 'AUD',
        lineItems: [
          { description: 'Emergency Pipe Repair', amountCents: 100_000, gstCents: 10_000 },
        ],
      }),
    };

    mockInvoicesService = {
      createInvoice: vi.fn().mockResolvedValue({ id: 'inv-test-100' }),
    };

    mockChanges = {
      record: vi.fn().mockResolvedValue({}),
    };

    pipelineService = new InvoiceExtractionService(
      mockTenantTx,
      mockStorage,
      mockAiGateway,
      mockInvoicesService,
      mockChanges,
      extractorService,
    );
  });

  // SCENARIO 1: Standard Digital PDF Invoice
  it('Scenario 1: processes standard digital invoice with balanced totals and high confidence', async () => {
    const digitalPdf = createMultiTypePdf([
      {
        type: 'text',
        text: 'TAX INVOICE\nInvoice: INV-1042\nDate: 2026-11-15\nSupplier: Apex Plumbing\nTotal: $1,100.00',
      },
    ]);

    const result = await extractorService.extractDocument(digitalPdf);

    expect(result.extractionStrategy).toBe('digital_text');
    expect(result.overallConfidence).toBe(1.0);
    expect(result.textLayerPageCount).toBe(1);
    expect(result.scannedPageCount).toBe(0);
    expect(result.pages[0]?.warnings).toHaveLength(0);
    expect(result.combinedText).toContain('INV-1042');
    expect(result.combinedText).toContain('Apex Plumbing');
    expect(result.combinedText).toContain('$1,100.00');
  });

  // SCENARIO 2: Scanned PDF Invoice via OCR Pipeline
  it('Scenario 2: routes scanned document through OCR engine when text layer is absent', async () => {
    const scannedPdf = createMultiTypePdf([
      {
        type: 'scanned',
        text: 'TAX INVOICE\nSupplier: ElectroTech Services\nABN: 98 765 432 109\nInvoice: ET-8831\nTotal: $450.00',
      },
    ]);

    const result = await extractorService.extractDocument(scannedPdf);

    expect(result.extractionStrategy).toBe('ocr');
    expect(result.textLayerPageCount).toBe(0);
    expect(result.scannedPageCount).toBe(1);
    expect(result.overallConfidence).toBeGreaterThanOrEqual(0.85);
    expect(result.combinedText).toContain('ElectroTech Services');
    expect(result.combinedText).toContain('ET-8831');
    expect(result.pages[0]?.method).toBe('ocr');
    expect(result.pages[0]?.scanQuality).toBe('high');
  });

  // SCENARIO 3: Mixed-Content Multi-Page Document
  it('Scenario 3: handles mixed document extracting digital page 1 and OCR scanned page 2', async () => {
    const mixedPdf = createMultiTypePdf([
      {
        type: 'text',
        text: 'TAX INVOICE\nInvoice: MX-9001\nSupplier: MultiService Corp\nTotal: $2,500.00',
      },
      {
        type: 'scanned',
        text: 'ATTACHED RECEIPT\nBunnings Warehouse\nHardware supplies: $200.00',
      },
    ]);

    const result = await extractorService.extractDocument(mixedPdf);

    expect(result.totalPages).toBe(2);
    expect(result.extractionStrategy).toBe('mixed');
    expect(result.textLayerPageCount).toBe(1);
    expect(result.scannedPageCount).toBe(1);
    expect(result.combinedText).toContain('--- PAGE 1 [TEXT_LAYER] ---');
    expect(result.combinedText).toContain('MX-9001');
    expect(result.combinedText).toContain('--- PAGE 2 [OCR');
    expect(result.combinedText).toContain('ATTACHED RECEIPT');
    expect(result.pages[0]?.method).toBe('text_layer');
    expect(result.pages[1]?.method).toBe('ocr');
  });

  // SCENARIO 4: Poor-Quality Scan
  it('Scenario 4: detects poor scan quality, applies confidence penalty, and emits warnings', async () => {
    const poorPdf = createMultiTypePdf([
      {
        type: 'scanned',
        text: 'BLURRY INVOICE\nVendor: QuickFix\nTotal: $99.00',
        isPoorQuality: true,
      },
    ]);

    const result = await extractorService.extractDocument(poorPdf);

    expect(result.extractionStrategy).toBe('ocr');
    expect(result.pages[0]?.scanQuality).toBe('low');
    expect(result.pages[0]?.confidence).toBeLessThan(0.8);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.some((w) => w.includes('Low resolution or poor contrast'))).toBe(true);
  });

  // SCENARIO 5: Arithmetic Mismatch Validation (AIT-17)
  it('Scenario 5: flags arithmetic discrepancy where subtotal + tax != total and routes to REVIEW_REQUIRED', async () => {
    // Return extraction result with intentional math discrepancy: $1,000 subtotal + $100 tax != $1,500 total
    mockAiGateway.generateStructured.mockResolvedValueOnce({
      supplierName: 'Faulty Math Supplies',
      abn: '12345678901',
      invoiceNo: 'INV-DISC-01',
      invoiceDate: '2026-11-10',
      subtotalCents: 100_000, // $1,000.00
      gstCents: 10_000,       // $100.00
      discountCents: 0,
      amountCents: 150_000,   // $1,500.00 (expected $1,100.00 -> $400 discrepancy)
      currency: 'AUD',
      lineItems: [],
    });

    const testDoc = createMultiTypePdf([
      {
        type: 'text',
        text: 'TAX INVOICE\nSupplier: Faulty Math Supplies\nTotal: $1,500.00',
      },
    ]);

    // Mock document record in DB
    mockTx.selectFrom.mockImplementation((table: string) => {
      if (table === 'platform.documents') {
        const queryBuilder: any = {
          executeTakeFirst: vi.fn().mockResolvedValue({
            id: 'doc-disc-1',
            storage_key: 'doc-disc-1.pdf',
            scan_status: 'clean',
          }),
        };
        queryBuilder.where = vi.fn().mockReturnValue(queryBuilder);
        return {
          selectAll: vi.fn().mockReturnValue(queryBuilder),
        };
      }
      const selectBuilder: any = {
        executeTakeFirst: vi.fn().mockResolvedValue({ id: 'supp-001' }),
      };
      selectBuilder.where = vi.fn().mockReturnValue(selectBuilder);
      return {
        select: vi.fn().mockReturnValue(selectBuilder),
      };
    });

    mockStorage.read.mockResolvedValue(testDoc);

    const extraction = await pipelineService.extractFromDocument('doc-disc-1', validSchemeId);

    expect(extraction.processingStatus).toBe('REVIEW_REQUIRED');
    expect(extraction.confidence.overall).toBeLessThan(0.85);
    expect(extraction.validations.some((v) => v.ruleName === 'arithmetic_balance' && v.status === 'warning')).toBe(true);
    expect(extraction.warnings.some((w) => w.includes('Arithmetic mismatch'))).toBe(true);
  });

  // SCENARIO 6: Corrupted / Truncated PDF Rejection
  it('Scenario 6: safely rejects corrupted and truncated PDF files with 422 CORRUPTED_PDF', async () => {
    const corruptedPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nTRUNCATED_PREMATURELY');

    await expect(extractorService.extractDocument(corruptedPdf)).rejects.toThrow(AppError);
    await expect(extractorService.extractDocument(corruptedPdf)).rejects.toMatchObject({
      code: 'CORRUPTED_PDF',
      status: 422,
    });
  });

  // SCENARIO 7: Empty and Blank PDF Handling
  it('Scenario 7: detects blank PDF with no readable text or imagery and returns failed extraction', async () => {
    const emptyPdf = createEmptyPdf();
    const result = await extractorService.extractDocument(emptyPdf);

    expect(result.extractionStrategy).toBe('failed');
    expect(result.overallConfidence).toBe(0);
    expect(result.textLayerPageCount).toBe(0);
    expect(result.scannedPageCount).toBe(0);
    expect(result.pages[0]?.method).toBe('failed');
  });

  // SCENARIO 8: Active Script / Malicious PDF Injection Rejection
  it('Scenario 8: rejects PDF containing active script or JavaScript tags with 422 INVALID_FILE_TYPE', async () => {
    const maliciousPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (app.alert("xss")) >> >>\nendobj\n%%EOF',
    );

    // Test through upload validation layer
    await expect(
      pipelineService.uploadInvoicePdf({
        schemeId: validSchemeId,
        fileName: 'invoice.pdf',
        mime: 'application/pdf',
        fileBase64: maliciousPdf.toString('base64'),
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
      status: 422,
    });
  });

  // SCENARIO 9: Document Upload & Metadata Hash Integrity
  it('Scenario 9: generates unique document ID, calculates SHA-256 hash, and initializes status UPLOADED', async () => {
    const validPdf = ragPdf(['TAX INVOICE\nSupplier: Reliable Services\nTotal: $220.00']);

    const upload = await pipelineService.uploadInvoicePdf({
      schemeId: validSchemeId,
      fileName: 'reliable-invoice.pdf',
      mime: 'application/pdf',
      fileBase64: validPdf.toString('base64'),
    });

    expect(upload.invoiceId).toBeDefined();
    expect(upload.documentId).toBeDefined();
    expect(upload.processingStatus).toBe('UPLOADED');
    expect(upload.metadata.fileName).toBe('reliable-invoice.pdf');
    expect(upload.metadata.sizeBytes).toBe(validPdf.length);
    expect(upload.metadata.sha256).toBeDefined();
    expect(upload.metadata.sha256).toHaveLength(64); // Valid SHA-256 hex string
  });
});
