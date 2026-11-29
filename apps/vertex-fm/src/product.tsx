/**
 * Vertex FM app: its menu and routes (docs/08-ux/INFORMATION_ARCHITECTURE.md). Deployed on its own domain
 * (FM_APP_URL, e.g. https://fm.<domain>). Everything shared — sign-in, tenant context, the shell, shared
 * suppliers/approvals/settings — comes from @vertex/web-platform; nothing Strata-specific lives in this app.
 * FM screens and the technician PWA (VX-064) are added here under /app/fm/*, /field and /fm-portal.
 * Built on the real API: ops centre, requests, work orders, 52-week planner, PPM plans, assets, lifecycle
 * planning (with CAPEX export), properties, analytics and dispatch (contractor assignment). /field and /fm-portal
 * are still placeholders.
 */
import { ApprovalsPage, type ProductDefinition, SuppliersPage, appPage, areaPage } from '@vertex/web-platform';
import { AssetPlansPage, AssetsPage, MaintenancePlansPage, PlannerPage, PropertiesPage, RequestsPage } from './fm-screens';
import { DispatchPage } from './dispatch';
import { FieldPage } from './field';
import { clearFieldData } from './field-queue';
import { FmPortalPage } from './fm-portal';
import { FmAnalyticsPage, OpsCentrePage } from './ops-analytics';
import { WorkOrdersPage } from './work-orders';

export const fmProduct: ProductDefinition = {
  product: 'fm',
  // QA-D19: the technician's offline queue and job cache do not outlive the session on the device.
  onSignOut: clearFieldData,
  sections: [
    {
      id: 'fm',
      label: 'FM',
      products: ['fm'],
      items: [
        { label: 'Ops centre', to: '/app/fm/ops', icon: 'dashboard', anyOf: ['fm.workorder.read'] },
        { label: 'Requests', to: '/app/fm/requests', icon: 'inbox', anyOf: ['fm.request.triage'] },
        { label: 'Work orders', to: '/app/fm/work-orders', icon: 'wrench', anyOf: ['fm.workorder.read'] },
        { label: 'Dispatch', to: '/app/fm/dispatch', icon: 'truck', anyOf: ['fm.workorder.assign'] },
        { label: 'Planner (52-week)', to: '/app/fm/planner', icon: 'calendar', anyOf: ['fm.maintenanceplan.manage'] },
        { label: 'PPM plans', to: '/app/fm/maintenance-plans', icon: 'repeat', anyOf: ['fm.maintenanceplan.manage'] },
        { label: 'Assets', to: '/app/fm/assets', icon: 'box', anyOf: ['fm.asset.read'] },
        { label: 'Lifecycle planning', to: '/app/fm/asset-plans', icon: 'trend', anyOf: ['fm.assetplan.manage'] },
        { label: 'Properties & locations', to: '/app/fm/properties', icon: 'building', anyOf: ['fm.property.manage'] },
        { label: 'Analytics', to: '/app/fm/analytics', icon: 'chart', anyOf: ['fm.analytics.read'] },
      ],
    },
  ],
  routes: (parents) => ({
    app: [
      appPage(parents, '/fm/ops', OpsCentrePage),
      appPage(parents, '/fm/requests', RequestsPage),
      appPage(parents, '/fm/work-orders', WorkOrdersPage),
      appPage(parents, '/fm/dispatch', DispatchPage),
      appPage(parents, '/fm/planner', PlannerPage),
      appPage(parents, '/fm/maintenance-plans', MaintenancePlansPage),
      appPage(parents, '/fm/assets', AssetsPage),
      appPage(parents, '/fm/asset-plans', AssetPlansPage),
      appPage(parents, '/fm/properties', PropertiesPage),
      appPage(parents, '/fm/analytics', FmAnalyticsPage),
      // Shared Common screens (@vertex/web-platform): FM clients and managers decide work-order variations here.
      appPage(parents, '/common/approvals', ApprovalsPage),
      appPage(parents, '/common/suppliers', SuppliersPage),
    ],
    root: [
      // Technician PWA (offline job execution) and the FM customer portal.
      areaPage(parents, '/field', FieldPage),
      areaPage(parents, '/fm-portal', FmPortalPage),
    ],
  }),
};
