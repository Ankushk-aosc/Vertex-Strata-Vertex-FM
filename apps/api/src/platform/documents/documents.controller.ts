/**
 * Documents API (docs/07-api/API_CATALOG.md Platform; OPENAPI /documents, /documents/{id}/download).
 * Route permission: document.read / document.write (RBAC.md); record-level access: DocumentAccess (BR-SH-03).
 */
import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { DocumentScanConsumer } from './document-scan.consumer';
import { DocumentsService, virusScannerProvider } from './documents.service';
import { ALLOWED_MIME, MAX_UPLOAD_BYTES } from './file-type';
import { ObjectStorage } from './object-storage';

const KINDS = ['agenda', 'minutes', 'by_law', 'insurance', 'report', 'invoice', 'notice', 'photo', 'certificate', 'plan', 'other'] as const;
const uploadSchema = z
  .object({
    title: z.string().min(1).max(200),
    kind: z.enum(KINDS),
    mime: z.enum(ALLOWED_MIME),
    sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    visibility: z.enum(['staff', 'committee', 'owners', 'lot_owner', 'contractor', 'client']).optional(),
    links: z.array(z.object({ entityType: z.string().min(1).max(30), entityId: z.string().uuid() }).strict()).max(20).optional(),
  })
  .strict();
const listQuery = z.object({ entityType: z.string().min(1).max(30), entityId: z.string().uuid() }).strict();

@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly documents: DocumentsService,
  ) {}

  @Post()
  @Permission('document.write')
  init(@Body(new ZodPipe(uploadSchema)) body: z.infer<typeof uploadSchema>) {
    return this.tenantTx.run(() => this.documents.initUpload(body));
  }

  @Post(':id/complete')
  @HttpCode(202)
  @Permission('document.write')
  complete(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.documents.complete(id));
  }

  @Get()
  @Permission('document.read')
  list(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.tenantTx.run(async () => ({ data: await this.documents.list(q.entityType, q.entityId) }));
  }

  @Get(':id')
  @Permission('document.read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.documents.metadata(id));
  }

  @Get(':id/download')
  @Permission('document.read')
  download(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.documents.download(id));
  }
}

@Module({
  controllers: [DocumentsController],
  providers: [DocumentsService, ObjectStorage, virusScannerProvider, DocumentScanConsumer],
  exports: [DocumentsService, DocumentScanConsumer, ObjectStorage],
})
export class DocumentsModule {}
