import type React from 'react';
import {
  LayoutDashboard,
  Wrench,
  Inbox,
  Truck,
  Building2,
  Layers,
  Calendar,
  Activity,
  CheckSquare,
  ShieldCheck,
  Users,
  Building,
  Radio,
  FileCheck,
  BarChart2,
  Settings,
  FolderTree,
  FileText,
  ListTodo,
  Bell,
} from 'lucide-react';

export interface SubModuleItem {
  name: string;
  to: string;
  icon?: React.ComponentType<{ className?: string }>;
  description?: string;
  /** Permissions that open this screen (any one is enough); empty = every signed-in user. Mirrors the API's @Permission. */
  requires?: string[];
}

export interface PrimaryModule {
  id: string;
  name: string;
  sidebarLabel?: string;
  defaultTo: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  subModules?: SubModuleItem[];
  /** Permissions that open this screen (any one is enough); empty = every signed-in user. Mirrors the API's @Permission. */
  requires?: string[];
}

export const PRIMARY_MODULES: PrimaryModule[] = [
  {
    id: 'dashboard',
    requires: ['fm.workorder.read'],
    name: 'Dashboard',
    defaultTo: '/app/fm/dashboard',
    icon: LayoutDashboard,
    description: 'Executive overview, real-time KPI metrics, and operational health.',
    // Single page: No horizontal sub-tabs
  },
  {
    id: 'work-management',
    name: 'Work Management',
    defaultTo: '/app/fm/work-orders',
    icon: Wrench,
    description: 'Manage and monitor all your work operations, job triage, technician dispatch, and approvals.',
    subModules: [
      { name: 'Work Orders', to: '/app/fm/work-orders', requires: ['fm.workorder.read'], icon: Wrench },
      { name: 'Jobs', to: '/app/fm/requests', requires: ['fm.request.triage'], icon: Inbox },
      { name: 'Dispatch Board', to: '/app/fm/dispatch', requires: ['fm.workorder.assign'], icon: Truck },
      { name: 'Approvals & NTE', to: '/app/common/approvals', requires: ['fm.approval.decide', 'fm.workorder.manage'], icon: FileCheck },
    ],
  },
  {
    id: 'property-asset',
    name: 'Property & Asset Management',
    sidebarLabel: 'Property & AM',
    defaultTo: '/app/fm/properties',
    icon: Building2,
    description: 'Manage multi-site properties, physical equipment registry, and long-term lifecycle forecasting.',
    subModules: [
      { name: 'Properties & Sites', to: '/app/fm/properties', requires: ['fm.property.manage'], icon: Building2 },
      { name: 'Location Tree', to: '/app/fm/locations', requires: ['fm.property.manage'], icon: FolderTree },
      { name: 'Asset Register', to: '/app/fm/assets', requires: ['fm.asset.read'], icon: Layers },
      { name: 'Lifecycle Planner', to: '/app/fm/lifecycle', requires: ['fm.assetplan.manage'], icon: Activity },
    ],
  },
  {
    id: 'maintenance-planning',
    requires: ['fm.maintenanceplan.manage'],
    name: 'Maintenance Planning',
    defaultTo: '/app/fm/planner',
    icon: Calendar,
    description: '52-week preventive maintenance scheduling, frequency rules, and automated work generation.',
    // Single page: No artificial sub-tabs
  },
  {
    id: 'quality-compliance',
    name: 'Quality & Compliance',
    defaultTo: '/app/fm/inspections',
    icon: ShieldCheck,
    description: 'Statutory compliance tracking, safety audits, and contractor SLA monitoring.',
    subModules: [
      { name: 'Inspections', to: '/app/fm/inspections', requires: ['fm.workorder.read'], icon: CheckSquare },
      { name: 'Compliance', to: '/app/fm/sla', requires: ['fm.sla.manage'], icon: ShieldCheck },
    ],
  },
  {
    id: 'business-management',
    name: 'Business Management',
    defaultTo: '/app/common/suppliers',
    icon: Users,
    description: 'Manage contractor vendor networks, CRM property occupants, and the live Operations Centre.',
    subModules: [
      { name: 'Suppliers', to: '/app/common/suppliers', requires: ['supplier.manage'], icon: Users },
      { name: 'CRM Contacts', to: '/app/fm/contacts', requires: ['strata.contact.manage'], icon: Building },
      { name: 'Ops Centre', to: '/app/fm/ops-centre', requires: ['fm.workorder.read'], icon: Radio },
    ],
  },
  {
    id: 'portals-field',
    name: 'Portals & Field',
    defaultTo: '/field',
    icon: Truck,
    description: 'Technician mobile PWA interface and external stakeholder portals.',
    subModules: [
      { name: 'Field Tech PWA', to: '/field', requires: ['fm.workorder.execute'], icon: Truck },
      { name: 'Contractor Portal', to: '/contractor-portal', requires: ['fm.workorder.execute'], icon: ShieldCheck },
      { name: 'Customer Portal', to: '/fm-portal', requires: ['fm.request.create'], icon: Building },
    ],
  },
];

export const WORKSPACE_MODULES: PrimaryModule[] = [
  {
    id: 'analytics',
    requires: ['fm.analytics.read'],
    name: 'FM Analytics & BI',
    defaultTo: '/app/fm/analytics',
    icon: BarChart2,
    description: 'Maintenance spend trends, contractor SLA scorecards, and asset failure distributions.',
  },
  {
    id: 'documents',
    requires: ['document.read'],
    name: 'Documents Library',
    defaultTo: '/app/documents',
    icon: FileText,
    description: 'Centralised O&M manuals, statutory compliance certificates, warranties, and reports.',
  },
  {
    id: 'tasks',
    requires: [],
    name: 'My Work & Tasks',
    defaultTo: '/app/tasks',
    icon: ListTodo,
    description: 'Follow-up tasks linked to work orders, compliance reviews, and inspections.',
  },
  {
    id: 'notifications',
    requires: [],
    name: 'Notifications',
    defaultTo: '/app/notifications',
    icon: Bell,
    description: 'Real-time SLA alerts, compliance expiries, and approval notifications.',
  },
  {
    id: 'settings',
    name: 'Settings',
    defaultTo: '/app/settings/users',
    icon: Settings,
    description: 'System governance, user roles, security audit log, and configuration.',
    subModules: [
      { name: 'Users & Roles', to: '/app/settings/users', requires: ['platform.user.manage'] },
      { name: 'Audit Log', to: '/app/settings/audit', requires: ['platform.audit.read'] },
      { name: 'Data Import', to: '/app/settings/import', requires: ['platform.import.run'] },
      { name: 'AI Settings', to: '/app/settings/ai', requires: ['ai.settings.manage'] },
    ],
  },
];

/**
 * Helper to identify which primary or workspace module is active for any given pathname
 */
export function getActivePrimaryModule(pathname: string): PrimaryModule | undefined {
  const allModules = [...PRIMARY_MODULES, ...WORKSPACE_MODULES];

  // Check exact or sub-module match
  for (const mod of allModules) {
    if (mod.subModules) {
      const match = mod.subModules.some(
        (sub) => pathname === sub.to || pathname.startsWith(`${sub.to}/`)
      );
      if (match) return mod;
    }
    // Check default / root match
    if (pathname === mod.defaultTo || pathname.startsWith(`${mod.defaultTo}/`)) {
      return mod;
    }
  }

  // Work order detail fallback
  if (pathname.startsWith('/app/fm/work-orders')) {
    return PRIMARY_MODULES.find((m) => m.id === 'work-management');
  }

  // Analytics fallback
  if (pathname.startsWith('/app/fm/analytics')) {
    return WORKSPACE_MODULES.find((m) => m.id === 'analytics');
  }

  // Settings fallback
  if (pathname.startsWith('/app/settings')) {
    return WORKSPACE_MODULES.find((m) => m.id === 'settings');
  }

  return undefined;
}

type Can = (permission: string) => boolean;
const allowed = (requires: string[] | undefined, can: Can) => !requires || requires.length === 0 || requires.some((p) => can(p));

/** The sub-modules this user may open (the API would answer 403 for the rest, so they are not shown at all). */
export function allowedSubModules(mod: PrimaryModule, can: Can): SubModuleItem[] {
  return (mod.subModules ?? []).filter((s) => allowed(s.requires, can));
}

/** Where a module's sidebar entry should land for this user, or undefined to hide the module. */
export function moduleEntry(mod: PrimaryModule, can: Can): string | undefined {
  if (mod.subModules?.length) return allowedSubModules(mod, can)[0]?.to;
  return allowed(mod.requires, can) ? mod.defaultTo : undefined;
}

/** The first screen this user may open (landing redirect). */
export function firstAllowedPath(can: Can): string {
  for (const mod of [...PRIMARY_MODULES, ...WORKSPACE_MODULES]) {
    const to = moduleEntry(mod, can);
    if (to) return to;
  }
  return '/app/tasks';
}
