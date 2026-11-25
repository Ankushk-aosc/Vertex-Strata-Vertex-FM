/**
 * Global search API (VX-011; FR-SH-10): GET /search, POST /search/reindex.
 * Scope-filtered by the caller's role assignments and tenant product licenses.
 */
import { Controller, Get, Module, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AUTHENTICATED, Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { SEARCH_ENTITY_TYPES, type SearchEntityType, SearchService } from './search.service';

const querySchema = z
  .object({
    q: z.string().trim().min(1).max(200),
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
  search(@Query(new ZodPipe(querySchema)) query: z.infer<typeof querySchema>) {
    return this.tenantTx.run(() => this.searchService.search(query.q, { types: query.types, limit: query.limit }));
  }

  @Post('reindex')
  @Permission('platform.settings.manage')
  reindex() {
    return this.tenantTx.run(() => this.searchService.reindexTenant());
  }
}

@Module({
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
