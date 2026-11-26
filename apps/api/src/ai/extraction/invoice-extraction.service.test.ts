import { describe, expect, it, vi, beforeEach } from 'vitest';
import { InvoiceExtractionService } from './invoice-extraction.service';
import { ragPdf } from '../../../test/support/rag-pdf';

describe('InvoiceExtractionService Invariant & Arithmetic Validations (AIT-16, AIT-17)', () => {
  let service: InvoiceExtractionService;
  let mockStorage: any;
  let mockAiGateway: any;
  let mockInvoicesService: any;
  let mockChanges: any;
  let mockTx: any;
  let mockTenantTx: any;

  beforeEach(() => {
    mockTx = {
      selectFrom: vi.fn(),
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
      currentTenantId: vi.fn().mockReturnValue('11111111-1111-1111-1111-111111111111'),
    };

    mockStorage = {
      docs: 'vertex-docs',
      read: vi.fn(),
    };

    mockAiGateway = {
      generateStructured: vi.fn(),
    };

    mockInvoicesService = {
      create: vi.fn(),
      code: vi.fn(),
    };

    mockChanges = {
      record: vi.fn().mockResolvedValue({ auditId: 'audit-1', eventId: 'event-1' }),
    };

    const mockPdfExtractor = {
      extractDocument: vi.fn().mockResolvedValue({
        totalPages: 1,
        combinedText: 'TAX INVOICE\nSupplier: Apex Plumbing Pty Ltd\nABN: 12 345 678 901\nInvoice: INV-1042\nDate: 2026-03-15\nDue: 2026-03-29\nSubtotal: $1,000.00\nGST: $100.00\nTotal: $1,100.00',
        pages: [{
          pageNumber: 1,
          method: 'text_layer',
          hasTextLayer: true,
          isScanned: false,
          text: 'TAX INVOICE...',
          characterCount: 150,
          wordCount: 20,
          confidence: 1.0,
          warnings: [],
        }],
        extractionStrategy: 'digital_text',
        textLayerPageCount: 1,
        scannedPageCount: 0,
        failedPageCount: 0,
        overallConfidence: 1.0,
        warnings: [],
      }),
    };

    service = new InvoiceExtractionService(
      mockTenantTx as any,
      mockStorage as any,
      mockAiGateway as any,
      mockInvoicesService as any,
      mockChanges as any,
      mockPdfExtractor as any,
    );
  });

  it('AIT-16: extracts fields with high confidence >= 0.85 when invoice totals are balanced', async () => {
    // 1. Setup clean document
    mockTx.selectFrom.mockReturnValue({
      selectAll: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({
              id: 'doc-1',
              scan_status: 'clean',
              storage_key: 'tenants/11111111-1111-1111-1111-111111111111/documents/doc-1/v1',
            }),
          }),
        }),
      }),
      select: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({ id: 'supp-1' }), // Matched supplier
          }),
        }),
      }),
    });

    // 2. Mock PDF read with text
    const pdfBuffer = ragPdf(['TAX INVOICE\nApex Plumbing Pty Ltd\nABN 51 824 753 556\nTotal: $1,100.00']);
    mockStorage.read.mockResolvedValue(pdfBuffer);

    // 3. Mock AI Gateway returning balanced extraction
    mockAiGateway.generateStructured.mockResolvedValue({
      supplierName: 'Apex Plumbing Pty Ltd',
      abn: '51824753556',
      invoiceNo: 'INV-2026-001',
      invoiceDate: '2026-11-20',
      dueDate: '2026-12-04',
      subtotalCents: 100000,
      gstCents: 10000,
      amountCents: 110000,
      currency: 'AUD',
      suggestedAccountCode: '5200',
      lineItems: [{ description: 'Pipe repair', amountCents: 100000, gstCents: 10000 }],
    });

    const result = await service.extractFromDocument('doc-1');

    expect(result.status).toBe('extracted');
    expect(result.processingStatus).toBe('EXTRACTED');
    expect(result.confidence.overall).toBeGreaterThanOrEqual(0.85); // High confidence gate
    expect(result.confidence.amountCents).toBeGreaterThanOrEqual(0.85);
    expect(result.warnings).toHaveLength(0);
    expect(result.fields.amountCents).toBe(110000);
    expect(result.fields.gstCents).toBe(10000);
  });

  it('Phase 4: extracts scanned invoice via OCR fallback and flags REVIEW_REQUIRED when scan quality is low', async () => {
    mockTx.selectFrom.mockReturnValue({
      selectAll: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({
              id: 'doc-scan-1',
              scan_status: 'clean',
              storage_key: 'tenants/11111111-1111-1111-1111-111111111111/documents/doc-scan-1/v1',
            }),
          }),
        }),
      }),
      select: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({ id: 'supp-1' }),
          }),
        }),
      }),
    });

    mockStorage.read.mockResolvedValue(Buffer.from('scanned_pdf_bytes'));

    // OCR returns scanned invoice with low scan quality
    const ocrExtractor = {
      extractDocument: vi.fn().mockResolvedValue({
        totalPages: 1,
        combinedText: 'TAX INVOICE\nApex Plumbing Pty Ltd\nABN 51 824 753 556\nTotal: $1,100.00',
        pages: [{
          pageNumber: 1,
          method: 'ocr',
          hasTextLayer: false,
          isScanned: true,
          text: 'TAX INVOICE\nApex Plumbing Pty Ltd\nABN 51 824 753 556\nTotal: $1,100.00',
          characterCount: 80,
          wordCount: 12,
          confidence: 0.65,
          scanQuality: 'low',
          warnings: ['Page 1: Low resolution or poor contrast scan detected'],
        }],
        extractionStrategy: 'ocr',
        textLayerPageCount: 0,
        scannedPageCount: 1,
        failedPageCount: 0,
        overallConfidence: 0.65,
        warnings: ['Page 1: Low resolution or poor contrast scan detected'],
      }),
    };

    const ocrServiceInstance = new InvoiceExtractionService(
      mockTenantTx as any,
      mockStorage as any,
      mockAiGateway as any,
      mockInvoicesService as any,
      mockChanges as any,
      ocrExtractor as any,
    );

    mockAiGateway.generateStructured.mockResolvedValue({
      supplierName: 'Apex Plumbing Pty Ltd',
      abn: '51824753556',
      invoiceNo: 'INV-2026-001',
      invoiceDate: '2026-11-20',
      subtotalCents: 100000,
      gstCents: 10000,
      amountCents: 110000,
      currency: 'AUD',
      lineItems: [],
    });

    const result = await ocrServiceInstance.extractFromDocument('doc-scan-1');

    expect(result.status).toBe('extracted');
    expect(result.processingStatus).toBe('REVIEW_REQUIRED'); // Gated to Review Required due to OCR
    expect(result.confidence.ocr).toBe(0.65);
    expect(result.warnings.some((w) => w.includes('Low resolution'))).toBe(true);
  });

  it('Phase 4: rejects extraction with 422 EXTRACTION_FAILED when document contains no usable text or OCR fails', async () => {
    mockTx.selectFrom.mockReturnValue({
      selectAll: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({
              id: 'doc-empty-1',
              scan_status: 'clean',
              storage_key: 'tenants/11111111-1111-1111-1111-111111111111/documents/doc-empty-1/v1',
            }),
          }),
        }),
      }),
    });

    mockStorage.read.mockResolvedValue(Buffer.from('empty_pdf_bytes'));

    const failedExtractor = {
      extractDocument: vi.fn().mockResolvedValue({
        totalPages: 1,
        combinedText: '',
        pages: [{
          pageNumber: 1,
          method: 'failed',
          hasTextLayer: false,
          isScanned: true,
          text: '',
          characterCount: 0,
          wordCount: 0,
          confidence: 0,
          warnings: ['Empty page content'],
        }],
        extractionStrategy: 'failed',
        textLayerPageCount: 0,
        scannedPageCount: 0,
        failedPageCount: 1,
        overallConfidence: 0,
        warnings: ['No usable text could be extracted.'],
      }),
    };

    const failingService = new InvoiceExtractionService(
      mockTenantTx as any,
      mockStorage as any,
      mockAiGateway as any,
      mockInvoicesService as any,
      mockChanges as any,
      failedExtractor as any,
    );

    await expect(failingService.extractFromDocument('doc-empty-1')).rejects.toMatchObject({
      status: 422,
      code: 'EXTRACTION_FAILED',
    });
  });

  it('AIT-17: flags arithmetic warning when Subtotal + GST does not equal Total', async () => {
    // 1. Setup clean document
    mockTx.selectFrom.mockReturnValue({
      selectAll: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({
              id: 'doc-2',
              scan_status: 'clean',
              storage_key: 'tenants/11111111-1111-1111-1111-111111111111/documents/doc-2/v1',
            }),
          }),
        }),
      }),
      select: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue(null),
          }),
        }),
      }),
    });

    const pdfBuffer = ragPdf(['TAX INVOICE\nSubtotal: $1,000\nGST: $100\nTotal: $1,250']);
    mockStorage.read.mockResolvedValue(pdfBuffer);

    // 2. Mock AI Gateway returning unbalanced totals (AIT-17 test scenario)
    mockAiGateway.generateStructured.mockResolvedValue({
      supplierName: 'Apex Plumbing Pty Ltd',
      abn: '51824753556',
      invoiceNo: 'INV-2026-002',
      invoiceDate: '2026-11-20',
      subtotalCents: 100000, // $1,000
      gstCents: 10000,       // $100
      amountCents: 125000,   // $1,250 (Mismatch: 100000 + 10000 != 125000)
      currency: 'AUD',
      lineItems: [],
    });

    const result = await service.extractFromDocument('doc-2');

    // Expected AIT-17 outcome: arithmetic warning flagged, confidence drops, requires review
    expect(result.processingStatus).toBe('REVIEW_REQUIRED');
    expect(result.confidence.amountCents).toBe(0.50); // Low confidence due to arithmetic failure
    expect(result.warnings.some((w) => w.includes('Arithmetic mismatch') || w.includes('AIT-17'))).toBe(true);
    const balanceRule = result.validations.find((v) => v.ruleName === 'arithmetic_balance');
    expect(balanceRule?.status).toBe('warning');
    expect(balanceRule?.differences).toEqual({ diffCents: 15000 });
  });

  it('rejects unreadable PDFs with no extractable text with 422 EXTRACTION_FAILED', async () => {
    mockTx.selectFrom.mockReturnValue({
      selectAll: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue({
              id: 'doc-scanned',
              scan_status: 'clean',
              storage_key: 'key',
            }),
          }),
        }),
      }),
    });

    const unreadableExtractor = {
      extractDocument: vi.fn().mockResolvedValue({
        totalPages: 1,
        combinedText: '',
        pages: [{ pageNumber: 1, method: 'failed', hasTextLayer: false, isScanned: true, text: '', characterCount: 0, wordCount: 0, confidence: 0, warnings: [] }],
        extractionStrategy: 'failed',
        textLayerPageCount: 0,
        scannedPageCount: 0,
        failedPageCount: 1,
        overallConfidence: 0,
        warnings: ['No usable text could be extracted.'],
      }),
    };

    const unreadableService = new InvoiceExtractionService(
      mockTenantTx as any,
      mockStorage as any,
      mockAiGateway as any,
      mockInvoicesService as any,
      mockChanges as any,
      unreadableExtractor as any,
    );

    mockStorage.read.mockResolvedValue(Buffer.from('empty'));

    await expect(unreadableService.extractFromDocument('doc-scanned')).rejects.toMatchObject({
      status: 422,
      code: 'EXTRACTION_FAILED',
    });
  });
});
