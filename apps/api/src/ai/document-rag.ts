import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import { can } from '../auth/rbac/rbac';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import type { Principal, Tx } from '../core/request-context';
import { IdempotentConsumer } from '../events/consumer';
import type { EventEnvelope } from '../events/relay';
import { DocumentAccess, FULL_READ_ROLES } from '../platform/documents/document-access';
import { MAX_UPLOAD_BYTES } from '../platform/documents/file-type';
import { ObjectStorage } from '../platform/documents/object-storage';
import { RAG_KINDS, type Source, chunkPage, extractPdfPages, hasInstructionOverride, mockEmbedding } from './rag-text';

export const searchDocumentsArgs = z.object({
  query: z.string().trim().min(1).max(4000),
  kinds: z.array(z.enum(RAG_KINDS)).optional(),
  schemeId: z.string().uuid().optional(),
  propertyId: z.string().uuid().optional(),
}).strict();

@Injectable()
export class DocumentRag {
  readonly enabled: boolean;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.enabled = config.NODE_ENV !== 'production' && config.EMBEDDING_PROVIDER === 'mock' && config.EMBEDDING_DIM === 1024;
  }

  canSearch(principal: Principal) {
    return principal.actorType === 'user' && can(principal, 'ai.assistant.use').allowed &&
      this.documentGrants(principal).length > 0;
  }

  private documentGrants(principal: Principal) {
    // The existing DocumentAccess authorizes all tenant documents for these staff roles.
    // RAG additionally requires a document.read grant covering the linked entity.
    return (principal.roles ?? []).filter((grant) =>
      FULL_READ_ROLES.has(grant.role) && can({ ...principal, roles: [grant] }, 'document.read').allowed);
  }

  async ownerByLaws(tx: Tx, principal: Principal, question: string, schemeId?: string) {
    const access = new DocumentAccess(tx, principal);
    const schemeKey = schemeId ? `scheme:${schemeId}` : null;
    const terms = question.replace(/\b(?:allowed|allow|permitted|permission|rules?|regarding|about|scheme|by-laws?)\b/gi, ' ');
    const matches = await sql<Source>`
      WITH query AS (
        SELECT to_tsquery('english', string_agg(quote_literal(term), ' | ')) AS terms
        FROM unnest(tsvector_to_array(to_tsvector('english', ${terms}))) AS words(term)
      )
      SELECT c.id AS chunk_id, c.document_id, c.page, c.content, d.title
      FROM ai.document_chunks c
      JOIN platform.documents d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
      CROSS JOIN query
      WHERE d.tenant_id = ${principal.tenantId}::uuid AND d.deleted_at IS NULL
        AND d.scan_status = 'clean' AND d.kind = 'by_law' AND c.document_kind = 'by_law'
        AND d.visibility = 'owners' AND c.visibility = d.visibility AND c.page IS NOT NULL
        AND c.tsv @@ query.terms
        AND (${schemeKey}::text IS NULL OR ${schemeKey} = ANY(ai.document_scope_keys(d.tenant_id, d.id)))
      ORDER BY ts_rank(c.tsv, query.terms) DESC, c.document_id, c.page, c.chunk_index
    `.execute(tx);
    const authorized = new Map<string, boolean>();
    const excerpts: Array<{ documentId: string; title: string; page: number; excerpt: string }> = [];
    const pages = new Set<string>();
    for (const source of matches.rows) {
      const key = `${source.document_id}:${source.page}`;
      if (pages.has(key) || hasInstructionOverride([source])) continue;
      if (!authorized.has(source.document_id)) {
        authorized.set(source.document_id, await access.canRead({
          id: source.document_id, visibility: 'owners', scan_status: 'clean',
        }));
      }
      if (!authorized.get(source.document_id)) continue;
      excerpts.push({ documentId: source.document_id, title: source.title, page: source.page, excerpt: source.content });
      pages.add(key);
      if (excerpts.length === 3) break;
    }
    return excerpts;
  }

  async search(tx: Tx, principal: Principal, args: z.infer<typeof searchDocumentsArgs>): Promise<Source[]> {
    if (!this.enabled || !this.canSearch(principal)) return [];
    const grants = this.documentGrants(principal);
    const tenantWide = grants.some((grant) => grant.scopeType === 'tenant');
    const scopeKeys = grants.filter((grant) => grant.scopeId).map((grant) => `${grant.scopeType}:${grant.scopeId}`);
    const requested = [
      ...(args.schemeId ? [`scheme:${args.schemeId}`] : []),
      ...(args.propertyId ? [`property:${args.propertyId}`] : []),
    ];
    const vector = mockEmbedding(args.query);
    await sql`SET LOCAL hnsw.ef_search = 80`.execute(tx);
    await sql`SET LOCAL hnsw.iterative_scan = strict_order`.execute(tx);
    // BM25 uses term positions from tsvector and statistics from authorized chunks only (k1 = 1.2, b = 0.75).
    const result = await sql<Source>`
      WITH allowed AS MATERIALIZED (
        SELECT c.id, c.document_id, c.page, c.content, c.embedding, c.tsv, d.title
        FROM ai.document_chunks c
        JOIN platform.documents d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
        CROSS JOIN LATERAL (SELECT ai.document_scope_keys(d.tenant_id, d.id) AS keys) live
        WHERE c.tenant_id = ${principal.tenantId}::uuid AND d.deleted_at IS NULL AND d.scan_status = 'clean'
          AND c.page IS NOT NULL AND d.kind = c.document_kind AND c.document_kind = ANY(${args.kinds ?? [...RAG_KINDS]}::text[])
          AND c.visibility = d.visibility
          AND (${tenantWide} OR (c.scope_keys && ${scopeKeys}::text[] AND live.keys && ${scopeKeys}::text[]))
          AND ${requested}::text[] <@ live.keys
      ), query_terms AS (
        SELECT unnest(tsvector_to_array(to_tsvector('english', ${args.query}))) AS term
      ), terms AS MATERIALIZED (
        SELECT a.id, t.lexeme, cardinality(t.positions)::float8 AS tf
        FROM allowed a CROSS JOIN LATERAL unnest(a.tsv) t
      ), lengths AS (
        SELECT a.id, COALESCE(SUM(t.tf), 0) AS dl FROM allowed a LEFT JOIN terms t USING (id) GROUP BY a.id
      ), corpus AS (
        SELECT count(*) AS n, avg(dl) AS avgdl FROM lengths
      ), frequencies AS (
        SELECT t.lexeme, count(*) AS df FROM terms t JOIN query_terms q ON q.term = t.lexeme GROUP BY t.lexeme
      ), bm25 AS (
        SELECT t.id, SUM(ln(1 + (c.n - f.df + 0.5) / (f.df + 0.5)) *
          (t.tf * 2.2) / (t.tf + 1.2 * (0.25 + 0.75 * l.dl / NULLIF(c.avgdl, 0)))) AS score
        FROM terms t JOIN frequencies f USING (lexeme) JOIN lengths l USING (id) CROSS JOIN corpus c
        GROUP BY t.id
      ), lexical AS (
        SELECT id, row_number() OVER (ORDER BY score DESC, id) AS rank FROM bm25
      ), approximate AS MATERIALIZED (
        SELECT c.id, c.embedding <=> ${vector}::vector AS distance
        FROM ai.document_chunks c
        WHERE (SELECT n FROM corpus) >= 2000 AND c.tenant_id = ${principal.tenantId}::uuid
          AND c.id IN (SELECT id FROM allowed)
        ORDER BY c.embedding <=> ${vector}::vector LIMIT 80
      ), distances AS (
        SELECT id, embedding <=> ${vector}::vector AS distance FROM allowed WHERE (SELECT n FROM corpus) < 2000
        UNION ALL
        SELECT id, distance FROM approximate
      ), vector AS (
        SELECT id, row_number() OVER (ORDER BY distance, id) AS rank FROM distances WHERE distance < 1
      ), fused AS (
        SELECT id, SUM(1.0 / (60 + rank)) AS score
        FROM (SELECT * FROM lexical UNION ALL SELECT * FROM vector) r GROUP BY id
      )
      SELECT a.id AS chunk_id, a.document_id, a.page, a.title, a.content
      FROM fused f JOIN allowed a USING (id) ORDER BY f.score DESC, a.id LIMIT 8
    `.execute(tx);
    return result.rows;
  }
}

@Injectable()
export class DocumentIndexer extends IdempotentConsumer {
  readonly types = ['document.scanned'] as const;

  constructor(tenantTx: TenantTransaction, private readonly rag: DocumentRag, private readonly storage: ObjectStorage) {
    super('document-rag', tenantTx);
  }

  protected async handle(tx: Tx, event: EventEnvelope) {
    if (event.data.scanStatus !== 'clean') return;
    const id = String(event.data.documentId);
    const eligibleDocument = tx.selectFrom('platform.documents').selectAll().where('id', '=', id)
      .where('tenant_id', '=', event.tenant_id).where('deleted_at', 'is', null)
      .where('scan_status', '=', 'clean').where('kind', 'in', this.rag.enabled ? [...RAG_KINDS] : ['by_law'])
      .where('mime', '=', 'application/pdf');
    const snapshot = await eligibleDocument.executeTakeFirst();
    if (!snapshot) return;
    const data = await this.storage.read(this.storage.docs, snapshot.storage_key, MAX_UPLOAD_BYTES);
    const pages = await extractPdfPages(data);
    const chunks = pages.flatMap((page, index) => chunkPage(page).map((content) => ({ content, page: index + 1 })));
    // Storage I/O and extraction run without holding the document lock. Recheck before replacing chunks.
    const document = await eligibleDocument.where('version', '=', snapshot.version)
      .where('storage_key', '=', snapshot.storage_key).forNoKeyUpdate().executeTakeFirst();
    if (!document) return;
    await tx.deleteFrom('ai.document_chunks').where('tenant_id', '=', event.tenant_id).where('document_id', '=', id).execute();
    for (let offset = 0; offset < chunks.length; offset += 64) {
      const rows = chunks.slice(offset, offset + 64).map(({ content, page }, index) =>
        sql`(${randomUUID()}::uuid, ${event.tenant_id}::uuid, ${id}::uuid, ${document.kind}, ${offset + index}, ${page},
          ${content}, ${document.visibility}, ai.document_scope_keys(${event.tenant_id}::uuid, ${id}::uuid),
          ${mockEmbedding(content)}::vector, to_tsvector('english', ${content}))`);
      await sql`INSERT INTO ai.document_chunks (id, tenant_id, document_id, document_kind, chunk_index, page, content, visibility, scope_keys, embedding, tsv)
        VALUES ${sql.join(rows)}`.execute(tx);
    }
    await tx.updateTable('platform.documents').set({ ai_indexed_at: new Date() }).where('id', '=', id).execute();
  }
}
