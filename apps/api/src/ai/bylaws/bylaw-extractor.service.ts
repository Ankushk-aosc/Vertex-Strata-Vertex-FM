/**
 * By-Law Extractor Service (FX-18 Phase 6; BL-13).
 * Extracts structured by-law text from PDFs, text files, and scanned documents,
 * preserving section headings, clause numbers, titles, subclauses, and page references.
 */
import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../core/errors';
import { PdfTextExtractorService } from '../extraction/pdf-text-extractor.service';
import type { BylawClause, BylawSection, SupportedBylawMime } from './bylaw-document.types';

export interface ExtractedBylawDocument {
  totalPages: number;
  sections: BylawSection[];
  clauses: BylawClause[];
  rawPages: Array<{ pageNumber: number; text: string }>;
}

@Injectable()
export class BylawExtractorService {
  private readonly log = new Logger(BylawExtractorService.name);

  constructor(private readonly pdfExtractor?: PdfTextExtractorService) {}

  /**
   * Extracts pages, section headings, and clauses from a by-law document buffer.
   */
  async extractDocument(
    bytes: Buffer,
    mimeType: SupportedBylawMime,
    documentId: string,
  ): Promise<ExtractedBylawDocument> {
    if (!bytes || bytes.length === 0) {
      throw new AppError(422, 'EMPTY_FILE', { detail: 'Document buffer is empty' });
    }

    let rawPages: Array<{ pageNumber: number; text: string }> = [];

    if (mimeType === 'application/pdf') {
      rawPages = await this.extractPdfPages(bytes);
    } else {
      rawPages = this.extractTextPages(bytes.toString('utf-8'));
    }

    if (rawPages.length === 0) {
      throw new AppError(422, 'EMPTY_DOCUMENT', { detail: 'No readable text content extracted from document' });
    }

    // Parse clauses and section headings across pages
    const { sections, clauses } = this.parseClausesAndHeadings(rawPages, documentId);

    return {
      totalPages: rawPages.length,
      sections,
      clauses,
      rawPages,
    };
  }

  /**
   * Extracts pages from PDF with fallback to OCR extractor for scanned/empty pages.
   */
  private async extractPdfPages(bytes: Buffer): Promise<Array<{ pageNumber: number; text: string }>> {
    try {
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const loading = getDocument({
        data: Uint8Array.from(bytes),
        isEvalSupported: false,
        useSystemFonts: true,
      });

      const pdf = await loading.promise;
      const pages: Array<{ pageNumber: number; text: string }> = [];

      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const sheet = await pdf.getPage(pageNum);
        const textContent = await sheet.getTextContent();
        const text = textContent.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
          .join('')
          .trim();
        sheet.cleanup();

        // If page has virtually no digital text and OCR extractor is available, attempt OCR fallback
        if (text.length < 30 && this.pdfExtractor) {
          try {
            const pageDoc = await this.pdfExtractor.extractDocument(bytes);
            const ocrPage = pageDoc.pages.find((p) => p.pageNumber === pageNum);
            if (ocrPage && ocrPage.text.length > text.length) {
              pages.push({ pageNumber: pageNum, text: ocrPage.text.trim() });
              continue;
            }
          } catch (ocrErr) {
            this.log.warn(`OCR fallback failed for page ${pageNum}: ${(ocrErr as Error).message}`);
          }
        }

        pages.push({ pageNumber: pageNum, text });
      }

      await loading.destroy();
      return pages;
    } catch (err) {
      // If pdfjs fails completely and we have pdfExtractor, fallback to entire document OCR
      if (this.pdfExtractor) {
        const ocrDoc = await this.pdfExtractor.extractDocument(bytes);
        return ocrDoc.pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text }));
      }
      throw new AppError(422, 'CORRUPTED_PDF', { detail: `Could not parse PDF: ${(err as Error).message}` });
    }
  }

  /**
   * Splits plain text / markdown into synthetic pages if form feed or markers exist.
   */
  private extractTextPages(content: string): Array<{ pageNumber: number; text: string }> {
    // Check for explicit page separators (\f or --- Page X ---)
    if (content.includes('\f')) {
      const sheets = content.split('\f').filter((s) => s.trim().length > 0);
      return sheets.map((text, i) => ({ pageNumber: i + 1, text: text.trim() }));
    }

    const pageMarkerRegex = /(?:^|\n)(?:-{3,}|={3,})\s*Page\s+(\d+)\s*(?:-{3,}|={3,})/i;
    if (pageMarkerRegex.test(content)) {
      const parts = content.split(/(?:^|\n)(?:-{3,}|={3,})\s*Page\s+\d+\s*(?:-{3,}|={3,})/i);
      return parts
        .filter((s) => s.trim().length > 0)
        .map((text, i) => ({ pageNumber: i + 1, text: text.trim() }));
    }

    // Default: split long text into ~2500 character chunks as synthetic pages
    if (content.length > 3000) {
      const pages: Array<{ pageNumber: number; text: string }> = [];
      const paragraphs = content.split(/\n\s*\n/);
      let currentPageText = '';
      let pageNum = 1;

      for (const p of paragraphs) {
        if ((currentPageText + '\n\n' + p).length > 2500 && currentPageText.length > 0) {
          pages.push({ pageNumber: pageNum++, text: currentPageText.trim() });
          currentPageText = p;
        } else {
          currentPageText += (currentPageText ? '\n\n' : '') + p;
        }
      }
      if (currentPageText.trim()) {
        pages.push({ pageNumber: pageNum, text: currentPageText.trim() });
      }
      return pages;
    }

    return [{ pageNumber: 1, text: content.trim() }];
  }

  /**
   * Parses by-law clauses and section headings across extracted pages.
   */
  private parseClausesAndHeadings(
    pages: Array<{ pageNumber: number; text: string }>,
    documentId: string,
  ): { sections: BylawSection[]; clauses: BylawClause[] } {
    const sections: BylawSection[] = [];
    const clauses: BylawClause[] = [];

    // Regex patterns for section headings:
    // e.g. "PART 1: MANAGEMENT OF THE SCHEME", "DIVISION 2 - USE OF LOTS", "SCHEDULE A - BY-LAWS"
    const sectionHeadingRegex = /^(?:PART|DIVISION|SCHEDULE|SECTION|CHAPTER)\s+[A-Z0-9]+[:\s\-–]+([^\n\r]+)$/im;

    // Regex patterns for clause headers:
    // 1. "By-law 14: Keeping of Animals" or "By-law 14 - Pets" or "By-Law 14. Noise"
    // 2. "Clause 4.2: Minor Renovations"
    // 3. "14. Keeping of Animals" or "1. Noise"
    // 4. "Rule 5: Common Property"
    const clauseRegex = /^(?:(?:By[- ]?law|Clause|Rule)\s+([A-Z0-9.\-]+)[.:\s\-–]+([^\n\r]+)|(\d{1,3}(?:\.\d{1,3})?)[.)\s\-–]+([A-Z][^\n\r]{2,80}))/im;

    let currentSectionHeading = 'General Provisions';
    let currentSection: BylawSection = {
      heading: currentSectionHeading,
      pageNumber: 1,
      clauses: [],
    };
    sections.push(currentSection);

    for (const page of pages) {
      const lines = page.text.split(/\r?\n/);
      let currentClause: BylawClause | null = null;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!.trim();
        if (!line) continue;

        // Check for section heading
        const sectionMatch = line.match(sectionHeadingRegex);
        if (sectionMatch) {
          currentSectionHeading = line;
          currentSection = {
            heading: currentSectionHeading,
            pageNumber: page.pageNumber,
            clauses: [],
          };
          sections.push(currentSection);
          continue;
        }

        // Check for clause header
        const clauseMatch = line.match(clauseRegex);
        if (clauseMatch) {
          // If we had a previous clause being built, finalize it
          if (currentClause) {
            clauses.push(currentClause);
            currentSection.clauses.push(currentClause);
          }

          const clauseNum = clauseMatch[1] || clauseMatch[3] || String(clauses.length + 1);
          const rawTitle = (clauseMatch[2] || clauseMatch[4] || 'General Policy').trim();
          const cleanClauseNum = clauseNum.replace(/[.:]+$/, '');

          currentClause = {
            clauseNumber: cleanClauseNum,
            sectionHeading: currentSectionHeading,
            title: rawTitle,
            content: line,
            pageNumber: page.pageNumber,
            sourceReference: `doc:${documentId}:p${page.pageNumber}:c${cleanClauseNum}`,
          };
        } else if (currentClause) {
          // Append line to active clause
          currentClause.content += '\n' + line;
        } else {
          // Content before first recognized clause header
          // If substantial, treat as introductory or preamble clause
          if (line.length > 20 && !line.startsWith('---') && !line.match(/^Page\s+\d+/i)) {
            currentClause = {
              clauseNumber: 'Preamble',
              sectionHeading: currentSectionHeading,
              title: 'Introduction and Preamble',
              content: line,
              pageNumber: page.pageNumber,
              sourceReference: `doc:${documentId}:p${page.pageNumber}:cPreamble`,
            };
          }
        }
      }

      // Finalize last clause of the page
      if (currentClause) {
        clauses.push(currentClause);
        currentSection.clauses.push(currentClause);
      }
    }

    // Fallback: If no structured clauses were identified by regex, construct clauses from paragraphs
    if (clauses.length === 0) {
      for (const page of pages) {
        const paragraphs = page.text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 20);
        paragraphs.forEach((p, idx) => {
          const num = `${page.pageNumber}.${idx + 1}`;
          const firstLine = p.split('\n')[0]!.slice(0, 60);
          const c: BylawClause = {
            clauseNumber: num,
            sectionHeading: 'Standard By-laws',
            title: firstLine,
            content: p,
            pageNumber: page.pageNumber,
            sourceReference: `doc:${documentId}:p${page.pageNumber}:c${num}`,
          };
          clauses.push(c);
        });
      }
    }

    return { sections, clauses };
  }
}
