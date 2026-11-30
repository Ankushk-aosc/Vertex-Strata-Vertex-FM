/**
 * Global search API (VX-011; FR-SH-10): GET /search, POST /search/reindex.
 * Results are limited to the tenant's licensed products and, per entity type, to what the caller's read permission
 * and its reach allow (SearchService.reachable; BRD SF-03).
 */
import { Controller, Get, Module, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AUTHENTICATED, Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { FmModule } from '../../fm/fm.module';
import { SEARCH_ENTITY_TYPES, type SearchEntityType, SearchService } from './search.service';

export const searchQuerySchema = z
  .object({
    // OPENAPI /search: minLength 2, maxLength 100 (QA-D14; counted after trimming).
    q: z.string().trim().min(2).max(100),
    types: z
      .string()
      .optional()
      .transform((v) => (v ? (v.split(',').map((s) => s.trim()).filter(Boolean) as SearchEntityType[]) : undefined)),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict()
  .refine((v) => !v.types || v.types.every((t) => (SEARCH_ENTITY_TYPES as readonly string[]).includes(t)), { message: 'unknown entity type' });

@Controller('search')
export class SearchController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly searchService: SearchService,
  ) {}

  @Get()
  @Permission(AUTHENTICATED)
  search(@Query(new ZodPipe(searchQuerySchema)) query: z.infer<typeof searchQuerySchema>) {
    return this.tenantTx.run(() => this.searchService.search(query.q, { types: query.types, limit: query.limit }));
  }

  @Post('reindex')
  @Permission('platform.settings.manage')
  reindex() {
    return this.tenantTx.run(() => this.searchService.reindexTenant());
  }
}

@Module({
  imports: [FmModule], // WorkOrdersService.listQuery: work-order reach for search results (BRD SF-03)
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
