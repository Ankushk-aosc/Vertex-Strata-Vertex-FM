import type React from 'react';
import { LayoutDashboard, Building2, Layers, ShieldCheck, CreditCard, BookOpen, Receipt, DollarSign, Landmark, AlertTriangle, FileCheck, FileText, Briefcase, Wrench, Users, Calendar, MessageSquare, Send, Home, BarChart3, Settings, Shield } from 'lucide-react';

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
  isDemo?: boolean;
  subModules?: SubModuleItem[];
}

export const PRIMARY_MODULES: PrimaryModule[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    sidebarLabel: 'Dashboard',
    defaultTo: '/app/fm/dashboard',
    icon: LayoutDashboard,
    description: 'Executive strata portfolio overview, trust fund balances, collection rate, and urgent action items.',
    isDemo: false,
    subModules: [
      { name: 'Portfolio Dashboard', to: '/app/fm/dashboard', icon: LayoutDashboard, isDemo: false },
      { name: 'Home & Tenant Switch', to: '/app/home', icon: Home, isDemo: true },
      { name: 'My Work & Tasks', to: '/app/tasks', icon: FileCheck, isDemo: true },
      { name: 'Documents Library', to: '/app/documents', icon: FileText, isDemo: true },
      { name: 'AI Draft Reply Review', to: '/app/ai/drafts', icon: MessageSquare, isDemo: true },
      { name: 'AI Invoice Extraction', to: '/app/ai/extractions', icon: Receipt, isDemo: true },
    ],
  },
  {
    id: 'property-management',
    name: 'Demo - Property Management',
    sidebarLabel: 'Demo · Properties',
    defaultTo: '/app/property/schemes',
    icon: Building2,
    description: 'Manage schemes, statutory strata roll, lot entitlements, and building insurance compliance.',
    isDemo: true,
    subModules: [
      { name: 'Demo · Schemes', to: '/app/property/schemes', icon: Building2, isDemo: true },
      { name: 'Demo · Strata Roll & Lots', to: '/app/property/roll', icon: Layers, isDemo: true },
      { name: 'Lot Detail & Ledger', to: '/app/property/lot-ledger', icon: FileText, isDemo: true },
      { name: 'Demo · Insurance & Compliance', to: '/app/property/compliance', icon: ShieldCheck, isDemo: true },
    ],
  },
  {
    id: 'financial-management',
    name: 'Demo - Financial Management',
    sidebarLabel: 'Demo · Financials',
    defaultTo: '/app/finance/budgets',
    icon: CreditCard,
    description: 'Statutory trust accounting, budgets, levy runs, banking reconciliation, arrears, and accounts payable.',
    isDemo: true,
    subModules: [
      { name: 'Demo · Budgets & Funds', to: '/app/finance/budgets', icon: BookOpen, isDemo: true },
      { name: 'Demo · Levy Schedules & Runs', to: '/app/finance/levies', icon: Receipt, isDemo: true },
      { name: 'Demo · Receipts & Payments', to: '/app/finance/receipts', icon: DollarSign, isDemo: true },
      { name: 'Demo · Bank Reconciliation', to: '/app/finance/bank-rec', icon: Landmark, isDemo: true },
      { name: 'Demo · Arrears & Recovery', to: '/app/finance/arrears', icon: AlertTriangle, isDemo: true },
      { name: 'Demo · Invoices & AP', to: '/app/finance/invoices', icon: FileCheck, isDemo: true },
      { name: 'Demo · Trust General Ledger', to: '/app/finance/gl', icon: FileText, isDemo: true },
      { name: 'Term Deposits (NAB/MAC)', to: '/app/finance/term-deposits', icon: Landmark, isDemo: true },
    ],
  },
  {
    id: 'operations-management',
    name: 'Demo - Operations & Management',
    sidebarLabel: 'Demo · Operations',
    defaultTo: '/app/operations/works',
    icon: Briefcase,
    description: 'Procurement quotes, work orders, approved contractor network, and formal meetings with digital voting.',
    isDemo: true,
    subModules: [
      { name: 'Demo · Works & Procurement', to: '/app/operations/works', icon: Wrench, isDemo: true },
      { name: 'Demo · Suppliers & Trades', to: '/app/operations/suppliers', icon: Users, isDemo: true },
      { name: 'Demo · Meetings & Voting', to: '/app/operations/meetings', icon: Calendar, isDemo: true },
    ],
  },
  {
    id: 'communication-engagement',
    name: 'Demo - Communication & Engagement',
    sidebarLabel: 'Demo · Communications',
    defaultTo: '/app/communication/comms',
    icon: MessageSquare,
    description: 'Audience broadcasts, interactive resident & owner portal, and automated compliance notifications.',
    isDemo: true,
    subModules: [
      { name: 'Demo · Communications', to: '/app/communication/comms', icon: Send, isDemo: true },
      { name: 'Demo · Owner Portal PWA', to: '/app/communication/portal', icon: Home, isDemo: true },
    ],
  },
  {
    id: 'reports-statements',
    name: 'Reports & Statements',
    sidebarLabel: 'Reports',
    defaultTo: '/app/reports/aged-debtors',
    icon: BarChart3,
    description: 'Statutory aged debtors reports, fund balance sheets, income & expenditure, and roll registers.',
    isDemo: false,
    subModules: [
      { name: 'Aged Debtors (RPT-ST-01)', to: '/app/reports/aged-debtors', icon: FileText, isDemo: false },
      { name: 'Demo · All Statements', to: '/app/reports/statements', icon: BarChart3, isDemo: true },
      { name: 'Demo · Fund Balance Sheet', to: '/app/reports/statements?tab=balance', icon: Landmark, isDemo: true },
      { name: 'Demo · Income & Expenditure', to: '/app/reports/statements?tab=income', icon: DollarSign, isDemo: true },
      { name: 'Demo · Strata Roll Ledger', to: '/app/reports/statements?tab=roll', icon: Layers, isDemo: true },
    ],
  },
];

// Separate Option 1: Users & Roles
export const USERS_MODULE: PrimaryModule = {
  id: 'users-module',
  name: 'Demo - Users & Roles',
  sidebarLabel: 'Demo · Users & Roles',
  defaultTo: '/app/users',
  icon: Users,
  description: 'Manage staff administrators, strata portfolio managers, committee member logins, and RBAC roles.',
  isDemo: true,
  subModules: [
    { name: 'Demo · All Users', to: '/app/users', icon: Users, isDemo: true },
    { name: 'Demo · Staff & Managers', to: '/app/users?filter=staff', icon: Shield, isDemo: true },
    { name: 'Demo · Committee Members', to: '/app/users?filter=committee', icon: Users, isDemo: true },
  ],
};

// Separate Option 2: Settings (with fully interactive sub-module tabs)
export const SETTINGS_MODULE: PrimaryModule = {
  id: 'settings-module',
  name: 'Demo - Settings',
  sidebarLabel: 'Demo · Settings',
  defaultTo: '/app/settings/rules',
  icon: Settings,
  description: 'Configure statutory interest rules (10% p.a.), state jurisdictions, and electronic banking feeds.',
  isDemo: true,
  subModules: [
    { name: 'Demo · Statutory Rules', to: '/app/settings/rules', icon: Settings, isDemo: true },
    { name: 'Demo · Jurisdictions', to: '/app/settings/jurisdictions', icon: Building2, isDemo: true },
    { name: 'Demo · Banking Feeds', to: '/app/settings/banking', icon: Landmark, isDemo: true },
    { name: 'Demo · GST & Compliance', to: '/app/settings/gst', icon: ShieldCheck, isDemo: true },
  ],
};

/**
 * Helper to identify which primary module is active for any given pathname
 */
export function getActivePrimaryModule(pathname: string): PrimaryModule | undefined {
  // Check users module
  if (pathname.includes('/users')) {
    return USERS_MODULE;
  }

  // Check settings module
  if (pathname.includes('/settings')) {
    return SETTINGS_MODULE;
  }

  // Check exact or sub-module match in PRIMARY_MODULES
  for (const mod of PRIMARY_MODULES) {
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

  // Pathname prefix fallbacks
  if (pathname.includes('/property') || pathname.includes('/properties') || pathname.includes('/assets')) {
    return PRIMARY_MODULES.find((m) => m.id === 'property-management');
  }
  if (
    pathname.includes('/finance') ||
    pathname.includes('/work-orders') ||
    pathname.includes('/requests') ||
    pathname.includes('/planner') ||
    pathname.includes('/inspections') ||
    pathname.includes('/ops-centre')
  ) {
    return PRIMARY_MODULES.find((m) => m.id === 'financial-management');
  }
  if (
    pathname.includes('/operations') ||
    pathname.includes('/suppliers') ||
    pathname.includes('/contacts') ||
    pathname.includes('/dispatch') ||
    pathname.includes('/approvals')
  ) {
    return PRIMARY_MODULES.find((m) => m.id === 'operations-management');
  }
  if (
    pathname.includes('/communication') ||
    pathname.includes('/field') ||
    pathname.includes('/owner-portal') ||
    pathname.includes('/fm-portal')
  ) {
    return PRIMARY_MODULES.find((m) => m.id === 'communication-engagement');
  }
  if (pathname.includes('/reports') || pathname.includes('/sla')) {
    return PRIMARY_MODULES.find((m) => m.id === 'reports-statements');
  }

  return PRIMARY_MODULES[0];
}
