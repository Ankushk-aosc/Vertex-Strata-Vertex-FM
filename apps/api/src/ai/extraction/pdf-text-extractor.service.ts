/**
 * PDF Text Extractor & Multi-page Hybrid Extraction Pipeline (FX-12 Phase 4).
 * Combines digital text-layer extraction with page-level OCR fallback.
 * Supports:
 * - Multi-page text extraction with page boundary preservation.
 * - Empty text detection & automated scanned page classification.
 * - Mixed documents (text-based pages + scanned receipt/attachment pages).
 * - Corrupted document and OCR failure error handling.
 */
import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../core/errors';
import { validatePdfStructure } from './invoice-extraction.schema';
import { OcrService } from './ocr.service';

export const MIN_USABLE_TEXT_CHARS_PER_PAGE = 30;

export type PageExtractionMethod = 'text_layer' | 'ocr' | 'failed';

export interface PageExtractionResult {
  pageNumber: number;
  method: PageExtractionMethod;
  hasTextLayer: boolean;
  text: string;
  characterCount: number;
  wordCount: number;
  confidence: number;
  isScanned: boolean;
  warnings: string[];
  scanQuality?: 'high' | 'medium' | 'low';
  error?: string;
}

export interface DocumentExtractionResult {
  totalPages: number;
  combinedText: string;
  pages: PageExtractionResult[];
  extractionStrategy: 'digital_text' | 'ocr' | 'mixed' | 'failed';
  textLayerPageCount: number;
  scannedPageCount: number;
  failedPageCount: number;
  overallConfidence: number;
  warnings: string[];
}

@Injectable()
export class PdfTextExtractorService {
  private readonly log = new Logger(PdfTextExtractorService.name);

  constructor(private readonly ocrService: OcrService) {}

  /**
   * Extracts text across all pages of a PDF document using hybrid text-layer + OCR strategy.
   */
  async extractDocument(pdfBytes: Buffer): Promise<DocumentExtractionResult> {
    // 1. Initial sanity and structural validation
    if (!pdfBytes || pdfBytes.length === 0) {
      throw new AppError(422, 'EMPTY_FILE', { detail: 'The PDF file is empty (0 bytes)' });
    }

    const structureCheck = validatePdfStructure(pdfBytes);
    if (!structureCheck.ok) {
      throw new AppError(422, 'CORRUPTED_PDF', { detail: structureCheck.reason });
    }

    // 2. Open PDF with pdfjs-dist
    let loadingTask: any;
    let pdf: any;

    try {
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      loadingTask = getDocument({
        data: Uint8Array.from(pdfBytes),
        isEvalSupported: false,
        useSystemFonts: true,
      });
      pdf = await loadingTask.promise;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new AppError(422, 'CORRUPTED_PDF', {
        detail: `The PDF document is corrupted and cannot be parsed: ${msg}`,
      });
    }

    const totalPages = pdf.numPages;
    if (totalPages === 0) {
      await loadingTask.destroy();
      throw new AppError(422, 'EMPTY_PDF', { detail: 'The PDF document contains 0 pages' });
    }

    const pageResults: PageExtractionResult[] = [];
    const documentWarnings: string[] = [];

    try {
      // 3. Process each page sequentially
      for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
        let sheet: any = null;
        try {
          sheet = await pdf.getPage(pageNumber);

          // Attempt digital text layer extraction first
          const textContent = await sheet.getTextContent();
          const digitalText = (textContent?.items || [])
            .map((item: any) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
            .join('')
            .trim();

          const hasUsableText = digitalText.length >= MIN_USABLE_TEXT_CHARS_PER_PAGE;

          if (hasUsableText) {
            // Digital text layer is present and usable
            const words = digitalText.split(/\s+/).filter(Boolean);
            pageResults.push({
              pageNumber,
              method: 'text_layer',
              hasTextLayer: true,
              isScanned: false,
              text: digitalText,
              characterCount: digitalText.length,
              wordCount: words.length,
              confidence: 1.0,
              warnings: [],
            });
          } else {
            // No usable digital text layer -> attempt OCR on this page
            try {
              const pageImage = await this.ocrService.convertPageToImage(sheet, pdfBytes, pageNumber);
              const ocrResult = await this.ocrService.processPage(pageImage);

              if (ocrResult.warnings.length > 0) {
                documentWarnings.push(...ocrResult.warnings);
              }

              if (ocrResult.characterCount > 0) {
                pageResults.push({
                  pageNumber,
                  method: 'ocr',
                  hasTextLayer: false,
                  isScanned: true,
                  text: ocrResult.text,
                  characterCount: ocrResult.characterCount,
                  wordCount: ocrResult.wordCount,
                  confidence: ocrResult.confidence,
                  scanQuality: ocrResult.quality,
                  warnings: ocrResult.warnings,
                });
              } else {
                // Scanned image produced 0 characters (blank page or unreadable)
                pageResults.push({
                  pageNumber,
                  method: 'failed',
                  hasTextLayer: false,
                  isScanned: true,
                  text: '',
                  characterCount: 0,
                  wordCount: 0,
                  confidence: 0,
                  warnings: [`Page ${pageNumber}: Empty page with no text layer or recognizable scan text.`],
                  error: 'Empty page content',
                });
                documentWarnings.push(`Page ${pageNumber}: No usable text could be extracted.`);
              }
            } catch (ocrErr: unknown) {
              const ocrMsg = ocrErr instanceof Error ? ocrErr.message : String(ocrErr);
              this.log.warn(`OCR failure on page ${pageNumber}: ${ocrMsg}`);
              pageResults.push({
                pageNumber,
                method: 'failed',
                hasTextLayer: false,
                isScanned: true,
                text: '',
                characterCount: 0,
                wordCount: 0,
                confidence: 0,
                warnings: [`Page ${pageNumber}: OCR failed — ${ocrMsg}`],
                error: ocrMsg,
              });
              documentWarnings.push(`Page ${pageNumber}: OCR failure (${ocrMsg})`);
            }
          }
        } finally {
          if (sheet) {
            sheet.cleanup();
          }
        }
      }
    } finally {
      await loadingTask.destroy();
    }

    // 4. Determine overall extraction strategy and confidence
    const textLayerPages = pageResults.filter((p) => p.method === 'text_layer');
    const ocrPages = pageResults.filter((p) => p.method === 'ocr');
    const failedPages = pageResults.filter((p) => p.method === 'failed');

    let extractionStrategy: 'digital_text' | 'ocr' | 'mixed' | 'failed' = 'digital_text';

    if (failedPages.length === totalPages) {
      extractionStrategy = 'failed';
    } else if (textLayerPages.length > 0 && ocrPages.length > 0) {
      extractionStrategy = 'mixed';
    } else if (ocrPages.length > 0) {
      extractionStrategy = 'ocr';
    } else {
      extractionStrategy = 'digital_text';
    }

    // Calculate weighted overall confidence
    const successfulPages = pageResults.filter((p) => p.method !== 'failed');
    const overallConfidence =
      successfulPages.length > 0
        ? Number(
            (
              successfulPages.reduce((acc, p) => acc + p.confidence, 0) /
              successfulPages.length
            ).toFixed(2),
          )
        : 0;

    // 5. Build combined document text with page boundary markers
    const combinedText = pageResults
      .map(
        (p) =>
          `--- PAGE ${p.pageNumber} [${p.method.toUpperCase()}${
            p.scanQuality ? ` Quality: ${p.scanQuality}` : ''
          }] ---\n${p.text}`,
      )
      .join('\n\n')
      .trim();

    return {
      totalPages,
      combinedText,
      pages: pageResults,
      extractionStrategy,
      textLayerPageCount: textLayerPages.length,
      scannedPageCount: ocrPages.length,
      failedPageCount: failedPages.length,
      overallConfidence,
      warnings: documentWarnings,
    };
  }
}
