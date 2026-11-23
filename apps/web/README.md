# Strata & Facilities Management (FM) — Frontend Architecture

A modern, high-performance, keyboard-accessible Enterprise Frontend built on **React 18 + Vite + TypeScript + Tailwind CSS** following the strict specifications for Strata & FM.

---

## 🏛️ System Architecture & Applications

| Application | Canonical Route | Target Audience | Features / Capabilities |
|---|---|---|---|
| **Staff Console** | `/app` | Strata Managers, Accountants, FM Coordinators | Full Strata portfolio management, FM operations, accounts payable, arrears recovery, general ledger, and AI Copilot drawer (`⌘J`). |
| **Owner Portal (PWA)** | `/portal` | Lot Owners, Committee Members, Occupiers | Mobile-optimized PWA with bottom navigation tabs: Home financial summary, levy ledger & online pay, service requests, scheme documents, community notice wall, and AGM voting ballot. |
| **Field Tech App (PWA)** | `/field` | Technicians, Field Contractors | Mobile PWA with offline caching banner, GPS location stamping, canvas image compression (≤ 2MB), safety checklists, and time tracking. |
| **FM Customer Portal** | `/fm-portal` | Corporate FM Clients | SLA performance scorecards, live maintenance request tracking, and property spend dashboards. |
| **Public Pay Link** | `/pay/:token` | Lot Owners | Lightweight, secure 256-bit SSL encrypted PCI DSS Level 1 payment checkout for levy notices. |

---

## 📂 Directory Structure

```
Strata/
├── index.html                      # HTML5 entry with Inter & JetBrains Mono typography
├── package.json                    # Scripts and dependencies (React 18, Vite, Lucide, Recharts, Zod)
├── tailwind.config.js              # Custom Tailwind configuration with --brand tokens
├── tsconfig.json                   # Strict TypeScript compiler options with @/* paths
│
└── src/
    ├── index.css                   # Tailwind tokens, --brand variables, dark theme variables
    ├── main.tsx                    # React application bootstrap
    ├── App.tsx                     # Global multi-app router & provider hierarchy
    │
    ├── context/                    # React Contexts
    │   ├── TenantContext.tsx       # Tenant switcher, brand color token `--brand`, licensed products
    │   ├── AuthContext.tsx         # User authentication, RBAC roles (`s_mgr`, `s_acct`, `fm_mgr`, etc.)
    │   └── AIAssistantContext.tsx  # Global AI Copilot drawer (`⌘J`), streaming chat, citation chips
    │
    ├── types/                      # Type definitions matching backend models & specs
    │   ├── strata.ts               # Scheme, Lot, LedgerEntry, ArrearsCase, BudgetLine, LevyRun, etc.
    │   ├── fm.ts                   # Property, Asset, WorkOrder, ServiceRequest, MaintenancePlan
    │   ├── common.ts               # Supplier, ComplianceRecord, Approval, AuditEvent, NotificationItem
    │   ├── ai.ts                   # AICitation, AIActionProposal, AIMessage, AISettings
    │   └── portal.ts               # PortalSummary, SyncQueueItem
    │
    ├── lib/                        # Business logic & utilities
    │   ├── utils.ts                # cn, formatCurrency (parentheses for negative ledgers), formatDate
    │   ├── validation.ts           # Zod schemas (Scheme, Lot, BudgetLine, Invoices, WorkOrders, Assets)
    │   └── mockData.ts             # Rich realistic Australian Strata & FM dataset
    │
    ├── components/
    │   ├── ui/                     # Reusable Component Library (POC)
    │   │   ├── StatusBadge.tsx     # Color-coded state badges (draft, active, warning, done, error)
    │   │   ├── MoneyText.tsx       # Formatted money with accounting parentheses for negative ledgers
    │   │   ├── MoneyInput.tsx      # Formatted currency input converting dollars to integer cents
    │   │   ├── DataTable.tsx       # Sortable, filterable, column chooser, CSV export, bulk actions
    │   │   ├── FilterBar.tsx       # Filter chips, saved views tabs, search input (`/` focus)
    │   │   ├── EntityHeader.tsx    # 360° detail header with breadcrumbs, status badge, key facts
    │   │   ├── KPITile.tsx         # Metric KPI cards with trends and accessible table fallback
    │   │   ├── ChartCard.tsx       # Recharts container with interactive accessible table toggle
    │   │   ├── LedgerTable.tsx     # Double-entry ledger with running balance & statutory penalty highlights
    │   │   ├── MatchPane.tsx       # Bank reconciliation two-pane matcher with confidence score & locking
    │   │   ├── ApprovalCard.tsx    # Invoice/variation approvals with remaining budget progress bar
    │   │   ├── SLAClock.tsx        # Live countdown timer with at-risk amber (80%) and breached red
    │   │   ├── Timeline.tsx        # Immutable audit trail & history stream
    │   │   ├── DocumentUploader.tsx# Client SHA-256 hash calculation, progress bar & antivirus scan status
    │   │   ├── PhotoCapture.tsx    # Mobile camera capture with canvas compression (≤ 2MB) & GPS stamping
    │   │   ├── OfflineBanner.tsx   # PWA offline detection banner & pending sync event queue
    │   │   ├── CitationChip.tsx    # AI citation chips with source document preview drawer
    │   │   ├── ActionProposalCard.tsx # AI proposal cards with Confirm & Discard execution
    │   │   ├── ConfirmDialog.tsx   # Destructive financial modal with typed confirmation (e.g. "LOCK")
    │   │   ├── StepUpMFADialog.tsx # Sensitive operations modal for 6-digit authenticator verification
    │   │   ├── DateRangePicker.tsx # Timezone-aware date range picker with financial year presets
    │   │   ├── RRuleBuilder.tsx    # iCalendar RFC 5545 recurrence rule builder with next 5 dates preview
    │   │   └── UXStates.tsx        # EmptyState, ErrorState with traceId, 409 ConflictBanner, Skeleton
    │   │
    │   └── layout/                 # Layout Shells
    │       ├── AppShell.tsx        # Responsive staff shell (collapses < 1024px) with TopBar & Sidebar
    │       ├── Sidebar.tsx         # License-gated navigation tree (Strata, FM, Common, Settings)
    │       ├── TopBar.tsx          # Scheme context carry-over chip, ⌘K search, ⌘J AI, role switcher
    │       ├── GlobalSearchModal.tsx # Command palette modal (`⌘K` / `Ctrl+K`)
    │       ├── AssistantDrawer.tsx # AI Copilot right drawer (`⌘J` / `Ctrl+J`)
    │       ├── NotificationCentre.tsx # Alert dropdown popover
    │       ├── PortalLayout.tsx    # Mobile-first Owner Portal shell with bottom navigation
    │       └── FieldLayout.tsx     # Technician Field shell with top offline banner and action tabs
    │
    └── features/                   # Screen Inventory Implementation
        ├── strata/                 # Strata Management Screens
        │   ├── StrataDashboard.tsx # SCR-101: Portfolio KPI tiles, revenue/expense bars, arrears aging
        │   ├── SchemesList.tsx     # SCR-102 & UF-01: Schemes DataTable & New Scheme creation wizard
        │   ├── SchemeDetail.tsx    # SCR-103: 360° tabbed scheme overview (Overview, Lots, Budget, Docs)
        │   ├── LotDetailLedger.tsx # SCR-104: Running lot ledger, sundry charge modal, statement PDF
        │   ├── StrataRoll.tsx      # SCR-105: Statutory ownership register & Section 184 transfer wizard
        │   ├── BudgetEditor.tsx    # SCR-106 & UF-02: Annual budget spreadsheet & per-lot levy preview modal
        │   ├── LevyRuns.tsx        # SCR-107 & UF-03: Levy schedule, "Run now" wizard & sample notice PDF
        │   ├── ReceiptsConsole.tsx # SCR-108: Fast-entry receipt form with waterfall allocation preview
        │   ├── BankReconciliation.tsx # SCR-109 & UF-05: Two-pane reconciliation, zero difference, period lock
        │   ├── ArrearsConsole.tsx  # SCR-110 & UF-06: Recovery levels 1-4, demand notices, legal referrals
        │   ├── SupplierInvoices.tsx # SCR-111, SCR-303 & UF-07: AP inbox + AI extraction review
        │   ├── InvoiceDetailApproval.tsx # SCR-112: Approval view with budget remaining bar & Step-Up MFA
        │   ├── SuppliersList.tsx   # SCR-113: Verified trade contractor register & compliance badges
        │   ├── WorksProcurement.tsx# SCR-114: Quote requests comparison & escalation to FM work orders
        │   ├── MeetingsConsole.tsx # SCR-115/116 & UF-08: AGM lifecycle, motions, and live voting tally
        │   ├── CommsCampaigns.tsx  # SCR-117 & UF-09: Multi-channel broadcast with live audience count
        │   ├── ReportsConsole.tsx  # SCR-118: RPT-ST-01 Aged Debtors report with certified PDF export
        │   └── GeneralLedger.tsx   # SCR-120: Balanced trial balance, journal posting, and period close
        │
        ├── fm/                     # Facilities Management Screens
        │   ├── OpsCentre.tsx       # SCR-201: Live operations centre with 60s auto refresh cadence
        │   ├── WorkOrdersList.tsx  # SCR-210: Work orders register with SLA urgency indicator
        │   ├── WorkOrderDetail.tsx # SCR-211: WO detail with live SLAClock, checklist, and cost tracking
        │   ├── DispatchBoard.tsx   # SCR-212: Resource timeline & technician assignment
        │   ├── TriageQueue.tsx     # SCR-209 & UF-10: Helpdesk request triage & priority conversion
        │   ├── AssetRegister.tsx   # SCR-204/205: Asset 360° register with QR code label printing
        │   ├── LifecyclePlanner.tsx# SCR-206 & UF-13: 10-year CAPEX forecast matrix with escalation rate
        │   ├── PPMPlans.tsx        # SCR-207/208 & UF-11: Recurrence builder & 52-week workload heatmap
        │   ├── PropertiesList.tsx  # SCR-202/203: Properties list & hierarchical location tree
        │   ├── FMAnalytics.tsx     # SCR-216: Maintenance spend trends & contractor SLA scorecards
        │   └── CRMContacts.tsx     # SCR-217: FM directory & contact management
        │
        ├── portal/                 # Owner Portal Screens (PWA)
        │   ├── PortalHome.tsx      # SCR-151: Owner balance, arrears alert, and scheme fund cash tiles
        │   ├── PortalLedgerPay.tsx # SCR-152: Contribution statement ledger & online payment intent
        │   ├── PortalRequests.tsx  # SCR-153: Resident service request form with photo upload
        │   ├── PortalDocuments.tsx # SCR-154: Grouped scheme document library (by-laws, minutes)
        │   ├── PortalCommunity.tsx # SCR-155: Community notice wall & pinned manager announcements
        │   └── PortalVoting.tsx    # SCR-157: AGM electronic ballot with For/Against/Abstain voting
        │
        ├── field/                  # Field Technician App (PWA)
        │   ├── FieldJobList.tsx    # SCR-251: Today's scheduled work orders with offline status badge
        │   ├── FieldJobExecution.tsx # SCR-252: Big-button job flow, checklist, time & photo capture
        │   └── FieldAssetCapture.tsx # SCR-253: Camera-first asset audit with GPS stamp
        │
        ├── external/               # External Portals
        │   ├── FMCustomerPortal.tsx# SCR-261: Branded corporate client portal
        │   └── PublicPayLink.tsx   # `/pay/:token` & UF-04: Public payment checkout
        │
        └── settings/               # System Governance
            ├── AISettings.tsx      # SCR-304: AI token costs, draft acceptance %, and budget limits
            ├── UsersAndRoles.tsx   # SCR-003: Staff user management & role scoping
            ├── AuditLogViewer.tsx  # SCR-004: Immutable audit trail with diff viewer
            └── ImportWizard.tsx    # SCR-008 & UF-16: Data import stepper with dry-run validation
```

---

## 🚀 Running the Project

In the `Strata` directory:

```bash
# Start development server
npm run dev

# Run TypeScript type check and production build
npm run build

# Preview production build locally
npm run preview
```

The application runs at `http://localhost:3000` (or the port allocated by Vite).

---

## ⌨️ Global Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `⌘K` / `Ctrl+K` | Open Global Command Palette Search across schemes, lots, work orders, and suppliers |
| `⌘J` / `Ctrl+J` | Open Strata & FM AI Copilot Drawer with live streaming, citation chips, and proposals |
| `/` | Focus search filter bar in any DataTable |
