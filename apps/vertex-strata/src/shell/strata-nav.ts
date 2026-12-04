/**
 * Vertex Strata information architecture from the approved frontend (FE-01): primary modules in the sidebar and
 * their sub-modules as horizontal tabs. Every item points at a real, API-backed screen and is shown only to users
 * holding one of its permissions (the platform's visibleMenu). Items the approved design shows but the backend does
 * not provide yet point at /app/strata/soon/<feature> and say so; they never show sample data.
 */
import type { MenuSection } from '@vertex/web-platform';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckSquare,
  CreditCard,
  DollarSign,
  FileCheck,
  FileText,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  MessageSquare,
  Receipt,
  Send,
  Settings,
  ShieldCheck,
  Upload,
  History,
  Users,
  Wrench,
} from 'lucide-react';

export interface ModuleMeta {
  /** Module title shown above the tabs. */
  name: string;
  /** Short sidebar label. */
  sidebarLabel: string;
  description: string;
  icon: LucideIcon;
}

/** Features the approved design shows that have no API yet (QA-D01, QA-D20). */
export const SOON: Record<string, { title: string; detail: string }> = {
  tasks: { title: 'My work & tasks', detail: 'A task board needs the tasks API, which is not built yet.' },
  documents: { title: 'Documents library', detail: 'Documents are attached to schemes, lots and invoices on their own screens; a library view is not built yet.' },
  'ai-drafts': { title: 'AI draft reply review', detail: 'AI drafts need an AI provider (product decision D-15) and the POST /ai/drafts API, which are not available yet.' },
  'ai-extractions': { title: 'AI invoice extraction', detail: 'AI extraction needs an AI provider (product decision D-15), which is not configured.' },
  'term-deposits': { title: 'Term deposits', detail: 'Term deposits need a bank-feed integration, which is not built yet.' },
};

export const soonPath = (feature: keyof typeof SOON) => `/app/strata/soon/${feature}`;

export const STRATA_SECTIONS: MenuSection[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    products: ['strata'],
    items: [
      { label: 'Portfolio dashboard', to: '/app/strata/dashboard', anyOf: ['strata.report.run'] },
      { label: 'My work & tasks', to: soonPath('tasks'), anyOf: ['task.manage'] },
      { label: 'Documents library', to: soonPath('documents'), anyOf: ['document.read'] },
      { label: 'AI draft replies', to: soonPath('ai-drafts'), anyOf: ['ai.draft.create'] },
      { label: 'AI invoice extraction', to: soonPath('ai-extractions'), anyOf: ['ai.draft.create'] },
    ],
  },
  {
    id: 'property',
    label: 'Property management',
    products: ['strata'],
    items: [
      { label: 'Schemes', to: '/app/strata/schemes', anyOf: ['strata.scheme.read'] },
      { label: 'Owners & contacts', to: '/app/strata/owners', anyOf: ['strata.contact.manage'] },
      { label: 'Lot ledger', to: '/app/strata/ledger', anyOf: ['strata.ledger.read'] },
      { label: 'Insurance & compliance', to: '/app/strata/insurance', anyOf: ['strata.insurance.manage'] },
    ],
  },
  {
    id: 'finance',
    label: 'Financial management',
    products: ['strata'],
    items: [
      { label: 'Budgets & levies', to: '/app/strata/levies', anyOf: ['strata.levy.issue', 'strata.budget.edit'] },
      { label: 'Receipts', to: '/app/strata/receipts', anyOf: ['strata.payment.create'] },
      { label: 'Bank reconciliation', to: '/app/strata/banking', anyOf: ['strata.bank.reconcile'] },
      { label: 'Arrears & recovery', to: '/app/strata/arrears', anyOf: ['strata.arrears.manage'] },
      { label: 'Invoices & payment batches', to: '/app/strata/invoices', anyOf: ['strata.invoice.code'] },
      { label: 'Term deposits', to: soonPath('term-deposits'), anyOf: ['strata.bank.reconcile'] },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    products: ['strata'],
    items: [
      { label: 'Works & procurement', to: '/app/strata/works', anyOf: ['strata.workorder.manage'] },
      { label: 'Suppliers & trades', to: '/app/common/suppliers', anyOf: ['supplier.manage'] },
      { label: 'Approvals', to: '/app/common/approvals', anyOf: ['strata.invoice.approve', 'strata.budget.approve'] },
      { label: 'Meetings & voting', to: '/app/strata/meetings', anyOf: ['strata.meeting.manage'] },
    ],
  },
  {
    id: 'communication',
    label: 'Communications',
    products: ['strata'],
    items: [{ label: 'Communications', to: '/app/strata/comms', anyOf: ['strata.campaign.send'] }],
  },
  {
    id: 'reports',
    label: 'Reports',
    products: ['strata'],
    items: [{ label: 'Reports & statements', to: '/app/strata/reports', anyOf: ['strata.report.run'] }],
  },
];

export const MODULE_META: Record<string, ModuleMeta> = {
  dashboard: { name: 'Dashboard', sidebarLabel: 'Dashboard', icon: LayoutDashboard, description: 'Portfolio overview: trust cash, collection rate, arrears and the work waiting for you.' },
  property: { name: 'Property management', sidebarLabel: 'Properties', icon: Building2, description: 'Schemes, the strata roll, owners and lot entitlements, lot ledgers, insurance and compliance.' },
  finance: { name: 'Financial management', sidebarLabel: 'Financials', icon: CreditCard, description: 'Budgets and levy runs, receipts, bank reconciliation, arrears and accounts payable from the trust ledger.' },
  operations: { name: 'Operations & management', sidebarLabel: 'Operations', icon: Briefcase, description: 'Works and procurement, approved suppliers, approvals, and meetings with voting.' },
  communication: { name: 'Communication & engagement', sidebarLabel: 'Communications', icon: MessageSquare, description: 'Campaigns to owners and residents, and the scheme noticeboard.' },
  reports: { name: 'Reports & statements', sidebarLabel: 'Reports', icon: BarChart3, description: 'Aged debtors, owner statements, levy register, fund balances and income & expenditure.' },
  settings: { name: 'Administration', sidebarLabel: 'Administration', icon: Settings, description: 'Users and roles, tenant settings, imports and the audit log.' },
};

/** Tab icons by path, for the sub-module tabs (decorative). */
export const TAB_ICONS: Record<string, LucideIcon> = {
  '/app/strata/dashboard': LayoutDashboard,
  [soonPath('tasks')]: CheckSquare,
  [soonPath('documents')]: FileText,
  [soonPath('ai-drafts')]: MessageSquare,
  [soonPath('ai-extractions')]: Receipt,
  '/app/strata/schemes': Building2,
  '/app/strata/owners': Users,
  '/app/strata/ledger': BookOpen,
  '/app/strata/insurance': ShieldCheck,
  '/app/strata/levies': Receipt,
  '/app/strata/receipts': DollarSign,
  '/app/strata/banking': Landmark,
  '/app/strata/arrears': AlertTriangle,
  '/app/strata/invoices': FileCheck,
  [soonPath('term-deposits')]: Landmark,
  '/app/strata/works': Wrench,
  '/app/common/suppliers': Users,
  '/app/common/approvals': CheckSquare,
  '/app/strata/meetings': Calendar,
  '/app/strata/comms': Send,
  '/app/strata/reports': BarChart3,
  '/app/settings/users': Users,
  '/app/settings/tenant': Settings,
  '/app/settings/imports': Upload,
  '/app/settings/audit': History,
};

/** True for an item whose feature is not built yet. */
export const isSoon = (to: string) => to.startsWith('/app/strata/soon/');
