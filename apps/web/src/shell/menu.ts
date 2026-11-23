/**
 * Staff console menu (docs/08-ux/INFORMATION_ARCHITECTURE.md, "Staff console tree").
 * Rule from the IA: "Menu items render only when the tenant licenses the product and the user has a permission
 * in that area." The permission chosen for each item is PROPOSED (the docs do not map items to permissions).
 */
import type { Me } from '@vertex/contracts';

export type Product = 'strata' | 'fm';

export interface MenuItem {
  label: string;
  to: string;
  /** Any one of these grants the item. */
  anyOf: string[];
}

export interface MenuSection {
  id: 'strata' | 'fm' | 'common' | 'settings';
  label: string;
  /** Licensed product required (any of). Empty = not product-gated. */
  products: Product[];
  items: MenuItem[];
}

export const MENU: MenuSection[] = [
  {
    id: 'strata',
    label: 'Strata',
    products: ['strata'],
    items: [
      { label: 'Schemes', to: '/app/strata/schemes', anyOf: ['strata.scheme.read'] },
      { label: 'Levies', to: '/app/strata/levies', anyOf: ['strata.levy.issue', 'strata.budget.edit'] },
      { label: 'Receipts', to: '/app/strata/receipts', anyOf: ['strata.payment.create'] },
      { label: 'Banking & reconciliation', to: '/app/strata/banking', anyOf: ['strata.bank.reconcile'] },
      { label: 'Arrears', to: '/app/strata/arrears', anyOf: ['strata.arrears.manage'] },
      { label: 'Invoices & payment batches', to: '/app/strata/invoices', anyOf: ['strata.invoice.code', 'strata.invoice.approve', 'strata.payment_batch.submit'] },
      { label: 'Works', to: '/app/strata/works', anyOf: ['strata.workorder.manage'] },
      { label: 'Meetings', to: '/app/strata/meetings', anyOf: ['strata.meeting.manage'] },
      { label: 'Comms', to: '/app/strata/comms', anyOf: ['strata.campaign.send'] },
      { label: 'Reports', to: '/app/strata/reports', anyOf: ['strata.report.run'] },
      { label: 'Ledger', to: '/app/strata/ledger', anyOf: ['strata.ledger.read', 'strata.journal.post'] },
    ],
  },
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
  {
    id: 'common',
    label: 'Common',
    products: ['strata', 'fm'],
    items: [
      { label: 'Suppliers & compliance', to: '/app/common/suppliers', anyOf: ['supplier.manage', 'supplier.compliance.verify'] },
      { label: 'Approvals', to: '/app/common/approvals', anyOf: ['strata.invoice.approve', 'fm.approval.decide'] },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    products: [],
    items: [
      { label: 'Users & roles', to: '/app/settings/users', anyOf: ['platform.user.manage'] },
      { label: 'Tenant settings', to: '/app/settings/tenant', anyOf: ['platform.settings.manage'] },
      { label: 'Imports', to: '/app/settings/imports', anyOf: ['platform.import.run'] },
      { label: 'Audit log', to: '/app/settings/audit', anyOf: ['platform.audit.read'] },
    ],
  },
];

/** Sections and items this user may see in the active tenant. */
export function visibleMenu(me: Pick<Me, 'tenant' | 'permissions'>, menu: MenuSection[] = MENU): MenuSection[] {
  const licensed = new Set(me.tenant?.products ?? []);
  const perms = new Set(me.permissions ?? []);
  return menu
    .filter((s) => s.products.length === 0 || s.products.some((p) => licensed.has(p)))
    .map((s) => ({ ...s, items: s.items.filter((i) => i.anyOf.some((p) => perms.has(p))) }))
    .filter((s) => s.items.length > 0);
}
