/**
 * Vertex Strata app: its menu and routes (docs/08-ux/INFORMATION_ARCHITECTURE.md). Deployed on its own domain
 * (STRATA_APP_URL, e.g. https://strata.<domain>). Everything shared — sign-in, tenant context, the shell, shared
 * suppliers/approvals/settings — comes from @vertex/web-platform; nothing FM-specific lives in this app.
 * Strata screens (VX-063, VX-065) are added here under /app/strata/*, /portal and /pay.
 */
import { ApprovalsPage, type ProductDefinition, SuppliersPage, appPage, areaPage } from '@vertex/web-platform';
import { StrataDashboardPage } from './dashboard';
import { ReportsPage } from './reports';
import { ArrearsPage, LeviesPage } from './levies-arrears';
import { OwnersPage, SchemeDetailPage, SchemesPage } from './schemes';
import { LedgerPage } from './ledger';
import { BankingPage, InvoicesPage, ReceiptsPage } from './strata-screens';
import { CommsPage } from './comms';
import { InsurancePage } from './insurance';
import { MeetingsPage } from './meetings';
import { PayPage } from './pay';
import { PortalPage } from './portal';
import { WorksPage } from './works';

export const strataProduct: ProductDefinition = {
  product: 'strata',
  sections: [
    {
      id: 'strata',
      label: 'Strata',
      products: ['strata'],
      items: [
        { label: 'Dashboard', to: '/app/strata/dashboard', icon: 'dashboard', anyOf: ['strata.report.run'] },
        { label: 'Schemes', to: '/app/strata/schemes', icon: 'building', anyOf: ['strata.scheme.read'] },
        { label: 'Owners', to: '/app/strata/owners', icon: 'users', anyOf: ['strata.contact.manage'] },
        { label: 'Levies', to: '/app/strata/levies', icon: 'receipt', anyOf: ['strata.levy.issue', 'strata.budget.edit'] },
        { label: 'Receipts', to: '/app/strata/receipts', icon: 'wallet', anyOf: ['strata.payment.create'] },
        { label: 'Banking & reconciliation', to: '/app/strata/banking', icon: 'landmark', anyOf: ['strata.bank.reconcile'] },
        { label: 'Arrears', to: '/app/strata/arrears', icon: 'alarm', anyOf: ['strata.arrears.manage'] },
        { label: 'Invoices & payment batches', to: '/app/strata/invoices', icon: 'invoice', anyOf: ['strata.invoice.code'] },
        { label: 'Works', to: '/app/strata/works', icon: 'wrench', anyOf: ['strata.workorder.manage'] },
        { label: 'Meetings', to: '/app/strata/meetings', icon: 'calendar', anyOf: ['strata.meeting.manage'] },
        { label: 'Comms', to: '/app/strata/comms', icon: 'megaphone', anyOf: ['strata.campaign.send'] },
        { label: 'Insurance & compliance', to: '/app/strata/insurance', icon: 'shield', anyOf: ['strata.insurance.manage'] },
        { label: 'Reports', to: '/app/strata/reports', icon: 'report', anyOf: ['strata.report.run'] },
        { label: 'Ledger', to: '/app/strata/ledger', icon: 'ledger', anyOf: ['strata.ledger.read'] },
      ],
    },
  ],
  routes: (parents) => ({
    app: [
      appPage(parents, '/strata/dashboard', StrataDashboardPage),
      appPage(parents, '/strata/schemes', SchemesPage),
      appPage(parents, '/strata/schemes/$schemeId', SchemeDetailPage),
      appPage(parents, '/strata/owners', OwnersPage),
      appPage(parents, '/strata/levies', LeviesPage),
      appPage(parents, '/strata/receipts', ReceiptsPage),
      appPage(parents, '/strata/banking', BankingPage),
      appPage(parents, '/strata/arrears', ArrearsPage),
      appPage(parents, '/strata/invoices', InvoicesPage),
      appPage(parents, '/strata/works', WorksPage),
      appPage(parents, '/strata/meetings', MeetingsPage),
      appPage(parents, '/strata/comms', CommsPage),
      appPage(parents, '/strata/insurance', InsurancePage),
      appPage(parents, '/strata/reports', ReportsPage),
      appPage(parents, '/strata/ledger', LedgerPage),
      appPage(parents, '/common/approvals', ApprovalsPage),
      appPage(parents, '/common/suppliers', SuppliersPage),
    ],
    root: [
      // Owner portal (BACKEND_AUDIT M6) and the public pay-link page (no session; the token authorises).
      areaPage(parents, '/portal', PortalPage),
      areaPage(parents, '/pay/$token', PayPage, { public: true }),
    ],
  }),
};
