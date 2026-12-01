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
  isDemo?: boolean;
}

export interface PrimaryModule {
  id: string;
  name: string;
  sidebarLabel?: string;
  defaultTo: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  subModules?: SubModuleItem[];
  isDemo?: boolean;
}

export const PRIMARY_MODULES: PrimaryModule[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    defaultTo: '/app/fm/dashboard',
    icon: LayoutDashboard,
    description: 'Executive overview, real-time KPI metrics, and operational health.',
    // FIX-10: every panel is sample data until the dashboard is wired to the API.
    isDemo: true,
    // Single page: No horizontal sub-tabs
  },
  {
    id: 'work-management',
    name: 'Work Management',
    defaultTo: '/app/fm/work-orders',
    icon: Wrench,
    description: 'Manage and monitor all your work operations, job triage, technician dispatch, and approvals.',
    subModules: [
      { name: 'Work Orders', to: '/app/fm/work-orders', icon: Wrench },
      { name: 'Jobs', to: '/app/fm/requests', icon: Inbox, isDemo: true },
      { name: 'Dispatch Board', to: '/app/fm/dispatch', icon: Truck, isDemo: true },
      { name: 'Approvals & NTE', to: '/app/common/approvals', icon: FileCheck, isDemo: true },
    ],
  },
  {
    id: 'property-asset',
    name: 'Property & Asset Management',
    sidebarLabel: 'Property & AM',
    defaultTo: '/app/fm/properties',
    icon: Building2,
    description: 'Manage multi-site properties, physical equipment registry, and long-term lifecycle forecasting.',
    isDemo: true,
    subModules: [
      { name: 'Properties & Sites', to: '/app/fm/properties', icon: Building2 },
      { name: 'Location Tree', to: '/app/fm/locations', icon: FolderTree, isDemo: true },
      { name: 'Asset Register', to: '/app/fm/assets', icon: Layers },
      { name: 'Lifecycle Planner', to: '/app/fm/lifecycle', icon: Activity, isDemo: true },
    ],
  },
  {
    id: 'maintenance-planning',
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
    isDemo: true,
    subModules: [
      { name: 'Inspections', to: '/app/fm/inspections', icon: CheckSquare, isDemo: true },
      { name: 'Compliance', to: '/app/fm/sla', icon: ShieldCheck },
    ],
  },
  {
    id: 'business-management',
    name: 'Business Management',
    defaultTo: '/app/common/suppliers',
    icon: Users,
    description: 'Manage contractor vendor networks, CRM property occupants, and the live Operations Centre.',
    subModules: [
      { name: 'Suppliers', to: '/app/common/suppliers', icon: Users },
      { name: 'CRM Contacts', to: '/app/fm/contacts', icon: Building, isDemo: true },
      { name: 'Ops Centre', to: '/app/fm/ops-centre', icon: Radio },
    ],
  },
  {
    id: 'portals-field',
    name: 'Portals & Field',
    defaultTo: '/field',
    icon: Truck,
    description: 'Technician mobile PWA interface and external stakeholder portals.',
    isDemo: true,
    subModules: [
      { name: 'Field Tech PWA', to: '/field', icon: Truck, isDemo: true },
      { name: 'Contractor Portal', to: '/contractor-portal', icon: ShieldCheck, isDemo: true },
      { name: 'Customer Portal', to: '/fm-portal', icon: Building, isDemo: true },
    ],
  },
];

export const WORKSPACE_MODULES: PrimaryModule[] = [
  {
    id: 'analytics',
    name: 'FM Analytics & BI',
    defaultTo: '/app/fm/analytics',
    icon: BarChart2,
    description: 'Maintenance spend trends, contractor SLA scorecards, and asset failure distributions.',
  },
  {
    id: 'documents',
    name: 'Documents Library',
    defaultTo: '/app/documents',
    icon: FileText,
    description: 'Centralised O&M manuals, statutory compliance certificates, warranties, and reports.',
    isDemo: true,
  },
  {
    id: 'tasks',
    name: 'My Work & Tasks',
    defaultTo: '/app/tasks',
    icon: ListTodo,
    description: 'Follow-up tasks linked to work orders, compliance reviews, and inspections.',
    isDemo: true,
  },
  {
    id: 'notifications',
    name: 'Notifications',
    defaultTo: '/app/notifications',
    icon: Bell,
    description: 'Real-time SLA alerts, compliance expiries, and approval notifications.',
    isDemo: true,
  },
  {
    id: 'settings',
    name: 'Settings',
    defaultTo: '/app/settings/users',
    icon: Settings,
    description: 'System governance, user roles, security audit log, and configuration.',
    isDemo: true,
    subModules: [
      { name: 'Users & Roles', to: '/app/settings/users', isDemo: true },
      { name: 'Audit Log', to: '/app/settings/audit', isDemo: true },
      { name: 'Data Import', to: '/app/settings/import', isDemo: true },
      { name: 'AI Settings', to: '/app/settings/ai', isDemo: true },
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
