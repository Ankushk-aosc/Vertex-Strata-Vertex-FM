/**
 * Vertex Strata app: its menu and routes (docs/08-ux/INFORMATION_ARCHITECTURE.md). Deployed on its own domain
 * (STRATA_APP_URL, e.g. https://strata.<domain>). Everything shared — sign-in, tenant context, the shell, shared
 * suppliers/approvals/settings — comes from @vertex/web-platform; nothing FM-specific lives in this app.
 * Strata screens (VX-063, VX-065) are added here under /app/strata/*, /portal and /pay.
 */
import { type ProductDefinition, appPage, placeholderArea, portalPage } from '@vertex/web-platform';
import { AgedDebtorsPage, StrataDashboardPage } from './dashboard';
import { InvoicesPage } from './invoices';
import { AiEvalPage } from './ai-eval';
import { OwnerPortal } from './owner-portal';
import { OwnerEmailDraftsPage } from './email-drafts';

export const strataProduct: ProductDefinition = {
  product: 'strata',
  sections: [
    {
      id: 'strata',
      label: 'Strata',
      products: ['strata'],
      items: [
        { label: 'Dashboard', to: '/app/strata/dashboard', anyOf: ['strata.report.run'] },
        { label: 'Schemes', to: '/app/strata/schemes', anyOf: ['strata.scheme.read'] },
        { label: 'Levies', to: '/app/strata/levies', anyOf: ['strata.levy.issue', 'strata.budget.edit'] },
        { label: 'Receipts', to: '/app/strata/receipts', anyOf: ['strata.payment.create'] },
        { label: 'Banking & reconciliation', to: '/app/strata/banking', anyOf: ['strata.bank.reconcile'] },
        { label: 'Arrears', to: '/app/strata/arrears', anyOf: ['strata.arrears.manage'] },
        { label: 'Invoices & payment batches', to: '/app/strata/invoices', anyOf: ['strata.invoice.code', 'strata.invoice.approve', 'strata.payment_batch.submit'] },
        { label: 'Works', to: '/app/strata/works', anyOf: ['strata.workorder.manage'] },
        { label: 'Meetings', to: '/app/strata/meetings', anyOf: ['strata.meeting.manage'] },
        { label: 'Comms', to: '/app/strata/comms', anyOf: ['strata.campaign.send'] },
        { label: 'Owner email replies', to: '/app/strata/email-drafts', anyOf: ['ai.draft.create'] },
        { label: 'Reports', to: '/app/strata/reports', anyOf: ['strata.report.run'] },
        { label: 'Ledger', to: '/app/strata/ledger', anyOf: ['strata.ledger.read', 'strata.journal.post'] },
      ],
    },
  ],
  routes: (parents) => ({
    app: [
      appPage(parents, '/strata/dashboard', StrataDashboardPage),
      appPage(parents, '/strata/reports', AgedDebtorsPage),
      appPage(parents, '/strata/invoices', InvoicesPage),
      appPage(parents, '/settings/ai-eval', AiEvalPage),
      appPage(parents, '/strata/email-drafts', OwnerEmailDraftsPage),
    ],
    root: [
      // Owner portal PWA (VX-065) and the public pay-link page (no session; the token authorises).
      portalPage(parents, '/portal', OwnerPortal),
      portalPage(parents, '/portal/$schemeId', OwnerPortal),
      placeholderArea(parents, '/pay/$token', 'Pay levy', { public: true }),
    ],
  }),
};
