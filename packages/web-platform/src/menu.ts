/**
 * Staff console menu rules (docs/08-ux/INFORMATION_ARCHITECTURE.md, "Staff console tree").
 * Rule from the IA: "Menu items render only when the tenant licenses the product and the user has a permission
 * in that area." Each product app supplies its own product section; the sections below are shared by both apps
 * (shared suppliers/compliance per ADR-015, approvals, settings) and are defined once here.
 * The permission chosen for each item is PROPOSED (the docs do not map items to permissions).
 */
import type { Me } from '@vertex/contracts';
import type { Product } from './config';
import type { NavIconName } from './icons';

export interface MenuItem {
  label: string;
  to: string;
  /** Sidebar icon (decorative; the label is the accessible name). */
  icon?: NavIconName;
  /** Any one of these grants the item. */
  anyOf: string[];
}

export interface MenuSection {
  id: string;
  label: string;
  /** Licensed product required (any of). Empty = not product-gated. */
  products: Product[];
  items: MenuItem[];
}

export const SHARED_SECTIONS: MenuSection[] = [
  {
    id: 'common',
    label: 'Common',
    products: ['strata', 'fm'],
    items: [
      { label: 'Suppliers & compliance', to: '/app/common/suppliers', icon: 'shield', anyOf: ['supplier.manage', 'supplier.compliance.verify'] },
      { label: 'Approvals', to: '/app/common/approvals', icon: 'approve', anyOf: ['strata.invoice.approve', 'fm.approval.decide'] },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    products: [],
    items: [
      { label: 'Users & roles', to: '/app/settings/users', icon: 'users', anyOf: ['platform.user.manage'] },
      { label: 'Tenant settings', to: '/app/settings/tenant', icon: 'settings', anyOf: ['platform.settings.manage'] },
      { label: 'Imports', to: '/app/settings/imports', icon: 'upload', anyOf: ['platform.import.run'] },
      { label: 'Audit log', to: '/app/settings/audit', icon: 'history', anyOf: ['platform.audit.read'] },
    ],
  },
];

/** Sections and items this user may see in the active tenant. */
export function visibleMenu(me: Pick<Me, 'tenant' | 'permissions'>, menu: MenuSection[]): MenuSection[] {
  const licensed = new Set(me.tenant?.products ?? []);
  const perms = new Set(me.permissions ?? []);
  return menu
    .filter((s) => s.products.length === 0 || s.products.some((p) => licensed.has(p)))
    .map((s) => ({ ...s, items: s.items.filter((i) => i.anyOf.some((p) => perms.has(p))) }))
    .filter((s) => s.items.length > 0);
}

/** True when the active tenant licenses the product (docs/01-product/PRODUCT_MODEL.md: tenant.products[]). */
export const isLicensed = (me: Pick<Me, 'tenant'>, product: Product) => (me.tenant?.products ?? []).includes(product);
