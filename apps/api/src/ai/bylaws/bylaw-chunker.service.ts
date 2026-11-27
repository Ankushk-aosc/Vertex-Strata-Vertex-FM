/**
 * By-Law Chunker Service (FX-18 Phase 6; BL-13).
 * Splits extracted by-laws into clause-aware chunks preserving legal semantics,
 * section headings, clause numbers, page numbers, and source references.
 */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { BylawChunk, BylawClause } from './bylaw-document.types';

export const MAX_CHUNK_CHARS = 1200;
export const CHUNK_OVERLAP_CHARS = 100;

@Injectable()
export class BylawChunkerService {
  /**
   * Chunks a list of extracted by-law clauses, keeping clause boundaries intact wherever possible.
   */
  chunkClauses(
    clauses: BylawClause[],
    options: {
      documentId: string;
      communityId: string;
      documentVersion: number;
      isCurrentPolicy?: boolean;
    },
  ): BylawChunk[] {
    const chunks: BylawChunk[] = [];
    let chunkIndex = 0;

    for (const clause of clauses) {
      const clauseChunks = this.chunkSingleClause(clause, options, chunkIndex);
      chunks.push(...clauseChunks);
      chunkIndex += clauseChunks.length;
    }

    return chunks;
  }

  /**
   * Chunks a single by-law clause, splitting on subclause boundaries if necessary.
   */
  private chunkSingleClause(
    clause: BylawClause,
    options: {
      documentId: string;
      communityId: string;
      documentVersion: number;
      isCurrentPolicy?: boolean;
    },
    startChunkIndex: number,
  ): BylawChunk[] {
    const headerPrefix = `[By-law ${clause.clauseNumber}: ${clause.title} | ${clause.sectionHeading ?? 'Policy'} | Page ${clause.pageNumber}]\n`;
    const fullText = clause.content.trim();

    // If the entire clause with prefix fits comfortably, keep it as a single chunk
    if ((headerPrefix + fullText).length <= MAX_CHUNK_CHARS) {
      return [
        {
          id: randomUUID(),
          documentId: options.documentId,
          communityId: options.communityId,
          documentVersion: options.documentVersion,
          sectionHeading: clause.sectionHeading,
          clauseNumber: clause.clauseNumber,
          pageNumber: clause.pageNumber,
          title: clause.title,
          content: `${headerPrefix}${fullText}`,
          sourceReference: clause.sourceReference,
          chunkIndex: startChunkIndex,
          isCurrentPolicy: options.isCurrentPolicy ?? true,
          tokenCount: this.estimateTokenCount(`${headerPrefix}${fullText}`),
        },
      ];
    }

    // Otherwise, split on subclauses or paragraph boundaries (e.g. (1), (2), (a), (b))
    const parts = this.splitClauseContent(fullText);
    const result: BylawChunk[] = [];
    let currentPartText = '';
    let partIdx = 0;

    for (const part of parts) {
      if ((headerPrefix + currentPartText + '\n' + part).length > MAX_CHUNK_CHARS && currentPartText.length > 0) {
        result.push({
          id: randomUUID(),
          documentId: options.documentId,
          communityId: options.communityId,
          documentVersion: options.documentVersion,
          sectionHeading: clause.sectionHeading,
          clauseNumber: clause.clauseNumber,
          pageNumber: clause.pageNumber,
          title: clause.title,
          content: `${headerPrefix}${currentPartText.trim()}`,
          sourceReference: `${clause.sourceReference}${partIdx > 0 ? `.${partIdx}` : ''}`,
          chunkIndex: startChunkIndex + partIdx,
          isCurrentPolicy: options.isCurrentPolicy ?? true,
          tokenCount: this.estimateTokenCount(`${headerPrefix}${currentPartText.trim()}`),
        });
        partIdx++;
        currentPartText = part;
      } else {
        currentPartText = currentPartText ? `${currentPartText}\n${part}` : part;
      }
    }

    if (currentPartText.trim().length > 0) {
      result.push({
        id: randomUUID(),
        documentId: options.documentId,
        communityId: options.communityId,
        documentVersion: options.documentVersion,
        sectionHeading: clause.sectionHeading,
        clauseNumber: clause.clauseNumber,
        pageNumber: clause.pageNumber,
        title: clause.title,
        content: `${headerPrefix}${currentPartText.trim()}`,
        sourceReference: `${clause.sourceReference}${partIdx > 0 ? `.${partIdx}` : ''}`,
        chunkIndex: startChunkIndex + partIdx,
        isCurrentPolicy: options.isCurrentPolicy ?? true,
        tokenCount: this.estimateTokenCount(`${headerPrefix}${currentPartText.trim()}`),
      });
    }

    return result;
  }

  /**
   * Splits a long clause into subclause sections without breaking sentences mid-way.
   */
  private splitClauseContent(text: string): string[] {
    // Check if subclauses (1), (2) or (a), (b) exist
    const subclauseRegex = /(?:^|\n)(?=(?:\(\d+\)|\([a-z]\)|\d+\.|\b[a-z]\))\s+)/i;
    const splitParts = text.split(subclauseRegex).map((p) => p.trim()).filter((p) => p.length > 0);

    if (splitParts.length > 1) {
      return splitParts;
    }

    // Fallback: split on paragraph boundaries
    const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 0);
    if (paragraphs.length > 1) {
      return paragraphs;
    }

    // Fallback: sentence boundary chunking
    const sentences = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [text];
    return sentences.map((s) => s.trim()).filter((s) => s.length > 0);
  }

  private estimateTokenCount(text: string): number {
    return Math.ceil(text.length / 4);
  }
}
