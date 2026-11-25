import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../common/approvals/approvals.controller';
import { SuppliersModule } from '../common/suppliers/suppliers.controller';
import { DocumentsModule } from '../platform/documents/documents.controller';
import { FmRegisterController } from './register/fm-register.controller';
import { FmRegisterService } from './register/fm-register.service';
import { WorkOrdersController } from './work/work-orders.controller';
import { ResidentAppWebhookConsumer } from './work/resident-webhook.consumer';
import { SlaMonitorJob } from './work/sla-monitor.job';
import { WorkOrdersService } from './work/work-orders.service';

/** FM domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports strata/* internals. */
@Module({
  imports: [SuppliersModule, ApprovalsModule, DocumentsModule],
  controllers: [FmRegisterController, WorkOrdersController],
  providers: [FmRegisterService, WorkOrdersService, SlaMonitorJob, ResidentAppWebhookConsumer],
  exports: [FmRegisterService, WorkOrdersService, SlaMonitorJob, ResidentAppWebhookConsumer],
})
export class FmModule {}
