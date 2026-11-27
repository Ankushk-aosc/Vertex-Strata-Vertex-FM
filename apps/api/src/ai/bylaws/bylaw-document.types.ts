/**
 * By-Law Document Processing & Knowledge Base Types (FX-18 Phase 6; BL-13).
 */
import { z } from 'zod';

export type BylawProcessingStatus =
  | 'pending'
  | 'extracting'
  | 'chunking'
  | 'embedding'
  | 'indexed'
  | 'failed';

export const SUPPORTED_BYLAW_MIMES = [
  'application/pdf',
  'text/plain',
  'text/markdown',
] as const;

export type SupportedBylawMime = (typeof SUPPORTED_BYLAW_MIMES)[number];

export interface BylawDocumentMetadata {
  id: string;
  tenantId: string;
  communityId: string;
  documentId?: string;
  title: string;
  jurisdiction: string;
  version: number;
  isCurrentPolicy: boolean;
  effectiveDate?: string;
  status: BylawProcessingStatus;
  totalClauses: number;
  totalPages: number;
  storageKey?: string;
  mimeType: string;
  metadata?: Record<string, unknown>;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BylawClause {
  id?: string;
  clauseNumber: string;         // e.g. "1.1", "By-law 14", "Clause 4.2"
  sectionHeading?: string;      // e.g. "PART 1: MANAGEMENT OF THE SCHEME"
  title: string;                // e.g. "Keeping of Animals", "Noise & Nuisance"
  content: string;              // Full text of the clause and subclauses
  pageNumber: number;           // 1-indexed document page
  sourceReference: string;      // e.g. "doc:<doc_id>:p7:c14"
  isCurrentPolicy?: boolean;
}

export interface BylawSection {
  heading: string;
  pageNumber: number;
  clauses: BylawClause[];
}

export interface BylawChunk {
  id: string;
  documentId: string;
  communityId: string;
  documentVersion: number;
  sectionHeading?: string;
  clauseNumber: string;
  pageNumber: number;
  title: string;
  content: string;
  sourceReference: string;
  chunkIndex: number;
  isCurrentPolicy: boolean;
  embedding?: number[];
  tokenCount?: number;
}

export interface BylawSearchResult {
  chunkId: string;
  bylawDocumentId: string;
  communityId: string;
  documentVersion: number;
  clauseNumber: string;
  sectionHeading?: string;
  title: string;
  content: string;
  pageNumber: number;
  sourceReference: string;
  similarityScore: number;
  isCurrentPolicy: boolean;
  docTitle?: string;
}

export const bylawIngestSchema = z.object({
  communityId: z.string().min(1),
  title: z.string().min(1).max(255),
  jurisdiction: z.string().default('AU-QLD'),
  version: z.number().int().positive().optional(),
  effectiveDate: z.string().optional(),
  mimeType: z.enum(SUPPORTED_BYLAW_MIMES).default('application/pdf'),
  isCurrentPolicy: z.boolean().default(true),
  metadata: z.record(z.unknown()).optional(),
});

export type BylawIngestDto = z.input<typeof bylawIngestSchema>;

export const bylawSearchSchema = z.object({
  communityId: z.string().min(1),
  query: z.string().trim().min(1).max(4000),
  onlyCurrent: z.boolean().default(true),
  limit: z.number().int().min(1).max(25).default(8),
});

export type BylawSearchDto = z.input<typeof bylawSearchSchema>;
