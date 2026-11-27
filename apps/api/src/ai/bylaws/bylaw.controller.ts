/**
 * By-Law Knowledge Base API Controller (FX-18 Phase 6; BL-13).
 * Exposes endpoints for by-law document ingestion, metadata inspection,
 * community-scoped semantic retrieval, and version updates.
 */
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
} from '@nestjs/common';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { currentContext } from '../../core/request-context';
import { AppError, Errors } from '../../core/errors';
import { BylawKnowledgeBaseService } from './bylaw-knowledge-base.service';
import {
  bylawIngestSchema,
  bylawSearchSchema,
  type BylawIngestDto,
  type BylawSearchDto,
} from './bylaw-document.types';

@Controller('ai/bylaws')
export class BylawController {
  constructor(
    private readonly bylawService: BylawKnowledgeBaseService,
    private readonly tenantTx: TenantTransaction,
  ) {}

  private getPrincipal() {
    const p = currentContext()?.principal;
    if (!p) throw Errors.unauthenticated();
    return p;
  }

  /**
   * Ingests a new by-law document or creates an updated version.
   */
  @Post('ingest')
  @Permission('document.write')
  async ingest(@Body() body: BylawIngestDto & { contentBase64?: string; textContent?: string }) {
    const principal = this.getPrincipal();
    const validated = bylawIngestSchema.parse(body);

    let buffer: Buffer;
    if (body.contentBase64) {
      buffer = Buffer.from(body.contentBase64, 'base64');
    } else if (body.textContent) {
      buffer = Buffer.from(body.textContent, 'utf-8');
    } else {
      throw new AppError(400, 'MISSING_CONTENT', { detail: 'Either contentBase64 or textContent must be provided' });
    }

    return this.tenantTx.run(async () => {
      return this.bylawService.ingestDocument(validated, buffer, principal);
    });
  }

  /**
   * Retrieves metadata and processing status of a by-law document.
   */
  @Get(':id')
  @Permission('document.read')
  async getDocument(@Param('id') id: string) {
    const principal = this.getPrincipal();
    return this.tenantTx.run(async () => {
      const doc = await this.bylawService.getDocumentMetadata(principal.tenantId, id);
      if (!doc) {
        throw new AppError(404, 'NOT_FOUND', { detail: `By-law document ${id} not found` });
      }
      this.bylawService.assertCommunityAccess(principal, doc.communityId);
      return doc;
    });
  }

  /**
   * Community-scoped semantic search over by-law clauses.
   */
  @Post('search')
  @Permission('document.read')
  async search(@Body() body: BylawSearchDto) {
    const principal = this.getPrincipal();
    const validated = bylawSearchSchema.parse(body);

    return this.tenantTx.run(async () => {
      const results = await this.bylawService.searchBylaws(validated, principal);
      return {
        query: validated.query,
        communityId: validated.communityId,
        totalResults: results.length,
        results,
      };
    });
  }
}
