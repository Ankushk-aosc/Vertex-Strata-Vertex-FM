import { Module } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';
import { AssetPlansService } from './asset-plans.service';
import { AssetsService } from './assets.service';
import { ComplianceService } from './compliance.service';
import { MaintenancePlannerService } from './maintenance-planner.service';
import { FmNotificationService } from './notifications.service';
import { OpsCentreService } from './ops-centre.service';
import { PropertiesService } from './properties.service';
import { ServiceRequestsService } from './service-requests.service';
import { SlaMonitorService } from './sla-monitor.service';
import { SuppliersService } from './suppliers.service';
import { WorkOrdersService } from './work-orders.service';

/**
 * FM Domain Module (VX-041, VX-042, VX-043, VX-044, VX-045, VX-046, VX-047, VX-009).
 * Owns properties/locations, asset registry, contractor compliance,
 * service requests, work order lifecycle, SLA monitoring, 52-week maintenance planning,
 * NTE variation approvals, Ops Centre aggregates, 10-year asset lifecycle plans, and notifications.
 */
@Module({
  providers: [
    PropertiesService,
    AssetsService,
    SuppliersService,
    ComplianceService,
    ServiceRequestsService,
    WorkOrdersService,
    SlaMonitorService,
    MaintenancePlannerService,
    ApprovalsService,
    OpsCentreService,
    AssetPlansService,
    FmNotificationService,
  ],
  exports: [
    PropertiesService,
    AssetsService,
    SuppliersService,
    ComplianceService,
    ServiceRequestsService,
    WorkOrdersService,
    SlaMonitorService,
    MaintenancePlannerService,
    ApprovalsService,
    OpsCentreService,
    AssetPlansService,
    FmNotificationService,
  ],
})
export class FmModule {}
