# Roles: screens and buttons (generated)

Generated on 2026-12-04 from `apps/api/src/auth/rbac/catalog.generated.ts` (the permissions the API enforces) and the
`requires` lists in `apps/strata-frontend/src/constants/navigation.ts` and `apps/fm-frontend/src/config/navigation.ts`.
A screen is **visible** when the role has any permission it requires; otherwise its menu entry and tab are not rendered at all.
Buttons are hidden the same way (each screen checks `useCan()` against GET /me). The API still checks every request.
Access notes in brackets (e.g. *own*, *read*) come from the RBAC matrix: the API limits the data to that scope.
Owner, Occupier and Committee Member use the Owner Portal (`/owner-portal`); Technician and Contractor use the field app (`/field`) and Contractor Portal.

## Platform Admin (`platform_admin`)

Permissions: `document.read`, `integration.client.manage`, `platform.audit.read`, `platform.import.run`, `platform.settings.manage`, `platform.tenant.manage`, `platform.user.manage`

**Strata app: visible** (6): Home, My Work & Tasks, Documents Library, Notifications, All Users, Organisation & Audit

**Strata app: hidden** (25): Portfolio Dashboard, AI Draft Reply Review, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, Jurisdictions, Bank Accounts, GST & Compliance

**FM app: visible** (6): Documents, My Work & Tasks, Notifications, Users & Roles, Audit Log, Data Import

**FM app: hidden** (20): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Suppliers, CRM Contacts, Ops Centre, Field Tech PWA, Contractor Portal, Customer Portal, AI Settings

**Buttons shown:** Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; AI assistant; AI Draft Reply; View AI usage; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## Tenant Admin (Organisation Admin) (`tenant_admin`)

Permissions: `ai.assistant.use`, `ai.settings.manage`, `document.read`, `document.write`, `fm.analytics.read`, `fm.asset.read`, `fm.property.manage`, `fm.sla.manage`, `fm.workorder.read`, `integration.client.manage`, `platform.audit.read`, `platform.import.run`, `platform.settings.manage`, `platform.user.manage`, `strata.contact.manage`, `strata.ledger.read`, `strata.lot.read`, `strata.scheme.manage`, `strata.scheme.read`, `supplier.manage`, `task.manage`

**Strata app: visible** (17): Home, My Work & Tasks, Documents Library, AI Draft Reply Review, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Levy Schedules & Runs, Receipts & Payments, Trust General Ledger, Term Deposits, Suppliers & Trades, Notifications, All Users, Organisation & Audit, Jurisdictions, GST & Compliance

**Strata app: hidden** (14): Portfolio Dashboard, AI Invoice Extraction, Insurance & Compliance, Budgets & Funds, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Works & Procurement, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, Bank Accounts

**FM app: visible** (18): FM Dashboard, FM Analytics & BI, Documents, My Work & Tasks, Notifications, Work Orders, Properties & Sites, Location Tree, Asset Register, Inspections, Compliance, Suppliers, CRM Contacts, Ops Centre, Users & Roles, Audit Log, Data Import, AI Settings

**FM app: hidden** (8): Maintenance Planner (52-week), Jobs, Dispatch Board, Approvals & NTE, Lifecycle Planner, Field Tech PWA, Contractor Portal, Customer Portal

**Buttons shown:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Add suppliers, activate/deactivate; Upload documents; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Add/edit properties and locations; Edit SLA policies

**Buttons hidden:** Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Upload supplier compliance documents; Verify supplier compliance; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans

## Strata Manager (`strata_manager`)

Permissions: `ai.assistant.use`, `ai.draft.create`, `document.read`, `document.write`, `fm.request.create`, `platform.audit.read` (read (scope)), `strata.arrears.manage`, `strata.arrears.refer`, `strata.budget.approve`, `strata.budget.edit`, `strata.campaign.send`, `strata.contact.manage`, `strata.insurance.manage`, `strata.invoice.approve`, `strata.invoice.code`, `strata.ledger.read`, `strata.levy.issue`, `strata.lot.read`, `strata.meeting.manage`, `strata.report.run`, `strata.scheme.manage`, `strata.scheme.read`, `strata.wall.post` (full (moderate)), `strata.workorder.manage`, `supplier.compliance.upload`, `supplier.compliance.verify`, `supplier.manage`, `task.manage`

**Strata app: visible** (28): Portfolio Dashboard, Home, My Work & Tasks, Documents Library, AI Draft Reply Review, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Owner Portal PWA, Notifications, Aged Debtors (RPT-ST-01), All Statements, Organisation & Audit, Jurisdictions, GST & Compliance

**Strata app: hidden** (3): Bank Reconciliation, All Users, Bank Accounts

**FM app: visible** (7): Documents, My Work & Tasks, Notifications, Suppliers, CRM Contacts, Customer Portal, Audit Log

**FM app: hidden** (19): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Ops Centre, Field Tech PWA, Contractor Portal, Users & Roles, Data Import, AI Settings

**Buttons shown:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; AI assistant; AI Draft Reply; Raise service requests

**Buttons hidden:** Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Submit payment batches; Vote on motions (ballot); Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; View AI usage; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## Strata Accountant (`strata_accountant`)

Permissions: `ai.assistant.use`, `ai.draft.create`, `document.read`, `document.write`, `platform.audit.read` (read (scope)), `strata.arrears.manage`, `strata.bank.reconcile`, `strata.budget.edit`, `strata.contact.manage`, `strata.insurance.manage`, `strata.invoice.approve` (full (≤ limit)), `strata.invoice.code`, `strata.journal.post`, `strata.ledger.read`, `strata.levy.issue`, `strata.lot.read`, `strata.payment.create`, `strata.payment_batch.submit`, `strata.period.close`, `strata.report.run`, `strata.scheme.read`, `supplier.manage`, `task.manage`

**Strata app: visible** (26): Portfolio Dashboard, Home, My Work & Tasks, Documents Library, AI Draft Reply Review, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Suppliers & Trades, Notifications, Aged Debtors (RPT-ST-01), All Statements, Organisation & Audit, Jurisdictions, Bank Accounts, GST & Compliance

**Strata app: hidden** (5): Works & Procurement, Meetings & Voting, Communications, Owner Portal PWA, All Users

**FM app: visible** (6): Documents, My Work & Tasks, Notifications, Suppliers, CRM Contacts, Audit Log

**FM app: hidden** (20): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Ops Centre, Field Tech PWA, Contractor Portal, Customer Portal, Users & Roles, Data Import, AI Settings

**Buttons shown:** Edit owners, occupiers and contacts; Create/edit budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Code and submit invoices; Approve/reject invoices; Submit payment batches; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload documents; AI assistant; AI Draft Reply

**Buttons hidden:** Create/edit schemes, buildings and lots; Approve budgets; Refer arrears to debt collection; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Upload supplier compliance documents; Verify supplier compliance; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; View AI usage; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## FM Manager (`fm_manager`)

Permissions: `ai.assistant.use`, `ai.draft.create`, `document.read`, `document.write`, `fm.analytics.read`, `fm.approval.decide` (full (internal)), `fm.asset.manage`, `fm.asset.read`, `fm.assetplan.manage`, `fm.maintenanceplan.manage`, `fm.property.manage`, `fm.request.create`, `fm.request.triage`, `fm.sla.manage`, `fm.workorder.assign`, `fm.workorder.manage`, `fm.workorder.read`, `fm.workorder.verify`, `platform.audit.read` (read (scope)), `supplier.compliance.upload`, `supplier.compliance.verify`, `supplier.manage`, `task.manage`

**Strata app: visible** (7): Home, My Work & Tasks, Documents Library, AI Draft Reply Review, Suppliers & Trades, Notifications, Organisation & Audit

**Strata app: hidden** (24): Portfolio Dashboard, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, All Users, Jurisdictions, Bank Accounts, GST & Compliance

**FM app: visible** (20): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Documents, My Work & Tasks, Notifications, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Suppliers, Ops Centre, Customer Portal, Audit Log

**FM app: hidden** (6): CRM Contacts, Field Tech PWA, Contractor Portal, Users & Roles, Data Import, AI Settings

**Buttons shown:** Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; AI assistant; AI Draft Reply; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; View AI usage; Start/complete jobs (field)

## Auditor (read-only) (`auditor`)

Permissions: `document.read`, `fm.analytics.read` (read), `fm.asset.read` (read), `fm.workorder.read` (read), `platform.audit.read`, `strata.arrears.manage` (read), `strata.insurance.manage` (read), `strata.ledger.read`, `strata.lot.read` (read), `strata.report.run`, `strata.scheme.read` (read)

**Strata app: visible** (19): Portfolio Dashboard, Home, My Work & Tasks, Documents Library, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Levy Schedules & Runs, Receipts & Payments, Arrears & Recovery, Trust General Ledger, Term Deposits, Notifications, Aged Debtors (RPT-ST-01), All Statements, Organisation & Audit, Jurisdictions, GST & Compliance

**Strata app: hidden** (12): AI Draft Reply Review, AI Invoice Extraction, Budgets & Funds, Bank Reconciliation, Invoices & AP, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Owner Portal PWA, All Users, Bank Accounts

**FM app: visible** (10): FM Dashboard, FM Analytics & BI, Documents, My Work & Tasks, Notifications, Work Orders, Asset Register, Inspections, Ops Centre, Audit Log

**FM app: hidden** (16): Maintenance Planner (52-week), Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Lifecycle Planner, Compliance, Suppliers, CRM Contacts, Field Tech PWA, Contractor Portal, Customer Portal, Users & Roles, Data Import, AI Settings

**Buttons shown:** Arrears policy and case actions; Add insurance policies and compliance items; Run and download reports; statement PDF

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## Committee Member (`committee_member`)

Permissions: `document.read` (acl), `fm.request.create`, `strata.invoice.approve` (full (scheme, routed)), `strata.ledger.read` (read (scheme summary)), `strata.lot.read` (read (scheme)), `strata.report.run` (read (scheme reports)), `strata.scheme.read` (read (scheme)), `strata.vote.cast` (own (lot)), `strata.wall.post`

**Strata app: visible** (17): Portfolio Dashboard, Home, My Work & Tasks, Documents Library, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Levy Schedules & Runs, Receipts & Payments, Trust General Ledger, Term Deposits, Owner Portal PWA, Notifications, Aged Debtors (RPT-ST-01), All Statements, Jurisdictions, GST & Compliance

**Strata app: hidden** (14): AI Draft Reply Review, AI Invoice Extraction, Insurance & Compliance, Budgets & Funds, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, All Users, Organisation & Audit, Bank Accounts

**FM app: visible** (4): Documents, My Work & Tasks, Notifications, Customer Portal

**FM app: hidden** (22): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Suppliers, CRM Contacts, Ops Centre, Field Tech PWA, Contractor Portal, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Approve/reject invoices; Vote on motions (ballot); Post on the scheme wall; Run and download reports; statement PDF; Raise service requests

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Create, test-send and send campaigns; Add insurance policies and compliance items; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## Owner (`owner`)

Permissions: `document.read` (acl), `fm.request.create`, `strata.contact.manage` (own (profile)), `strata.ledger.read` (own (lot)), `strata.lot.read` (own), `strata.payment.create` (own (pay own)), `strata.scheme.read` (read (scheme)), `strata.vote.cast` (own (lot)), `strata.wall.post`

**Strata app: visible** (14): Home, My Work & Tasks, Documents Library, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Levy Schedules & Runs, Receipts & Payments, Trust General Ledger, Term Deposits, Owner Portal PWA, Notifications, Jurisdictions, GST & Compliance

**Strata app: hidden** (17): Portfolio Dashboard, AI Draft Reply Review, AI Invoice Extraction, Insurance & Compliance, Budgets & Funds, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Aged Debtors (RPT-ST-01), All Statements, All Users, Organisation & Audit, Bank Accounts

**FM app: visible** (5): Documents, My Work & Tasks, Notifications, CRM Contacts, Customer Portal

**FM app: hidden** (21): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Suppliers, Ops Centre, Field Tech PWA, Contractor Portal, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Edit owners, occupiers and contacts; Record receipts; Pay levy (owner portal); Vote on motions (ballot); Post on the scheme wall; Raise service requests

**Buttons hidden:** Create/edit schemes, buildings and lots; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Create, test-send and send campaigns; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## Occupier / Tenant (`occupier`)

Permissions: `document.read` (acl), `fm.request.create`, `strata.contact.manage` (own (profile)), `strata.lot.read` (own), `strata.scheme.read` (read (scheme)), `strata.wall.post`

**Strata app: visible** (9): Home, My Work & Tasks, Documents Library, Schemes, Strata Roll & Lots, Owner Portal PWA, Notifications, Jurisdictions, GST & Compliance

**Strata app: hidden** (22): Portfolio Dashboard, AI Draft Reply Review, AI Invoice Extraction, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Aged Debtors (RPT-ST-01), All Statements, All Users, Organisation & Audit, Bank Accounts

**FM app: visible** (5): Documents, My Work & Tasks, Notifications, CRM Contacts, Customer Portal

**FM app: hidden** (21): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Asset Register, Lifecycle Planner, Inspections, Compliance, Suppliers, Ops Centre, Field Tech PWA, Contractor Portal, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Edit owners, occupiers and contacts; Post on the scheme wall; Raise service requests

**Buttons hidden:** Create/edit schemes, buildings and lots; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Upload documents; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## FM Coordinator (`fm_coordinator`)

Permissions: `ai.assistant.use`, `ai.draft.create`, `document.read`, `document.write`, `fm.analytics.read`, `fm.asset.manage`, `fm.asset.read`, `fm.maintenanceplan.manage`, `fm.request.create`, `fm.request.triage`, `fm.workorder.assign`, `fm.workorder.manage`, `fm.workorder.read`, `fm.workorder.verify`, `supplier.compliance.upload`, `supplier.manage`, `task.manage`

**Strata app: visible** (6): Home, My Work & Tasks, Documents Library, AI Draft Reply Review, Suppliers & Trades, Notifications

**Strata app: hidden** (25): Portfolio Dashboard, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, All Users, Organisation & Audit, Jurisdictions, Bank Accounts, GST & Compliance

**FM app: visible** (15): FM Dashboard, Maintenance Planner (52-week), FM Analytics & BI, Documents, My Work & Tasks, Notifications, Work Orders, Jobs, Dispatch Board, Approvals & NTE, Asset Register, Inspections, Suppliers, Ops Centre, Customer Portal

**FM app: hidden** (11): Properties & Sites, Location Tree, Lifecycle Planner, Compliance, CRM Contacts, Field Tech PWA, Contractor Portal, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Add suppliers, activate/deactivate; Upload supplier compliance documents; Upload documents; AI assistant; AI Draft Reply; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Verify completed work; Add/edit assets; Create/edit PPM plans

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Verify supplier compliance; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; View AI usage; Start/complete jobs (field); Approve/reject NTE and quotes; Add/edit properties and locations; Edit lifecycle plans; Edit SLA policies

## Technician (`technician`)

Permissions: `document.read` (own (job)), `document.write` (own (job)), `fm.asset.manage` (full (capture)), `fm.asset.read` (read (scope)), `fm.request.create`, `fm.workorder.execute` (own), `fm.workorder.read` (own), `task.manage` (own)

**Strata app: visible** (4): Home, My Work & Tasks, Documents Library, Notifications

**Strata app: hidden** (27): Portfolio Dashboard, AI Draft Reply Review, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, All Users, Organisation & Audit, Jurisdictions, Bank Accounts, GST & Compliance

**FM app: visible** (11): FM Dashboard, Documents, My Work & Tasks, Notifications, Work Orders, Asset Register, Inspections, Ops Centre, Field Tech PWA, Contractor Portal, Customer Portal

**FM app: hidden** (15): Maintenance Planner (52-week), FM Analytics & BI, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Lifecycle Planner, Compliance, Suppliers, CRM Contacts, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Upload documents; Raise service requests; Start/complete jobs (field); Add/edit assets

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## Contractor (`contractor`)

Permissions: `document.read` (own (job)), `document.write` (own (job)), `fm.asset.read` (own (job)), `fm.workorder.execute` (own), `fm.workorder.read` (own), `strata.invoice.code` (own (submit)), `strata.workorder.manage` (own (accept/complete)), `supplier.compliance.upload` (own), `supplier.manage` (own (profile))

**Strata app: visible** (8): Home, My Work & Tasks, Documents Library, AI Invoice Extraction, Invoices & AP, Works & Procurement, Suppliers & Trades, Notifications

**Strata app: hidden** (23): Portfolio Dashboard, AI Draft Reply Review, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Trust General Ledger, Term Deposits, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, All Users, Organisation & Audit, Jurisdictions, Bank Accounts, GST & Compliance

**FM app: visible** (11): FM Dashboard, Documents, My Work & Tasks, Notifications, Work Orders, Asset Register, Inspections, Suppliers, Ops Centre, Field Tech PWA, Contractor Portal

**FM app: hidden** (15): Maintenance Planner (52-week), FM Analytics & BI, Jobs, Dispatch Board, Approvals & NTE, Properties & Sites, Location Tree, Lifecycle Planner, Compliance, CRM Contacts, Customer Portal, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Code and submit invoices; Request quotes, accept quotes, move works orders; Add suppliers, activate/deactivate; Upload supplier compliance documents; Upload documents; Start/complete jobs (field)

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Approve/reject invoices; Submit payment batches; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Verify supplier compliance; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Raise service requests; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Verify completed work; Approve/reject NTE and quotes; Add/edit properties and locations; Add/edit assets; Edit lifecycle plans; Create/edit PPM plans; Edit SLA policies

## FM Client (`fm_client`)

Permissions: `document.read` (acl), `document.write` (own (request)), `fm.analytics.read` (read (scope)), `fm.approval.decide` (full (≤ limit)), `fm.asset.read` (read (scope)), `fm.assetplan.manage` (read (published)), `fm.request.create`, `fm.workorder.read` (read (scope)), `fm.workorder.verify` (full (if enabled))

**Strata app: visible** (4): Home, My Work & Tasks, Documents Library, Notifications

**Strata app: hidden** (27): Portfolio Dashboard, AI Draft Reply Review, AI Invoice Extraction, Schemes, Strata Roll & Lots, Lot Detail & Ledger, Insurance & Compliance, Budgets & Funds, Levy Schedules & Runs, Receipts & Payments, Bank Reconciliation, Arrears & Recovery, Invoices & AP, Trust General Ledger, Term Deposits, Works & Procurement, Suppliers & Trades, Meetings & Voting, Communications, Owner Portal PWA, Aged Debtors (RPT-ST-01), All Statements, All Users, Organisation & Audit, Jurisdictions, Bank Accounts, GST & Compliance

**FM app: visible** (12): FM Dashboard, FM Analytics & BI, Documents, My Work & Tasks, Notifications, Work Orders, Approvals & NTE, Asset Register, Lifecycle Planner, Inspections, Ops Centre, Customer Portal

**FM app: hidden** (14): Maintenance Planner (52-week), Jobs, Dispatch Board, Properties & Sites, Location Tree, Compliance, Suppliers, CRM Contacts, Field Tech PWA, Contractor Portal, Users & Roles, Audit Log, Data Import, AI Settings

**Buttons shown:** Upload documents; Raise service requests; Verify completed work; Approve/reject NTE and quotes; Edit lifecycle plans

**Buttons hidden:** Create/edit schemes, buildings and lots; Edit owners, occupiers and contacts; Create/edit budgets; Approve budgets; Run levies, issue levy notices; Record receipts; Pay levy (owner portal); Import bank statements, reconcile; Post journals; place/mature term deposits; Close accounting periods; Arrears policy and case actions; Refer arrears to debt collection; Code and submit invoices; Approve/reject invoices; Submit payment batches; Request quotes, accept quotes, move works orders; Schedule meetings (incl. meeting link), add motions, proxies, attendance, record votes, close/publish minutes; Vote on motions (ballot); Create, test-send and send campaigns; Post on the scheme wall; Add insurance policies and compliance items; Run and download reports; statement PDF; Add suppliers, activate/deactivate; Upload supplier compliance documents; Verify supplier compliance; Invite users, change roles, deactivate/reactivate; Edit organisation settings; Run data imports; AI assistant; AI Draft Reply; View AI usage; Triage/convert service requests; Create/edit work orders; Assign and dispatch work orders; Start/complete jobs (field); Add/edit properties and locations; Add/edit assets; Create/edit PPM plans; Edit SLA policies
