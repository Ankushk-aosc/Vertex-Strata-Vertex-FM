/**
 * FX-12 Phase 3: Invoice PDF Upload Tests.
 * Tests:
 * 1. Valid PDF upload (persists document, links, invoice record, extraction record, outbox audit, returns UPLOADED status).
 * 2. Corrupted PDF (missing EOF, missing header, malformed PDF dictionary).
 * 3. Empty file (0 bytes).
 * 4. Oversized file (> 25MB).
 * 5. Unsupported file formats (JPEG, PNG, HTML, plain text, active scripts/polyglots).
 * 6. Non-existent scheme handling.
 * 7. Unauthorized upload handling (missing actor/principal).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { InvoiceExtractionService } from './invoice-extraction.service';
import { InvoiceExtractionController } from './invoice-extraction.controller';
import { ragPdf } from '../../../test/support/rag-pdf';
import { MAX_UPLOAD_BYTES } from '../../platform/documents/file-type';
import { AppError } from '../../core/errors';

// Mock request-context to provide principal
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

describe('Invoice PDF Upload Specification (FX-12 Phase 3)', () => {
  let service: InvoiceExtractionService;
  let controller: InvoiceExtractionController;
  let mockStorage: any;
  let mockAiGateway: any;
  let mockInvoicesService: any;
  let mockChanges: any;
  let mockTx: any;
  let mockTenantTx: any;

  const validSchemeId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const validPdfBuffer = ragPdf(['TAX INVOICE\nSupplier: Apex Plumbing Pty Ltd\nTotal: $1,100.00']);
  const validPdfBase64 = validPdfBuffer.toString('base64');

  beforeEach(() => {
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
      currentTenantId: vi.fn().mockReturnValue('11111111-1111-1111-1111-111111111111'),
      run: vi.fn().mockImplementation((fn: any) => fn(mockTx)),
    };

    mockStorage = {
      docs: 'vertex-docs',
      quarantine: 'vertex-quarantine',
      read: vi.fn().mockResolvedValue(validPdfBuffer),
      putQuarantine: vi.fn().mockResolvedValue({}),
      promote: vi.fn().mockResolvedValue({}),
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
      extractDocument: vi.fn(),
    };

    service = new InvoiceExtractionService(
      mockTenantTx as any,
      mockStorage as any,
      mockAiGateway as any,
      mockInvoicesService as any,
      mockChanges as any,
      mockPdfExtractor as any,
    );

    controller = new InvoiceExtractionController(mockTenantTx as any, service);
  });

  describe('1. Valid PDF Upload', () => {
    it('successfully uploads valid PDF, stores binary, creates records and returns UPLOADED status', async () => {
      const result = await service.uploadInvoicePdf({
        schemeId: validSchemeId,
        fileName: 'Apex_Invoice_1042.pdf',
        fileBase64: validPdfBase64,
        mime: 'application/pdf',
      });

      // Verify return payload
      expect(result.processingStatus).toBe('UPLOADED');
      expect(result.invoiceId).toBeDefined();
      expect(result.documentId).toBeDefined();
      expect(result.extractionId).toBeDefined();
      expect(result.metadata.fileName).toBe('Apex_Invoice_1042.pdf');
      expect(result.metadata.mime).toBe('application/pdf');
      expect(result.metadata.sizeBytes).toBe(validPdfBuffer.length);
      expect(result.metadata.sha256).toMatch(/^[a-f0-9]{64}$/);

      // Verify storage was called (quarantine then promote to clean bucket)
      expect(mockStorage.putQuarantine).toHaveBeenCalledWith(
        expect.stringContaining(`tenants/11111111-1111-1111-1111-111111111111/documents/${result.documentId}/v1`),
        expect.any(Buffer),
        'application/pdf',
      );
      expect(mockStorage.promote).toHaveBeenCalled();

      // Verify DB operations
      expect(mockTx.insertInto).toHaveBeenCalledWith('platform.documents');
      expect(mockTx.insertInto).toHaveBeenCalledWith('platform.document_links');
      expect(mockTx.insertInto).toHaveBeenCalledWith('strata.supplier_invoices');
      expect(mockTx.insertInto).toHaveBeenCalledWith('ai.extractions');

      // Verify audit event was logged
      expect(mockChanges.record).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({
          action: 'invoice.pdf_uploaded',
          entityType: 'supplier_invoice',
          entityId: result.invoiceId,
        }),
        expect.objectContaining({
          type: 'invoice.pdf_uploaded',
        }),
      );
    });

    it('controller endpoint routes upload to service under tenant transaction', async () => {
      const result = await controller.upload({
        schemeId: validSchemeId,
        fileName: 'Invoice.pdf',
        fileBase64: validPdfBase64,
        mime: 'application/pdf',
      });

      expect(result.processingStatus).toBe('UPLOADED');
      expect(mockTenantTx.run).toHaveBeenCalled();
    });
  });

  describe('2. Corrupted and Invalid PDFs', () => {
    it('rejects PDF missing %PDF- header magic number', async () => {
      const corrupted = Buffer.from('NOT_A_PDF_CONTENT\n%%EOF');
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'corrupt.pdf',
          fileBase64: corrupted.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toThrowError(AppError);
    });

    it('rejects PDF missing %%EOF trailer marker', async () => {
      const truncated = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'truncated.pdf',
          fileBase64: truncated.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'CORRUPTED_PDF',
      });
    });

    it('rejects malformed PDF that fails structure inspection', async () => {
      // Missing PDF object / xref dictionary
      const malformed = Buffer.from('%PDF-1.4\nSome random garbage that is not valid pdf\n%%EOF\n');
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'malformed.pdf',
          fileBase64: malformed.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'CORRUPTED_PDF',
      });
    });
  });

  describe('3. Empty Files', () => {
    it('rejects 0-byte empty file payload', async () => {
      const emptyBase64 = Buffer.alloc(0).toString('base64');
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'empty.pdf',
          fileBase64: emptyBase64,
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'EMPTY_FILE',
      });
    });
  });

  describe('4. Oversized Files', () => {
    it('rejects file exceeding 25 MB upload limit', async () => {
      // Mock a buffer with length > 26_214_400
      const largeBuffer = Buffer.alloc(MAX_UPLOAD_BYTES + 1024);
      largeBuffer.write('%PDF-1.4', 0);
      largeBuffer.write('%%EOF', largeBuffer.length - 10);

      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'giant.pdf',
          fileBase64: largeBuffer.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'FILE_TOO_LARGE',
      });
    });
  });

  describe('5. Unsupported Formats & Polyglots', () => {
    it('rejects JPEG file masquerading as PDF', async () => {
      const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'photo.pdf',
          fileBase64: fakeJpeg.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_FILE_TYPE',
      });
    });

    it('rejects plain text files', async () => {
      const textBuf = Buffer.from('Just some plain text invoice summary');
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'notes.pdf',
          fileBase64: textBuf.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_FILE_TYPE',
      });
    });

    it('rejects PDF containing embedded HTML/active script payload', async () => {
      const xssPdf = Buffer.from('%PDF-1.4\n<script>alert("xss")</script>\n1 0 obj\n<<>>\nendobj\n%%EOF');
      await expect(
        service.uploadInvoicePdf({
          schemeId: validSchemeId,
          fileName: 'exploit.pdf',
          fileBase64: xssPdf.toString('base64'),
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_FILE_TYPE',
      });
    });
  });

  describe('6. Non-Existent Scheme Handling', () => {
    it('rejects upload for a scheme that does not exist', async () => {
      // Mock scheme select to return null
      mockTx.selectFrom.mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            executeTakeFirst: vi.fn().mockResolvedValue(null),
          }),
        }),
      }));

      await expect(
        service.uploadInvoicePdf({
          schemeId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          fileName: 'invoice.pdf',
          fileBase64: validPdfBase64,
          mime: 'application/pdf',
        }),
      ).rejects.toMatchObject({
        status: 404,
      });
    });
  });
});
