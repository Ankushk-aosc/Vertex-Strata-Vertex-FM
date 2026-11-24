import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../common/approvals/approvals.controller';
import { SuppliersModule } from '../common/suppliers/suppliers.controller';
import { FmRegisterController } from './register/fm-register.controller';
import { FmRegisterService } from './register/fm-register.service';
import { WorkOrdersController } from './work/work-orders.controller';
import { SlaMonitorJob } from './work/sla-monitor.job';
import { WorkOrdersService } from './work/work-orders.service';

/** FM domain (docs/15-build/REPOSITORY_STRUCTURE.md). Never imports strata/* internals. */
@Module({
  imports: [SuppliersModule, ApprovalsModule],
  controllers: [FmRegisterController, WorkOrdersController],
  providers: [FmRegisterService, WorkOrdersService, SlaMonitorJob],
  exports: [FmRegisterService, WorkOrdersService, SlaMonitorJob],
})
export class FmModule {}
