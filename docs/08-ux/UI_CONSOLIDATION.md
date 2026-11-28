# UI/UX consolidation: separately built Strata and FM frontends

Status: IN PROGRESS. Started 2026-11-27 on branch `step/ux-01-design-system-shell`.

## Sources

| Source | What it is |
|---|---|
| `apps/vertex-strata`, `apps/vertex-fm` | The canonical apps: TanStack Router, React Query, typed OpenAPI client, Keycloak OIDC + PKCE, server-backed permission gates, component + axe tests. Plain Tailwind with no design tokens or icons, and no mobile navigation. |
| ZIP `vertex-strata 2.zip` | A separately built Strata UI prototype (React Router, Context state). It calls 3 real API endpoints (`/strata/schemes`, `/strata/dashboard`, `/strata/reports/aged-debtors`); everything else is mock data. Login is cosmetic, there are no permission checks and no tests. |
| ZIP `Vertex_FM_Frontend2.zip` | A separately built FM UI prototype with the same design system. It calls 8 real work-order, Ops Centre and analytics endpoints; everything else is mock data. Login is cosmetic, there are no permission checks and its tests are stubs. |

Both ZIPs were extracted under `tmp/` (git- and lint-ignored) and only read; none of their code was run. Their `docs/` folders are older copies of this repo's docs (113/121 and 129/137 files byte-identical; the rest older here-than-main) and add no UX spec.

## Decision

**Keep the canonical apps' architecture and behaviour. Adopt the ZIPs' visual design.**

The ZIPs are better at look and layout: a brand palette, Inter type, lucide icons, a navy sidebar with icons, a top bar with breadcrumbs, a mobile off-canvas menu, a skip link, KPI tiles and charts. They are worse at everything that makes a screen real: data, auth, permissions, error handling, tests, accessibility of dialogs. So nothing is copied wholesale; each ZIP piece is re-expressed inside the existing structure:

- Design tokens and base styles go to `packages/shared-ui` once, and both apps load them.
- The app shell lives in `packages/web-platform/src/shell.tsx` (shared by both apps), not one copy per app.
- Screens stay one per workflow in their current files. No `*-v2` or duplicate screens.

Rules kept from CLAUDE.md: no mock data presented as real, no fake integrations, CSP not weakened (fonts are bundled because the CSP has `font-src 'self'`; the ZIPs' Google Fonts link would be blocked).

## Shared design system and shell

| ZIP item | Target | Decision |
|---|---|---|
| `tailwind.config.js` brand palette, shadows, radii | `packages/shared-ui/tailwind-preset.js`, used by both apps' `tailwind.config.js` | **Adopt.** One preset instead of two copies. |
| `src/styles/index.css` CSS variables, focus ring, scrollbars | `packages/shared-ui/src/theme.css`, imported by both apps' `index.css` | **Adopt** the variables and the visible focus ring. The half-built `.dark` block is dropped: nothing toggles it and the ZIPs' screens are light-only. |
| Inter + JetBrains Mono via Google Fonts | `@fontsource-variable/inter`, bundled | **Adopt Inter, bundled.** Google Fonts would break under the production CSP. Mono font not needed yet. |
| lucide-react icons | `packages/web-platform`, `packages/shared-ui` | **Adopt.** Icons are `aria-hidden`, so accessible names don't change. |
| `AppShell`, `Sidebar`, `TopBar` | `packages/web-platform/src/shell.tsx` | **Adopt the look**: navy sidebar with icons and section headings, active-item highlight, top bar card, skip link, mobile off-canvas menu with backdrop and Escape to close. **Keep** the real tenant switcher (Radix dropdown + `/me/tenant-switch`), the licence-aware "Open other product" link, the live unread count, the real user name and Sign out. |
| `Breadcrumbs` | `shell.tsx` | **Adopt**, derived from the real permission-filtered menu instead of a hard-coded registry. |
| `navigation.ts` module registry with "DEMO" pills | `menu.ts` + each app's `product.tsx` | **Reject the registry; adopt icons on items.** The real menu is already data-driven and permission-filtered. "DEMO" pills are not used: an item is either a real screen or not in the menu. |
| `GlobalSearchModal` (Ctrl/Cmd+K) | Later step | **Defer.** The API has permission-scoped search (`platform/search`) but no OpenAPI route is wired into the client yet; a search box over mock data would be fake. |
| `AssistantDrawer` | Later step (S8) | **Defer.** Plan step S8 builds the AI panel on the labelled demo provider with real authz. The ZIP drawer returns scripted replies. |
| `NotificationCentre` | Later step (S3) | **Defer.** S3 builds the notification centre on the real API. The bell keeps the live unread count. |
| `LoginPage` (email/password, OTP, SSO buttons) | `router.tsx` `/login` | **Adopt the branded layout only.** Sign-in stays a redirect to Keycloak (OIDC + PKCE); password and OTP fields would bypass it. |
| `FieldLayout` (technician phone frame) | S6 | **Defer** with the technician app. |

## Shared components

| ZIP component | Canonical equivalent | Decision |
|---|---|---|
| `StatusBadge`, `PriorityBadge` | `shared-ui/status.tsx` `StatusBadge` | **Restyle** the canonical one with the brand status colours. Its status-family mapping and tests stay. |
| `UXStates` (EmptyState, ErrorState, Skeleton, ConflictBanner) | `shared-ui/states.tsx` | **Restyle** the canonical ones (they handle Problem details, trace ids and retry, which the ZIP's don't). |
| `KPITile` | none | **Adopt** as a new `shared-ui` component, fed by real dashboard data. |
| `ChartCard` + recharts | none | **Adopt in the screen step** for real dashboard data only. |
| `DataTable`, `FilterBar` | `shared-ui/data-table.tsx` (cursor paging, server sort) | **Restyle** the canonical table. The ZIP table sorts and pages in memory over mock rows. |
| `ConfirmDialog` | `shared-ui/states.tsx` `ConfirmDialog` | **Keep canonical**, restyled. The ZIP's has no `role="dialog"` or focus handling. |
| `MoneyText`, `MoneyInput`, `DocumentUploader`, `PhotoCapture`, `EntityHeader`, `SLAClock`, `ApprovalCard`, `Timeline` | `shared-ui` equivalents exist except `Timeline` | **Keep canonical**, restyle where used. `Timeline` deferred to the audit log (S3). |
| `RRuleBuilder`, `DateRangePicker`, `StepUpMFADialog`, `OfflineBanner` | none | **Defer** to the steps whose backend flows need them (PPM edit, reports, step-up, technician offline). |
| Create-* modals (FM ZIP) | none | **Defer per screen**: adopt only where the API has the create route. |

## Strata screens

| ZIP page | Canonical screen | Decision |
|---|---|---|
| `StrataDashboard` (hero, KPIs, Recharts trends) | `dashboard.tsx` `StrataDashboardPage` (real `/strata/dashboard`) | **Restyle** with KPI tiles from the real response. Trend charts only for series the API returns; the ZIP's 6M/1Y/2Y trends come from demo fallbacks. |
| `AgedDebtors` (CSV export, live indicator) | `dashboard.tsx` `AgedDebtorsPage` | **Restyle.** CSV comes from the API's own `format=csv`, not a client-built Blob. |
| `PropertyManagement` schemes / roll / lots | `schemes.tsx` | **Restyle.** Compliance and insurance tabs: **reject for now** as scheme tabs; the register API now exists (BACKEND_AUDIT M5) and has its own screen, Strata → Insurance & compliance (`insurance.tsx`). |
| `FinancialManagement` budgets, levies, receipts, bank rec, arrears, invoices, GL | `levies-arrears.tsx`, `strata-screens.tsx`, `ledger.tsx` | **Restyle** each real screen. |
| `TermDeposits` | none | **Reject for now:** no term-deposit API (PLANNED). |
| `OperationsManagement` works, suppliers, meetings | menu items Works, Meetings; shared Suppliers | **Reject for now:** no works or meetings API. Suppliers screen belongs to the shared section, built on the real supplier API in a later step. |
| `CommunicationEngagement` campaigns, wall | menu item Comms | **Reject for now:** no comms API. |
| `OwnerPortal` | `/portal`, `/pay/$token` placeholders | **Defer** to S5 (owner portal + pay link, backend exists for pay links). |
| `ReportsAdministration` statements, users, settings | Reports; shared Settings | **Defer:** only Aged Debtors has an API report today; Users/Settings are S3. |
| `HomeLanding`, `DocumentsLibrary`, `TasksBoard`, AI drafts and extractions | Home; S3; S8 | Home **restyled**; the rest **deferred** to S3/S8. |
| Never-routed files (`LevyEngine`, `BankingReconciliation`, `MeetingsVoting`, etc.) | none | **Reject:** dead code in the ZIP. |
| `generateCertificateImage.ts` | none | **Reject:** it draws a certificate of currency client-side with no insurance data behind it. |

## FM screens

| ZIP page | Canonical screen | Decision |
|---|---|---|
| `FMDashboard` | none (FM home is the Ops Centre) | **Fold into** Ops Centre restyle using real `/fm/ops-centre` figures. |
| `OpsCentre`, `FMAnalytics` | `ops-analytics.tsx` | **Restyle** with KPI tiles and charts over the real responses. |
| `TriageQueue`, `WorkOrdersList`, `WorkOrderDetail` | `fm-screens.tsx` `RequestsPage`, `work-orders.tsx` | **Restyle.** The ZIP's `mapApiWorkOrderToUI` invents a default NTE and an SLA percentage; not adopted. |
| `DispatchBoard` | `dispatch.tsx` | **Restyle.** |
| `PPMPlans` + `AnnualWorkloadHeatmap`, `AssetRegister`, `AssetDetail`, `LifecyclePlanner`, `PropertiesList` | `fm-screens.tsx` | **Restyle**; heatmap adopted over the real 52-week planner data. |
| `LocationTree`, `CRMContacts`, `InspectionsRegister`, `SLAPolicies` | none | **Reject for now:** location tree has an API (register) but no screen in scope; CRM, inspections and SLA-policy admin are PLANNED. |
| `SuppliersList`, `FMApprovals` | shared Suppliers, Approvals | **Built (UX-04)** as one shared screen each in `packages/web-platform`, on the real supplier, compliance and approvals APIs. |
| `FieldJobList`, `FieldJobExecution`, `FieldAssetCapture`, `FMCustomerPortal`, `ContractorPortal` | `/field`, `/fm-portal` placeholders | **Defer** to S6. |
| `offlineSync.ts` (never posts) | none | **Reject:** marks events synced without sending them. |

## Notes on UX-01

- **Neutrals:** existing screens use Tailwind `slate`. The preset retints `slate` to the brand's blue-grey neutrals (slate-900 = navy), so every screen moves to the brand palette before its own restyle. Text shades keep at least 4.5:1 contrast on white.
- **Status colours:** the ZIPs' success, warning and error hues are too light for text on white; the preset uses darker shades of the same hues for text and keeps the light tints for backgrounds.
- **Login:** sign-in is a redirect to Keycloak, so the app's `/login`, callback and loading screens get the branded split layout with a status line. The ZIPs' full login form (email, password, OTP, SSO buttons) belongs in a Keycloak login theme: follow-up, NOT STARTED.
- **Mobile:** below 1024 px the sidebar is hidden and opens from the top bar's menu button (`aria-expanded`, `aria-controls`); it closes on Escape, backdrop click or navigation.

## Removed demo content

The ZIPs contain a real person's name, photo (`ishika-avatar.png`) and email in mock data and a pre-filled login. None of that is copied.

## Progress

| Step | Scope | Status |
|---|---|---|
| UX-01 | Design tokens, bundled font, icons, shared shell, login, home and system pages, shared-ui restyle | PARTIAL: built and tested (typecheck, lint, all package tests, both app builds); not yet checked in a running browser |
| UX-02 | Strata screens restyle, KPI tiles and charts on real data | PARTIAL: dashboard (hero, KPI tiles, arrears-ageing bars, top schemes, needs-attention), Aged Debtors (total tiles, API CSV/PDF download), and shared vx-* buttons, inputs, tables, cards on every Strata screen. Built and tested; not yet checked in a running browser. Charts are CSS bars, not Recharts: the data is a few categorical amounts and the API returns no history, so no trend chart. |
| UX-03 | FM screens restyle, KPI tiles, charts and planner heatmap on real data | PARTIAL: Ops Centre (KPI tiles, open-by-status bars, SLA and compliance alerts with status badges), Analytics (SLA tiles with on/below-target notes, cost-by-property bars), 52-week planner (heatmap of the API's own week buckets, property dropdown instead of a typed UUID), shared DataTable and every FM screen on the vx-* styles. Built and tested; not yet checked in a running browser. |
