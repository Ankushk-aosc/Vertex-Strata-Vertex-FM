/**
 * PDF Text Extraction & OCR Test Specification (FX-12 Phase 4).
 * Tests all required cases:
 * 1. Text-based PDF (digital text layer extraction).
 * 2. Scanned PDF (OCR fallback when no text layer exists).
 * 3. Multi-page PDF (page-level extraction and boundaries).
 * 4. Mixed-content PDF (page 1 text layer, page 2 OCR).
 * 5. Poor-quality scans (quality detection, confidence penalty, warnings).
 * 6. Empty PDF (handling blank pages).
 * 7. Corrupted PDF (rejection with 422 CORRUPTED_PDF).
 * 8. OCR failure (graceful error handling and status updates).
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { PdfTextExtractorService } from './pdf-text-extractor.service';
import { LocalOcrEngine, OcrService } from './ocr.service';
import { createMultiTypePdf, createEmptyPdf } from '../../../test/support/scanned-pdf';
import { ragPdf } from '../../../test/support/rag-pdf';
import { AppError } from '../../core/errors';

describe('PDF Text Extraction & OCR Pipeline (FX-12 Phase 4)', { timeout: 20_000 }, () => {
  let extractor: PdfTextExtractorService;
  let ocrEngine: LocalOcrEngine;
  let ocrService: OcrService;

  beforeEach(() => {
    ocrEngine = new LocalOcrEngine();
    ocrService = new OcrService(ocrEngine);
    extractor = new PdfTextExtractorService(ocrService);
  });

  describe('1. Text-based PDF', () => {
    it('extracts digital text layer with 1.0 confidence and digital_text strategy', async () => {
      const textPdf = ragPdf([
        'TAX INVOICE\nSupplier: Apex Plumbing Pty Ltd\nABN: 12 345 678 901\nTotal: $1,100.00',
      ]);

      const result = await extractor.extractDocument(textPdf);

      expect(result.totalPages).toBe(1);
      expect(result.extractionStrategy).toBe('digital_text');
      expect(result.textLayerPageCount).toBe(1);
      expect(result.scannedPageCount).toBe(0);
      expect(result.failedPageCount).toBe(0);
      expect(result.overallConfidence).toBe(1.0);
      expect(result.combinedText).toContain('TAX INVOICE');
      expect(result.combinedText).toContain('Apex Plumbing Pty Ltd');
      expect(result.pages[0]?.method).toBe('text_layer');
      expect(result.pages[0]?.hasTextLayer).toBe(true);
      expect(result.pages[0]?.isScanned).toBe(false);
    });
  });

  describe('2. Scanned PDF', () => {
    it('detects empty text layer, falls back to OCR, and extracts text with high confidence', async () => {
      const scannedDoc = createMultiTypePdf([
        {
          type: 'scanned',
          text: 'TAX INVOICE\nSupplier: ElectroTech Services\nABN: 98 765 432 109\nTotal: $2,450.00',
        },
      ]);

      const result = await extractor.extractDocument(scannedDoc);

      expect(result.totalPages).toBe(1);
      expect(result.extractionStrategy).toBe('ocr');
      expect(result.textLayerPageCount).toBe(0);
      expect(result.scannedPageCount).toBe(1);
      expect(result.failedPageCount).toBe(0);
      expect(result.overallConfidence).toBeGreaterThanOrEqual(0.85);
      expect(result.combinedText).toContain('ElectroTech Services');
      expect(result.pages[0]?.method).toBe('ocr');
      expect(result.pages[0]?.hasTextLayer).toBe(false);
      expect(result.pages[0]?.isScanned).toBe(true);
      expect(result.pages[0]?.scanQuality).toBe('high');
    });
  });

  describe('3. Multi-page PDF', () => {
    it('extracts all pages sequentially and maintains page boundary markers', async () => {
      const multiPagePdf = ragPdf([
        'PAGE 1: Tax Invoice Summary Header and Supplier Details',
        'PAGE 2: Detailed Line Items: Pipe replacement, valves, labour',
        'PAGE 3: Payment Instructions: BSB 082-001 Account 12345678',
      ]);

      const result = await extractor.extractDocument(multiPagePdf);

      expect(result.totalPages).toBe(3);
      expect(result.pages.length).toBe(3);
      expect(result.extractionStrategy).toBe('digital_text');
      expect(result.pages[0]?.pageNumber).toBe(1);
      expect(result.pages[1]?.pageNumber).toBe(2);
      expect(result.pages[2]?.pageNumber).toBe(3);
      expect(result.combinedText).toContain('--- PAGE 1 [TEXT_LAYER] ---');
      expect(result.combinedText).toContain('--- PAGE 2 [TEXT_LAYER] ---');
      expect(result.combinedText).toContain('--- PAGE 3 [TEXT_LAYER] ---');
    });
  });

  describe('4. Mixed-content PDF', () => {
    it('uses text layer for digital page and OCR for scanned page with mixed strategy', async () => {
      const mixedDoc = createMultiTypePdf([
        {
          type: 'text',
          text: 'TAX INVOICE\nApex Plumbing\nInvoice No: INV-8821\nAmount: $880.00',
        },
        {
          type: 'scanned',
          text: 'ATTACHED RECEIPT\nBunnings Warehouse\nHardware supplies: $200.00',
        },
      ]);

      const result = await extractor.extractDocument(mixedDoc);

      expect(result.totalPages).toBe(2);
      expect(result.extractionStrategy).toBe('mixed');
      expect(result.textLayerPageCount).toBe(1);
      expect(result.scannedPageCount).toBe(1);
      expect(result.pages[0]?.method).toBe('text_layer');
      expect(result.pages[1]?.method).toBe('ocr');
      expect(result.combinedText).toContain('Apex Plumbing');
      expect(result.combinedText).toContain('Bunnings Warehouse');
      expect(result.overallConfidence).toBeGreaterThanOrEqual(0.9);
    });
  });

  describe('5. Poor-quality scans', () => {
    it('detects low resolution / contrast, penalizes confidence, and emits warning', async () => {
      const poorScan = createMultiTypePdf([
        {
          type: 'scanned',
          text: 'FAINT INVOICE\nSupplier: Murky Cleaners\nTotal: $330.00',
          isPoorQuality: true,
        },
      ]);

      const result = await extractor.extractDocument(poorScan);

      expect(result.totalPages).toBe(1);
      expect(result.extractionStrategy).toBe('ocr');
      expect(result.pages[0]?.scanQuality).toBe('low');
      expect(result.pages[0]?.confidence).toBeLessThan(0.8);
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings.some((w) => w.includes('Low resolution or poor contrast'))).toBe(true);
    });
  });

  describe('6. Empty PDF', () => {
    it('detects blank document with no text or images and flags strategy', async () => {
      const emptyDoc = createEmptyPdf();

      const result = await extractor.extractDocument(emptyDoc);

      expect(result.totalPages).toBe(1);
      expect(result.extractionStrategy).toBe('failed');
      expect(result.pages[0]?.method).toBe('failed');
      expect(result.combinedText).toBe('--- PAGE 1 [FAILED] ---');
    });
  });

  describe('7. Corrupted PDF', () => {
    it('rejects truncated or malformed PDF with 422 CORRUPTED_PDF', async () => {
      const corruptedPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ncorrupted_data');

      await expect(extractor.extractDocument(corruptedPdf)).rejects.toMatchObject({
        status: 422,
        code: 'CORRUPTED_PDF',
      });
    });
  });

  describe('8. OCR Failure', () => {
    it('gracefully handles OCR engine errors at page level and updates failedPageCount', async () => {
      const failingScan = createMultiTypePdf([
        {
          type: 'scanned',
          text: 'Will fail in OCR engine',
          simulateOcrFailure: true,
        },
      ]);

      const result = await extractor.extractDocument(failingScan);

      expect(result.totalPages).toBe(1);
      expect(result.extractionStrategy).toBe('failed');
      expect(result.failedPageCount).toBe(1);
      expect(result.pages[0]?.method).toBe('failed');
      expect(result.pages[0]?.error).toContain('OCR recognition failed');
      expect(result.warnings.some((w) => w.includes('OCR failure'))).toBe(true);
    });
  });
});
