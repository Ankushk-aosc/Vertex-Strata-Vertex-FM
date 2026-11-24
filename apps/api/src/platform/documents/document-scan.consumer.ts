import { Injectable } from '@nestjs/common';
import { TenantTransaction } from '../../core/database';
import type { Tx } from '../../core/request-context';
import { IdempotentConsumer } from '../../events/consumer';
import type { EventEnvelope } from '../../events/relay';
import { DocumentsService } from './documents.service';

/** document.uploaded → AV scan, type/size/hash checks, promote (COMMON_SERVICES.md; EVENTS.md "AV result"). */
@Injectable()
export class DocumentScanConsumer extends IdempotentConsumer {
  readonly types = ['document.uploaded'] as const;

  constructor(
    tenantTx: TenantTransaction,
    private readonly documents: DocumentsService,
  ) {
    super('document-scan', tenantTx);
  }

  protected async handle(_tx: Tx, event: EventEnvelope): Promise<void> {
    await this.documents.scan(event.tenant_id, String(event.data.documentId));
  }
}
