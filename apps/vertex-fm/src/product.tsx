/**
 * Vertex FM app: its menu and routes (docs/08-ux/INFORMATION_ARCHITECTURE.md). Deployed on its own domain
 * (FM_APP_URL, e.g. https://fm.<domain>). Everything shared — sign-in, tenant context, the shell, shared
 * suppliers/approvals/settings — comes from @vertex/web-platform; nothing Strata-specific lives in this app.
 * FM screens and the technician PWA (VX-064) are added here under /app/fm/*, /field and /fm-portal.
 * Built on the real API: ops centre, requests, work orders, 52-week planner, PPM plans, assets, lifecycle
 * planning (with CAPEX export), properties, analytics and dispatch (contractor assignment). /field and /fm-portal
 * are still placeholders.
 */
import { type ProductDefinition, appPage, placeholderArea } from '@vertex/web-platform';
import { AssetPlansPage, AssetsPage, MaintenancePlansPage, PlannerPage, PropertiesPage, RequestsPage } from './fm-screens';
import { DispatchPage } from './dispatch';
import { FmAnalyticsPage, OpsCentrePage } from './ops-analytics';
import { WorkOrdersPage } from './work-orders';

export const fmProduct: ProductDefinition = {
  product: 'fm',
  sections: [
    {
      id: 'fm',
      label: 'FM',
      products: ['fm'],
      items: [
        { label: 'Ops centre', to: '/app/fm/ops', anyOf: ['fm.workorder.read'] },
        { label: 'Requests', to: '/app/fm/requests', anyOf: ['fm.request.triage'] },
        { label: 'Work orders', to: '/app/fm/work-orders', anyOf: ['fm.workorder.read'] },
        { label: 'Dispatch', to: '/app/fm/dispatch', anyOf: ['fm.workorder.assign'] },
        { label: 'Planner (52-week)', to: '/app/fm/planner', anyOf: ['fm.maintenanceplan.manage'] },
        { label: 'PPM plans', to: '/app/fm/maintenance-plans', anyOf: ['fm.maintenanceplan.manage'] },
        { label: 'Assets', to: '/app/fm/assets', anyOf: ['fm.asset.read'] },
        { label: 'Lifecycle planning', to: '/app/fm/asset-plans', anyOf: ['fm.assetplan.manage'] },
        { label: 'Properties & locations', to: '/app/fm/properties', anyOf: ['fm.property.manage'] },
        { label: 'Analytics', to: '/app/fm/analytics', anyOf: ['fm.analytics.read'] },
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
    ],
    root: [
      // Technician PWA (offline job execution) and the FM customer portal.
      placeholderArea(parents, '/field', 'Field app'),
      placeholderArea(parents, '/fm-portal', 'FM customer portal'),
    ],
  }),
};
