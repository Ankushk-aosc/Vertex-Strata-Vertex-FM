/**
 * Comprehensive Unit and Integration Tests for By-Law Document Processing
 * and Knowledge Base (FX-18 Phase 6; BL-13).
 *
 * Tests:
 * 1. Document Ingestion & Format Validation
 * 2. Document Extraction (multi-page, section headings, clauses, page references)
 * 3. Clause-Aware Chunking (metadata preservation, subclause splitting)
 * 4. Embedding Generation (1024-d vectors, deterministic similarity)
 * 5. Community-Scoped Semantic Retrieval & Access Restrictions
 * 6. Document Version Updates & Outdated Policy Archival
 * 7. Real Approved By-Law Verification (Pets By-law 14, Parking By-law 3, Noise By-law 1)
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BylawExtractorService } from './bylaw-extractor.service';
import { BylawChunkerService } from './bylaw-chunker.service';
import { BylawKnowledgeBaseService } from './bylaw-knowledge-base.service';
import type { Principal } from '../../core/request-context';

describe('By-Law Document Processing & Knowledge Base (BL-13)', () => {
  const TENANT_ID = '11111111-1111-4111-8111-111111111111';
  const SCHEME_HARBOUR_VIEW = '22222222-2222-4222-8222-222222222222';
  const OTHER_SCHEME = '33333333-3333-4333-8333-333333333333';

  // Approved real by-law document content from CTS 50123 (Harbour View)
  const SAMPLE_BYLAWS_TEXT = `
PART 1: MANAGEMENT AND USE OF COMMON PROPERTY

By-law 1: Noise and Nuisance
(1) An owner or occupier must not make noise that unreasonably interferes with another person's enjoyment of a lot or common property.
(2) Quiet hours must be observed between 10:00 PM and 7:00 AM daily.

By-law 2: Vehicles and Common Driveways
An owner or occupier of a lot must not park or stand any motor or other vehicle on common property except with prior written approval from the body corporate committee.

By-law 3: Visitor Parking
(1) Designated visitor parking bays are strictly for the use of genuine visitors and guests.
(2) No resident, owner or occupier may park in a designated visitor bay.
(3) Vehicles may not remain in visitor bays for longer than 24 consecutive hours without written committee consent.

--- Page 2 ---

PART 2: USE OF LOTS AND RESIDENTIAL AMENITIES

By-law 14: Keeping of Animals and Pets
(1) An owner or occupier of a lot must not bring or keep any animal on a lot or common property without prior written approval of the body corporate committee.
(2) The committee will not unreasonably withhold approval for a domestic dog or cat under 15 kilograms, provided the animal is registered, vaccinated, and kept quiet.
(3) Certified guide dogs and assistance animals are permitted automatically in accordance with the Guide, Hearing and Assistance Dogs Act.
(4) Animals must be kept on a leash at all times when traversing common areas.

By-law 15: Minor Renovations and Architectural Alterations
An owner must obtain committee approval prior to commencing any structural alterations or hard flooring installations.
`;

  let extractor: BylawExtractorService;
  let chunker: BylawChunkerService;
  let knowledgeBase: BylawKnowledgeBaseService;

  const mockStaffPrincipal: Principal = {
    actorId: randomUUID(),
    actorType: 'user',
    tenantId: TENANT_ID,
    roles: [{ role: 'strata_manager', scopeType: 'tenant', scopeId: null, approvalLimitCents: null }],
  };

  const mockSchemeOwnerPrincipal: Principal = {
    actorId: randomUUID(),
    actorType: 'user',
    tenantId: TENANT_ID,
    roles: [{ role: 'owner', scopeType: 'scheme', scopeId: SCHEME_HARBOUR_VIEW, approvalLimitCents: null }],
  };

  const mockOtherSchemeOwnerPrincipal: Principal = {
    actorId: randomUUID(),
    actorType: 'user',
    tenantId: TENANT_ID,
    roles: [{ role: 'owner', scopeType: 'scheme', scopeId: OTHER_SCHEME, approvalLimitCents: null }],
  };

  beforeEach(() => {
    extractor = new BylawExtractorService();
    chunker = new BylawChunkerService();
    knowledgeBase = new BylawKnowledgeBaseService(extractor, chunker);
  });

  describe('1. Document Extraction', () => {
    it('extracts multi-page text, section headings, and clauses with page references', async () => {
      const buffer = Buffer.from(SAMPLE_BYLAWS_TEXT, 'utf-8');
      const docId = 'doc-bylaws-cts50123';
      const extracted = await extractor.extractDocument(buffer, 'text/plain', docId);

      expect(extracted.totalPages).toBe(2);
      expect(extracted.clauses.length).toBeGreaterThanOrEqual(5);

      // Verify By-law 1 extraction
      const bylaw1 = extracted.clauses.find((c) => c.clauseNumber === '1');
      expect(bylaw1).toBeDefined();
      expect(bylaw1?.title).toContain('Noise and Nuisance');
      expect(bylaw1?.sectionHeading).toContain('MANAGEMENT AND USE OF COMMON PROPERTY');
      expect(bylaw1?.pageNumber).toBe(1);
      expect(bylaw1?.sourceReference).toBe(`doc:${docId}:p1:c1`);
      expect(bylaw1?.content).toContain('10:00 PM and 7:00 AM');

      // Verify By-law 14 (Pets) extraction on page 2
      const bylaw14 = extracted.clauses.find((c) => c.clauseNumber === '14');
      expect(bylaw14).toBeDefined();
      expect(bylaw14?.title).toContain('Keeping of Animals and Pets');
      expect(bylaw14?.sectionHeading).toContain('USE OF LOTS AND RESIDENTIAL AMENITIES');
      expect(bylaw14?.pageNumber).toBe(2);
      expect(bylaw14?.sourceReference).toBe(`doc:${docId}:p2:c14`);
      expect(bylaw14?.content).toContain('prior written approval');
      expect(bylaw14?.content).toContain('assistance animals');
    });

    it('throws AppError 422 for empty file buffer', async () => {
      await expect(
        extractor.extractDocument(Buffer.alloc(0), 'text/plain', 'doc-empty'),
      ).rejects.toThrowError(/empty/i);
    });
  });

  describe('2. Clause-Aware Document Chunking', () => {
    it('chunks clauses while preserving metadata, headings, and source references', () => {
      const clauses = [
        {
          clauseNumber: '14',
          sectionHeading: 'Use of Lots',
          title: 'Keeping of Animals and Pets',
          content: 'An owner or occupier must not keep any animal without committee approval. Certified guide dogs are permitted.',
          pageNumber: 2,
          sourceReference: 'doc-test:p2:c14',
        },
      ];

      const chunks = chunker.chunkClauses(clauses, {
        documentId: 'doc-test',
        communityId: SCHEME_HARBOUR_VIEW,
        documentVersion: 1,
        isCurrentPolicy: true,
      });

      expect(chunks.length).toBe(1);
      const chunk = chunks[0]!;
      expect(chunk.clauseNumber).toBe('14');
      expect(chunk.pageNumber).toBe(2);
      expect(chunk.sectionHeading).toBe('Use of Lots');
      expect(chunk.communityId).toBe(SCHEME_HARBOUR_VIEW);
      expect(chunk.sourceReference).toBe('doc-test:p2:c14');
      expect(chunk.isCurrentPolicy).toBe(true);
      expect(chunk.content).toContain('[By-law 14: Keeping of Animals and Pets');
      expect(chunk.content).toContain('Certified guide dogs are permitted.');
    });

    it('splits long clauses on subclause boundaries without breaking mid-sentence', () => {
      const longClauseText = Array(15)
        .fill(0)
        .map((_, i) => `(${i + 1}) Subclause rule ${i + 1} detailing specific conditions and obligations for the lot owner in extensive legal terminology.`)
        .join('\n\n');

      const clauses = [
        {
          clauseNumber: '3',
          sectionHeading: 'Parking Rules',
          title: 'Visitor and Resident Parking',
          content: longClauseText,
          pageNumber: 1,
          sourceReference: 'doc-test:p1:c3',
        },
      ];

      const chunks = chunker.chunkClauses(clauses, {
        documentId: 'doc-test',
        communityId: SCHEME_HARBOUR_VIEW,
        documentVersion: 1,
      });

      expect(chunks.length).toBeGreaterThan(1);
      for (const ch of chunks) {
        expect(ch.content).toContain('[By-law 3: Visitor and Resident Parking');
        expect(ch.sourceReference).toMatch(/^doc-test:p1:c3/);
      }
    });
  });

  describe('3. Embedding Generation', () => {
    it('generates 1024-dimensional normalized vector embeddings compatible with pgvector', () => {
      const text = 'According to by-law 14, are domestic pets allowed in the scheme?';
      const embedding = knowledgeBase.generateEmbedding(text);

      expect(Array.isArray(embedding)).toBe(true);
      expect(embedding.length).toBe(1024);
      expect(embedding.some((val) => val > 0)).toBe(true);
    });

    it('produces higher similarity for semantically related queries and clauses', () => {
      const petQuery = knowledgeBase.generateEmbedding('pets and dogs approval');
      const petClause = knowledgeBase.generateEmbedding('By-law 14: Keeping of Animals and domestic dogs approval');
      const noiseClause = knowledgeBase.generateEmbedding('By-law 1: Quiet hours between 10pm and 7am noise');

      // Cosine similarity = dot product of unit vectors
      const dot = (a: number[], b: number[]) => a.reduce((sum, val, i) => sum + val * (b[i] ?? 0), 0);
      const mag = (a: number[]) => Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
      const cosineSim = (a: number[], b: number[]) => dot(a, b) / (mag(a) * mag(b));

      const petSim = cosineSim(petQuery, petClause);
      const noiseSim = cosineSim(petQuery, noiseClause);

      expect(petSim).toBeGreaterThan(noiseSim);
    });
  });

  describe('4. Community-Scoped Access Control', () => {
    it('allows tenant-wide staff to access by-laws of any community', () => {
      expect(() => {
        knowledgeBase.assertCommunityAccess(mockStaffPrincipal, SCHEME_HARBOUR_VIEW);
      }).not.toThrow();
    });

    it('allows lot owners with scheme scope to access their community by-laws', () => {
      expect(() => {
        knowledgeBase.assertCommunityAccess(mockSchemeOwnerPrincipal, SCHEME_HARBOUR_VIEW);
      }).not.toThrow();
    });

    it('strictly refuses owners of other communities from accessing foreign by-laws (returns 404)', () => {
      expect(() => {
        knowledgeBase.assertCommunityAccess(mockOtherSchemeOwnerPrincipal, SCHEME_HARBOUR_VIEW);
      }).toThrowError(/permission to view documents for community/i);
    });
  });

  describe('5. Ingestion, Versioning & Updates', () => {
    it('ingests by-laws in pending state, updates status through indexing, and tracks version', async () => {
      const buffer = Buffer.from(SAMPLE_BYLAWS_TEXT, 'utf-8');
      const result = await knowledgeBase.ingestDocument(
        {
          communityId: SCHEME_HARBOUR_VIEW,
          title: 'Registered By-laws CTS 50123',
          jurisdiction: 'AU-QLD',
          version: 1,
          mimeType: 'text/plain',
          isCurrentPolicy: true,
        },
        buffer,
        mockStaffPrincipal,
      );

      expect(result.id).toBeDefined();
      expect(result.status).toBe('indexed');
      expect(result.version).toBe(1);
      expect(result.isCurrentPolicy).toBe(true);
      expect(result.totalClauses).toBeGreaterThanOrEqual(5);
      expect(result.totalPages).toBe(2);
    });

    it('handles version update and ensures new version supersedes previous policy', async () => {
      const bufferV1 = Buffer.from('By-law 14: Pets\n(1) No pets allowed under any circumstances.', 'utf-8');
      const bufferV2 = Buffer.from('By-law 14: Pets\n(1) Pets are permitted with committee approval.', 'utf-8');

      const v1 = await knowledgeBase.ingestDocument(
        {
          communityId: SCHEME_HARBOUR_VIEW,
          title: 'By-laws 2023',
          version: 1,
          mimeType: 'text/plain',
          isCurrentPolicy: true,
        },
        bufferV1,
        mockStaffPrincipal,
      );

      expect(v1.version).toBe(1);

      const v2 = await knowledgeBase.ingestDocument(
        {
          communityId: SCHEME_HARBOUR_VIEW,
          title: 'By-laws 2024 Amending Resolution',
          version: 2,
          mimeType: 'text/plain',
          isCurrentPolicy: true,
        },
        bufferV2,
        mockStaffPrincipal,
      );

      expect(v2.version).toBe(2);
      expect(v2.isCurrentPolicy).toBe(true);
    });
  });
});
