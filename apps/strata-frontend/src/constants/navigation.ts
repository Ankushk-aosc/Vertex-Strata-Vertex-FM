import type React from 'react';
import { LayoutDashboard, Building2, Layers, ShieldCheck, CreditCard, BookOpen, Receipt, DollarSign, Landmark, AlertTriangle, FileCheck, FileText, Briefcase, Wrench, Users, Calendar, MessageSquare, Send, Home, BarChart3, Settings, Shield, Bell } from 'lucide-react';

export interface SubModuleItem {
  name: string;
  to: string;
  icon?: React.ComponentType<{ className?: string }>;
  description?: string;
  /** Permissions that open this screen (any one is enough); empty = every signed-in user. Mirrors the API's @Permission. */
  requires: string[];
}

export interface PrimaryModule {
  id: string;
  name: string;
  sidebarLabel?: string;
  defaultTo: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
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
    subModules: [
      { name: 'Portfolio Dashboard', to: '/app/fm/dashboard', requires: ['strata.report.run'], icon: LayoutDashboard },
      { name: 'Home', to: '/app/home', requires: [], icon: Home },
      { name: 'My Work & Tasks', to: '/app/tasks', requires: [], icon: FileCheck },
      { name: 'Documents Library', to: '/app/documents', requires: ['document.read'], icon: FileText },
      { name: 'AI Draft Reply Review', to: '/app/ai/drafts', requires: ['ai.assistant.use'], icon: MessageSquare },
      { name: 'AI Invoice Extraction', to: '/app/ai/extractions', requires: ['strata.invoice.code'], icon: Receipt },
    ],
  },
  {
    id: 'property-management',
    name: 'Property Management',
    sidebarLabel: 'Properties',
    defaultTo: '/app/property/schemes',
    icon: Building2,
    description: 'Manage schemes, statutory strata roll, lot entitlements, and building insurance compliance.',
    subModules: [
      { name: 'Schemes', to: '/app/property/schemes', requires: ['strata.scheme.read'], icon: Building2 },
      { name: 'Strata Roll & Lots', to: '/app/property/roll', requires: ['strata.scheme.read'], icon: Layers },
      { name: 'Lot Detail & Ledger', to: '/app/property/lot-ledger', requires: ['strata.ledger.read'], icon: FileText },
      { name: 'Insurance & Compliance', to: '/app/property/compliance', requires: ['strata.insurance.manage'], icon: ShieldCheck },
    ],
  },
  {
    id: 'financial-management',
    name: 'Financial Management',
    sidebarLabel: 'Financials',
    defaultTo: '/app/finance/budgets',
    icon: CreditCard,
    description: 'Statutory trust accounting, budgets, levy runs, banking reconciliation, arrears, and accounts payable.',
    subModules: [
      { name: 'Budgets & Funds', to: '/app/finance/budgets', requires: ['strata.budget.edit'], icon: BookOpen },
      { name: 'Levy Schedules & Runs', to: '/app/finance/levies', requires: ['strata.ledger.read'], icon: Receipt },
      { name: 'Receipts & Payments', to: '/app/finance/receipts', requires: ['strata.ledger.read'], icon: DollarSign },
      { name: 'Bank Reconciliation', to: '/app/finance/bank-rec', requires: ['strata.bank.reconcile'], icon: Landmark },
      { name: 'Arrears & Recovery', to: '/app/finance/arrears', requires: ['strata.arrears.manage'], icon: AlertTriangle },
      { name: 'Invoices & AP', to: '/app/finance/invoices', requires: ['strata.invoice.code'], icon: FileCheck },
      { name: 'Trust General Ledger', to: '/app/finance/gl', requires: ['strata.ledger.read'], icon: FileText },
      { name: 'Term Deposits', to: '/app/finance/term-deposits', requires: ['strata.ledger.read'], icon: Landmark },
    ],
  },
  {
    id: 'operations-management',
    name: 'Operations & Management',
    sidebarLabel: 'Operations',
    defaultTo: '/app/operations/works',
    icon: Briefcase,
    description: 'Procurement quotes, work orders, approved contractor network, and formal meetings with digital voting.',
    subModules: [
      { name: 'Works & Procurement', to: '/app/operations/works', requires: ['strata.workorder.manage'], icon: Wrench },
      { name: 'Suppliers & Trades', to: '/app/operations/suppliers', requires: ['supplier.manage'], icon: Users },
      { name: 'Meetings & Voting', to: '/app/operations/meetings', requires: ['strata.meeting.manage'], icon: Calendar },
    ],
  },
  {
    id: 'communication-engagement',
    name: 'Communication & Engagement',
    sidebarLabel: 'Communications',
    defaultTo: '/app/communication/comms',
    icon: MessageSquare,
    description: 'Audience broadcasts, interactive resident & owner portal, and automated compliance notifications.',
    subModules: [
      { name: 'Communications', to: '/app/communication/comms', requires: ['strata.campaign.send'], icon: Send },
      { name: 'Owner Portal PWA', to: '/app/communication/portal', requires: ['strata.wall.post', 'strata.vote.cast'], icon: Home },
      { name: 'Notifications', to: '/app/communication/notifications', requires: [], icon: Bell },
    ],
  },
  {
    id: 'reports-statements',
    name: 'Reports & Statements',
    sidebarLabel: 'Reports',
    defaultTo: '/app/reports/aged-debtors',
    icon: BarChart3,
    description: 'Statutory aged debtors reports, fund balance sheets, income & expenditure, and roll registers.',
    subModules: [
      { name: 'Aged Debtors (RPT-ST-01)', to: '/app/reports/aged-debtors', requires: ['strata.report.run'], icon: FileText },
      { name: 'All Statements', to: '/app/reports/statements', requires: ['strata.report.run'], icon: BarChart3 },
      { name: 'Fund Balance Sheet', to: '/app/reports/statements?tab=balance', requires: ['strata.report.run'], icon: Landmark },
      { name: 'Income & Expenditure', to: '/app/reports/statements?tab=income', requires: ['strata.report.run'], icon: DollarSign },
      { name: 'Strata Roll Ledger', to: '/app/reports/statements?tab=roll', requires: ['strata.report.run'], icon: Layers },
    ],
  },
];

// Separate Option 1: Users & Roles
export const USERS_MODULE: PrimaryModule = {
  id: 'users-module',
  name: 'Users & Roles',
  sidebarLabel: 'Users & Roles',
  defaultTo: '/app/users',
  icon: Users,
  description: 'Manage staff administrators, strata portfolio managers, committee member logins, and RBAC roles.',
  subModules: [
    { name: 'All Users', to: '/app/users', requires: ['platform.user.manage'], icon: Users },
    { name: 'Staff & Managers', to: '/app/users?filter=staff', requires: ['platform.user.manage'], icon: Shield },
    { name: 'Committee Members', to: '/app/users?filter=committee', requires: ['platform.user.manage'], icon: Users },
  ],
};

// Separate Option 2: Settings (with fully interactive sub-module tabs)
export const SETTINGS_MODULE: PrimaryModule = {
  id: 'settings-module',
  name: 'Settings',
  sidebarLabel: 'Settings',
  defaultTo: '/app/settings/rules',
  icon: Settings,
  description: 'Configure statutory interest rules (10% p.a.), state jurisdictions, and electronic banking feeds.',
  subModules: [
    { name: 'Organisation & Audit', to: '/app/settings/rules', requires: ['platform.settings.manage', 'platform.audit.read'], icon: Settings },
    { name: 'Jurisdictions', to: '/app/settings/jurisdictions', requires: ['strata.scheme.read'], icon: Building2 },
    { name: 'Bank Accounts', to: '/app/settings/banking', requires: ['strata.bank.reconcile'], icon: Landmark },
    { name: 'GST & Compliance', to: '/app/settings/gst', requires: ['strata.scheme.read'], icon: ShieldCheck },
  ],
};

type Can = (permission: string) => boolean;

/** The sub-modules this user may open (the API would answer 403 for the rest, so they are not shown at all). */
export function allowedSubModules(mod: PrimaryModule, can: Can): SubModuleItem[] {
  return (mod.subModules ?? []).filter((s) => s.requires.length === 0 || s.requires.some((p) => can(p)));
}

/** Where a module's sidebar entry should land: its first sub-module this user may open, or undefined to hide it. */
export function moduleEntry(mod: PrimaryModule, can: Can): string | undefined {
  return allowedSubModules(mod, can)[0]?.to;
}

/** The first screen this user may open (used for the landing redirect). */
export function firstAllowedPath(can: Can): string {
  for (const mod of [...PRIMARY_MODULES, USERS_MODULE, SETTINGS_MODULE]) {
    const to = moduleEntry(mod, can);
    if (to) return to;
  }
  return '/app/tasks';
}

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
