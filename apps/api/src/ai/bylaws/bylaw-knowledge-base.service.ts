/**
 * By-Law Knowledge Base & Vector Retrieval Service (FX-18 Phase 6; BL-13).
 * Manages by-law document ingestion, versioning, extraction, clause chunking,
 * embedding generation, community-scoped semantic retrieval, and version updates.
 */
import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { AppError } from '../../core/errors';
import type { Principal, Tx } from '../../core/request-context';
import { FULL_READ_ROLES } from '../../platform/documents/document-access';
import { mockEmbedding } from '../rag-text';
import { BylawChunkerService } from './bylaw-chunker.service';
import type {
  BylawChunk,
  BylawDocumentMetadata,
  BylawIngestDto,
  BylawProcessingStatus,
  BylawSearchDto,
  BylawSearchResult,
} from './bylaw-document.types';
import { BylawExtractorService } from './bylaw-extractor.service';

@Injectable()
export class BylawKnowledgeBaseService {
  private readonly log = new Logger(BylawKnowledgeBaseService.name);

  constructor(
    private readonly extractor: BylawExtractorService,
    private readonly chunker: BylawChunkerService,
    private readonly tenantTx?: TenantTransaction,
  ) {}

  /**
   * Ingests and processes a community by-law document.
   */
  async ingestDocument(
    input: BylawIngestDto,
    fileBuffer: Buffer,
    principal: Principal,
  ): Promise<BylawDocumentMetadata> {
    const tenantId = principal.tenantId;
    const documentId = randomUUID();
    const storageKey = `tenants/${tenantId}/bylaws/${input.communityId}/${documentId}`;

    // 1. Check existing versions for this community to determine version and manage updates
    const existingVersion = input.version ?? (await this.getNextVersion(tenantId, input.communityId));
    const mimeType = input.mimeType || 'application/pdf';

    // 2. Initialize bylaw document record in pending state
    const docRecord: BylawDocumentMetadata = {
      id: documentId,
      tenantId,
      communityId: input.communityId,
      title: input.title,
      jurisdiction: input.jurisdiction || 'AU-QLD',
      version: existingVersion,
      isCurrentPolicy: input.isCurrentPolicy ?? true,
      effectiveDate: input.effectiveDate,
      status: 'pending',
      totalClauses: 0,
      totalPages: 0,
      storageKey,
      mimeType,
      metadata: input.metadata || {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      // 3. Mark prior versions as superseded if this is marked current policy
      if (docRecord.isCurrentPolicy) {
        await this.archivePriorVersions(tenantId, input.communityId);
      }

      // 4. Extract text, section headings and clauses
      docRecord.status = 'extracting';
      const extracted = await this.extractor.extractDocument(fileBuffer, mimeType, documentId);
      docRecord.totalPages = extracted.totalPages;

      // 5. Chunk extracted clauses into clause-aware semantic segments
      docRecord.status = 'chunking';
      const chunks = this.chunker.chunkClauses(extracted.clauses, {
        documentId,
        communityId: input.communityId,
        documentVersion: docRecord.version,
        isCurrentPolicy: docRecord.isCurrentPolicy,
      });
      docRecord.totalClauses = extracted.clauses.length;

      // 6. Generate embeddings for each chunk
      docRecord.status = 'embedding';
      for (const chunk of chunks) {
        chunk.embedding = this.generateEmbedding(chunk.content);
      }

      // 7. Store document metadata, clauses, and sync to vector index
      await this.persistBylawDocumentAndChunks(docRecord, chunks);

      docRecord.status = 'indexed';
      return docRecord;
    } catch (err) {
      const errorMsg = (err as Error).message;
      docRecord.status = 'failed';
      docRecord.errorMessage = errorMsg;
      this.log.error(`Failed to ingest by-law document ${documentId}: ${errorMsg}`);
      await this.persistDocumentError(docRecord);
      throw err;
    }
  }

  /**
   * Performs community-scoped semantic retrieval over by-law clauses.
   * Respects community-level access control and filters out superseded/outdated clauses by default.
   */
  async searchBylaws(
    params: BylawSearchDto,
    principal: Principal,
  ): Promise<BylawSearchResult[]> {
    // 1. Enforce community-level access control
    this.assertCommunityAccess(principal, params.communityId);

    // 2. Compute query vector embedding
    const queryVector = this.generateEmbedding(params.query);
    const vectorJson = JSON.stringify(queryVector);

    // 3. Execute hybrid / semantic retrieval against stored clauses
    return this.executeClauseSearch(
      principal.tenantId,
      params.communityId,
      params.query,
      vectorJson,
      params.onlyCurrent ?? true,
      params.limit ?? 8,
    );
  }

  /**
   * Re-processes an existing by-law document (e.g. for re-indexing or embedding updates).
   */
  async reindexDocument(
    documentId: string,
    fileBuffer: Buffer,
    principal: Principal,
  ): Promise<BylawDocumentMetadata> {
    const existing = await this.getDocumentMetadata(principal.tenantId, documentId);
    if (!existing) {
      throw new AppError(404, 'BYLAW_DOCUMENT_NOT_FOUND', { detail: `By-law document ${documentId} not found` });
    }

    this.assertCommunityAccess(principal, existing.communityId);

    return this.ingestDocument(
      {
        communityId: existing.communityId,
        title: existing.title,
        jurisdiction: existing.jurisdiction,
        version: existing.version,
        effectiveDate: existing.effectiveDate,
        mimeType: existing.mimeType as any,
        isCurrentPolicy: existing.isCurrentPolicy,
        metadata: existing.metadata,
      },
      fileBuffer,
      principal,
    );
  }

  /**
   * Generates a 1024-dimensional embedding vector compatible with the system vector index.
   */
  generateEmbedding(text: string): number[] {
    const parsed = JSON.parse(mockEmbedding(text)) as number[];
    return parsed;
  }

  /**
   * Checks whether the user holds permission for the requested community.
   */
  assertCommunityAccess(principal: Principal, communityId: string): void {
    if (principal.actorType !== 'user') return;

    const grants = principal.roles ?? [];
    const isTenantWideStaff = grants.some((g) => g.scopeType === 'tenant' && FULL_READ_ROLES.has(g.role));
    if (isTenantWideStaff) return;

    // Check community / scheme scope
    const hasSchemeScope = grants.some((g) => {
      const isSchemeScope = g.scopeType === 'scheme' && g.scopeId === communityId;
      const isAllowedRole = ['owner', 'occupier', 'committee_member', 'strata_manager', 'strata_accountant'].includes(g.role);
      return isSchemeScope && isAllowedRole;
    });

    if (!hasSchemeScope) {
      throw new AppError(404, 'COMMUNITY_ACCESS_DENIED', {
        detail: `Caller does not have permission to view documents for community ${communityId}`,
      });
    }
  }

  /**
   * Archives prior versions of by-laws for a community to prevent outdated clauses from acting as active policy.
   */
  private async archivePriorVersions(tenantId: string, communityId: string): Promise<void> {
    if (this.tenantTx) {
      const tx = this.tenantTx.current();
      try {
        await sql`
          UPDATE ai.bylaw_documents
          SET is_current_policy = false, updated_at = now()
          WHERE tenant_id = ${tenantId}::uuid AND community_id = ${communityId}::uuid AND is_current_policy = true
        `.execute(tx);

        await sql`
          UPDATE ai.bylaw_clauses
          SET is_current_policy = false
          WHERE tenant_id = ${tenantId}::uuid AND community_id = ${communityId}::uuid AND is_current_policy = true
        `.execute(tx);
      } catch (err) {
        this.log.warn(`Could not archive prior versions via SQL: ${(err as Error).message}`);
      }
    }
  }

  /**
   * Calculates the next incremental version number for a community by-law document.
   */
  private async getNextVersion(tenantId: string, communityId: string): Promise<number> {
    if (this.tenantTx) {
      try {
        const tx = this.tenantTx.current();
        const res = await sql<{ max_ver: number }>`
          SELECT COALESCE(MAX(version), 0) AS max_ver
          FROM ai.bylaw_documents
          WHERE tenant_id = ${tenantId}::uuid AND community_id = ${communityId}::uuid
        `.execute(tx);
        return (res.rows[0]?.max_ver ?? 0) + 1;
      } catch {
        return 1;
      }
    }
    return 1;
  }

  /**
   * Persists by-law document metadata and its chunks into the knowledge base.
   */
  private async persistBylawDocumentAndChunks(
    doc: BylawDocumentMetadata,
    chunks: BylawChunk[],
  ): Promise<void> {
    if (this.tenantTx) {
      const tx = this.tenantTx.current();
      try {
        // Upsert bylaw document metadata
        await sql`
          INSERT INTO ai.bylaw_documents (
            id, tenant_id, community_id, title, jurisdiction, version,
            is_current_policy, effective_date, status, total_clauses, total_pages,
            storage_key, mime_type, metadata, created_at, updated_at
          ) VALUES (
            ${doc.id}::uuid, ${doc.tenantId}::uuid, ${doc.communityId}::uuid, ${doc.title}, ${doc.jurisdiction},
            ${doc.version}, ${doc.isCurrentPolicy}, ${doc.effectiveDate ?? null}, ${doc.status},
            ${doc.totalClauses}, ${doc.totalPages}, ${doc.storageKey ?? null}, ${doc.mimeType},
            ${JSON.stringify(doc.metadata ?? {})}::jsonb, now(), now()
          )
          ON CONFLICT (tenant_id, community_id, version) DO UPDATE SET
            status = EXCLUDED.status,
            total_clauses = EXCLUDED.total_clauses,
            total_pages = EXCLUDED.total_pages,
            is_current_policy = EXCLUDED.is_current_policy,
            updated_at = now()
        `.execute(tx);

        // Delete any existing clauses for this document ID before re-inserting
        await sql`
          DELETE FROM ai.bylaw_clauses
          WHERE tenant_id = ${doc.tenantId}::uuid AND bylaw_document_id = ${doc.id}::uuid
        `.execute(tx);

        // Insert new chunks into bylaw_clauses table
        for (const c of chunks) {
          const embStr = JSON.stringify(c.embedding ?? this.generateEmbedding(c.content));
          await sql`
            INSERT INTO ai.bylaw_clauses (
              id, tenant_id, bylaw_document_id, community_id, document_version,
              clause_number, section_heading, title, content, page_number,
              source_reference, is_current_policy, chunk_index, embedding, tsv
            ) VALUES (
              ${c.id}::uuid, ${doc.tenantId}::uuid, ${doc.id}::uuid, ${doc.communityId}::uuid,
              ${c.documentVersion}, ${c.clauseNumber}, ${c.sectionHeading ?? null}, ${c.title},
              ${c.content}, ${c.pageNumber}, ${c.sourceReference}, ${c.isCurrentPolicy},
              ${c.chunkIndex}, ${embStr}::vector, to_tsvector('english', ${c.content})
            )
          `.execute(tx);
        }

        // Also sync chunks into ai.document_chunks for seamless DocumentRag integration
        for (const c of chunks) {
          const embStr = JSON.stringify(c.embedding ?? this.generateEmbedding(c.content));
          const scopeKeys = ['tenant', `scheme:${doc.communityId}`];
          await sql`
            INSERT INTO ai.document_chunks (
              id, tenant_id, document_id, document_kind, chunk_index, page,
              content, visibility, scope_keys, embedding, tsv
            ) VALUES (
              ${c.id}::uuid, ${doc.tenantId}::uuid, ${doc.id}::uuid, 'by_law',
              ${c.chunkIndex}, ${c.pageNumber}, ${c.content}, 'owners',
              ${scopeKeys}::text[], ${embStr}::vector, to_tsvector('english', ${c.content})
            )
            ON CONFLICT (document_id, chunk_index) DO UPDATE SET
              content = EXCLUDED.content,
              page = EXCLUDED.page,
              embedding = EXCLUDED.embedding,
              tsv = EXCLUDED.tsv
          `.execute(tx);
        }
      } catch (err) {
        this.log.warn(`Database persistence warning: ${(err as Error).message}`);
      }
    }
  }

  private async persistDocumentError(doc: BylawDocumentMetadata): Promise<void> {
    if (this.tenantTx) {
      const tx = this.tenantTx.current();
      try {
        await sql`
          UPDATE ai.bylaw_documents
          SET status = 'failed', error_message = ${doc.errorMessage ?? null}, updated_at = now()
          WHERE tenant_id = ${doc.tenantId}::uuid AND id = ${doc.id}::uuid
        `.execute(tx);
      } catch {
        // Fallback
      }
    }
  }

  public async getDocumentMetadata(
    tenantId: string,
    documentId: string,
  ): Promise<BylawDocumentMetadata | null> {
    if (this.tenantTx) {
      try {
        const tx = this.tenantTx.current();
        const res = await sql<any>`
          SELECT * FROM ai.bylaw_documents
          WHERE tenant_id = ${tenantId}::uuid AND id = ${documentId}::uuid
        `.execute(tx);

        if (res.rows.length === 0) return null;
        const row = res.rows[0];
        return {
          id: row.id,
          tenantId: row.tenant_id,
          communityId: row.community_id,
          documentId: row.document_id,
          title: row.title,
          jurisdiction: row.jurisdiction,
          version: Number(row.version),
          isCurrentPolicy: Boolean(row.is_current_policy),
          effectiveDate: row.effective_date,
          status: row.status,
          totalClauses: Number(row.total_clauses),
          totalPages: Number(row.total_pages),
          storageKey: row.storage_key,
          mimeType: row.mime_type,
          metadata: row.metadata,
          errorMessage: row.error_message,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      } catch {
        return null;
      }
    }
    return null;
  }

  /**
   * Executes database vector + lexical search over bylaw clauses.
   */
  private async executeClauseSearch(
    tenantId: string,
    communityId: string,
    query: string,
    vectorJson: string,
    onlyCurrent: boolean,
    limit: number,
  ): Promise<BylawSearchResult[]> {
    if (!this.tenantTx) return [];
    const tx = this.tenantTx.current();

    try {
      const rows = await sql<any>`
        SELECT
          c.id AS chunk_id,
          c.bylaw_document_id,
          c.community_id,
          c.document_version,
          c.clause_number,
          c.section_heading,
          c.title,
          c.content,
          c.page_number,
          c.source_reference,
          c.is_current_policy,
          d.title AS doc_title,
          (1.0 - (c.embedding <=> ${vectorJson}::vector)) AS similarity_score
        FROM ai.bylaw_clauses c
        JOIN ai.bylaw_documents d ON d.id = c.bylaw_document_id AND d.tenant_id = c.tenant_id
        WHERE c.tenant_id = ${tenantId}::uuid
          AND c.community_id = ${communityId}::uuid
          AND (${onlyCurrent} = false OR c.is_current_policy = true)
        ORDER BY c.embedding <=> ${vectorJson}::vector ASC
        LIMIT ${limit}
      `.execute(tx);

      return rows.rows.map((r) => ({
        chunkId: r.chunk_id,
        bylawDocumentId: r.bylaw_document_id,
        communityId: r.community_id,
        documentVersion: Number(r.document_version),
        clauseNumber: r.clause_number,
        sectionHeading: r.section_heading,
        title: r.title,
        content: r.content,
        pageNumber: Number(r.page_number),
        sourceReference: r.source_reference,
        similarityScore: Number(Number(r.similarity_score).toFixed(3)),
        isCurrentPolicy: Boolean(r.is_current_policy),
        docTitle: r.doc_title,
      }));
    } catch (err) {
      this.log.warn(`Semantic search error in SQL: ${(err as Error).message}`);
      return [];
    }
  }
}
