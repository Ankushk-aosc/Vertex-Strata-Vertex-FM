/**
 * Vertex Strata app: its menu and routes (docs/08-ux/INFORMATION_ARCHITECTURE.md). Deployed on its own domain
 * (STRATA_APP_URL, e.g. https://strata.<domain>). Everything shared — sign-in, tenant context, the shell, shared
 * suppliers/approvals/settings — comes from @vertex/web-platform; nothing FM-specific lives in this app.
 * Strata screens (VX-063, VX-065) are added here under /app/strata/*, /portal and /pay.
 */
import { ApprovalsPage, type ProductDefinition, SuppliersPage, appPage, areaPage, visibleMenu } from '@vertex/web-platform';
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
import { SoonPage } from './shell/SoonPage';
import { StrataShell } from './shell/StrataShell';
import { StrataSignIn } from './shell/StrataSignIn';
import { STRATA_SECTIONS } from './shell/strata-nav';

/** Roles whose Strata work is in the owner portal, not the staff console. */
const PORTAL_ROLES = new Set(['owner', 'occupier', 'committee_member']);

export const strataProduct: ProductDefinition = {
  product: 'strata',
  // Approved frontend (FE-01): its information architecture, shell and sign-in page.
  sections: STRATA_SECTIONS,
  shell: StrataShell,
  loginScreen: StrataSignIn,
  // Owners, occupiers and committee members use the owner portal; staff start on their first module (approved IA).
  homeFor: (me) => {
    const roles = (me.roles ?? []).map((r) => r.role);
    if (roles.length > 0 && roles.every((r) => r && PORTAL_ROLES.has(r))) return '/portal';
    return visibleMenu(me, STRATA_SECTIONS)[0]?.items[0]?.to;
  },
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
      appPage(parents, '/strata/soon/$feature', SoonPage),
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
