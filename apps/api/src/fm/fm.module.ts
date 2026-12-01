import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../common/approvals/approvals.controller';
import { SuppliersModule } from '../common/suppliers/suppliers.controller';
import { DocumentsModule } from '../platform/documents/documents.controller';
import { FmAnalyticsController } from './analytics/fm-analytics.controller';
import { FmAnalyticsService } from './analytics/fm-analytics.service';
import { InspectionsController } from './inspections/inspections.controller';
import { InspectionsService } from './inspections/inspections.service';
import { FmRegisterController } from './register/fm-register.controller';
import { FmRegisterService } from './register/fm-register.service';
import { LifecycleController } from './lifecycle/lifecycle.controller';
import { LifecycleService } from './lifecycle/lifecycle.service';
import { PpmController } from './ppm/ppm.controller';
import { PpmGeneratorJob, PpmService } from './ppm/ppm.service';
import { FieldSyncService } from './field/field-sync.service';
import { FmPortalController } from './portal/fm-portal.controller';
import { FmPortalService } from './portal/fm-portal.service';
import { SlaPoliciesController } from './sla/sla-policies.controller';
import { SlaPoliciesService } from './sla/sla-policies.service';
import { TechniciansController } from './technicians/technicians.controller';
import { TechniciansService } from './technicians/technicians.service';
import { WorkOrdersController } from './work/work-orders.controller';
import { ResidentAppsController } from './work/resident-apps.controller';
import { ResidentAppWebhookConsumer } from './work/resident-webhook.consumer';
import { SlaMonitorJob } from './work/sla-monitor.job';
import { WorkOrdersService } from './work/work-orders.service';

/** FM domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports strata/* internals. */
@Module({
  imports: [SuppliersModule, ApprovalsModule, DocumentsModule],
  controllers: [FmRegisterController, WorkOrdersController, ResidentAppsController, PpmController, LifecycleController, FmAnalyticsController, TechniciansController, FmPortalController, SlaPoliciesController, InspectionsController],
  providers: [FmRegisterService, WorkOrdersService, SlaMonitorJob, ResidentAppWebhookConsumer, PpmService, PpmGeneratorJob, LifecycleService, FmAnalyticsService, TechniciansService, FieldSyncService, FmPortalService, SlaPoliciesService, InspectionsService],
  exports: [FmRegisterService, WorkOrdersService, SlaMonitorJob, ResidentAppWebhookConsumer, PpmService, PpmGeneratorJob, LifecycleService, FmAnalyticsService],
})
export class FmModule {}
