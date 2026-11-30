import {
  type AuditEvent,
  type NotificationItem,
  type User,
  type Tenant,
} from '../types/common';
import { type AISettings } from '../types/ai';

export const mockTenant: Tenant = {
  id: 'tenant-001',
  name: 'Vertex Strata Management',
  brandColor: '#00B5A4',
  currencySymbol: '$',
  dateFormat: 'dd/MM/yyyy',
  timeZone: 'Australia/Sydney',
};

export const mockCurrentUser: User = {
  id: 'usr-001',
  name: 'Ishika Bhatia',
  email: 'i.bhatia@vertexstrata.com.au',
  role: 'tenant_admin',
  permissions: ['*'],
  tenantId: 'tenant-001',
};

export const mockAISettings: AISettings = {
  enabledFeatures: {
    assistant: true,
    draftReply: true,
    invoiceExtraction: true,
    autoTriage: true,
  },
  monthlyBudgetCents: 50000,
  monthSpendCents: 18450,
  retentionDays: 90,
  queriesPerDayAvg: 42,
  draftAcceptanceRatePct: 88,
  citationCoveragePct: 94,
};

export const mockAuditEvents: AuditEvent[] = [
  {
    id: 'aud-001',
    time: '2026-11-24T09:15:00Z',
    actor: 'Ishika Bhatia',
    actorRole: 'tenant_admin',
    action: 'APPROVE_LEVY_RUN',
    entity: 'LevyRun',
    entityId: 'LR-2026-Q4',
    changes: 'Approved Q4 2026 levy run for 42 schemes, total $1,284,500',
  },
  {
    id: 'aud-002',
    time: '2026-11-24T08:30:00Z',
    actor: 'System',
    actorRole: 'system',
    action: 'AUTO_NOTICE',
    entity: 'Owner',
    entityId: 'OWN-00291',
    changes: 'Automated levy notice dispatched — 90-day overdue threshold reached',
  },
  {
    id: 'aud-003',
    time: '2026-11-23T16:45:00Z',
    actor: 'Dave Vance',
    actorRole: 'strata_mgr',
    action: 'APPROVE_INVOICE',
    entity: 'Invoice',
    entityId: 'INV-8841',
    changes: 'Approved contractor invoice $3,850.00 — Pacific Heights Complex',
  },
];

export const mockNotifications: NotificationItem[] = [
  {
    id: 'notif-01',
    title: 'Levy Run Approved',
    message: 'Q4 2026 levy run approved and notices dispatched to all owners.',
    time: '15m ago',
    read: false,
    type: 'info',
    link: '/app/finance/levies',
  },
  {
    id: 'notif-02',
    title: 'Arrears Warning',
    message: 'Airflow Systems Australia — overdue levy payment exceeds 90 days.',
    time: '1h ago',
    read: false,
    type: 'warning',
    link: '/app/finance/arrears',
  },
  {
    id: 'notif-03',
    title: 'AGM Notice Sent',
    message: 'Annual General Meeting notice distributed to all lot owners.',
    time: '3h ago',
    read: true,
    type: 'info',
    link: '/app/operations/meetings',
  },
];
