import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { TenantProvider } from './context/TenantContext';
import { AuthProvider } from './context/AuthContext';
import { AIAssistantProvider } from './context/AIAssistantContext';

// Layouts
import { AppShell } from './components/layout/AppShell';
import { PortalLayout } from './components/layout/PortalLayout';
import { FieldLayout } from './components/layout/FieldLayout';

// Strata Features
import { StrataDashboard } from './features/strata/StrataDashboard';
import { SchemesList } from './features/strata/SchemesList';
import { SchemeDetail } from './features/strata/SchemeDetail';
import { LotDetailLedger } from './features/strata/LotDetailLedger';
import { StrataRoll } from './features/strata/StrataRoll';
import { BudgetEditor } from './features/strata/BudgetEditor';
import { LevyRuns } from './features/strata/LevyRuns';
import { ReceiptsConsole } from './features/strata/ReceiptsConsole';
import { BankReconciliation } from './features/strata/BankReconciliation';
import { ArrearsConsole } from './features/strata/ArrearsConsole';
import { SupplierInvoices } from './features/strata/SupplierInvoices';
import { InvoiceDetailApproval } from './features/strata/InvoiceDetailApproval';
import { SuppliersList } from './features/strata/SuppliersList';
import { WorksProcurement } from './features/strata/WorksProcurement';
import { MeetingsConsole } from './features/strata/MeetingsConsole';
import { CommsCampaigns } from './features/strata/CommsCampaigns';
import { ReportsConsole } from './features/strata/ReportsConsole';
import { GeneralLedger } from './features/strata/GeneralLedger';

// FM Features
import { OpsCentre } from './features/fm/OpsCentre';
import { WorkOrdersList } from './features/fm/WorkOrdersList';
import { WorkOrderDetail } from './features/fm/WorkOrderDetail';
import { DispatchBoard } from './features/fm/DispatchBoard';
import { TriageQueue } from './features/fm/TriageQueue';
import { AssetRegister } from './features/fm/AssetRegister';
import { LifecyclePlanner } from './features/fm/LifecyclePlanner';
import { PPMPlans } from './features/fm/PPMPlans';
import { PropertiesList } from './features/fm/PropertiesList';
import { FMAnalytics } from './features/fm/FMAnalytics';
import { CRMContacts } from './features/fm/CRMContacts';

// Portal Features
import { PortalHome } from './features/portal/PortalHome';
import { PortalLedgerPay } from './features/portal/PortalLedgerPay';
import { PortalRequests } from './features/portal/PortalRequests';
import { PortalDocuments } from './features/portal/PortalDocuments';
import { PortalCommunity } from './features/portal/PortalCommunity';
import { PortalVoting } from './features/portal/PortalVoting';

// Field Features
import { FieldJobList } from './features/field/FieldJobList';
import { FieldJobExecution } from './features/field/FieldJobExecution';
import { FieldAssetCapture } from './features/field/FieldAssetCapture';

// External & Settings Features
import { FMCustomerPortal } from './features/external/FMCustomerPortal';
import { PublicPayLink } from './features/external/PublicPayLink';
import { AISettings } from './features/settings/AISettings';
import { UsersAndRoles } from './features/settings/UsersAndRoles';
import { AuditLogViewer } from './features/settings/AuditLogViewer';
import { ImportWizard } from './features/settings/ImportWizard';

export const App: React.FC = () => {
  return (
    <TenantProvider>
      <AuthProvider>
        <AIAssistantProvider>
          <BrowserRouter>
            <Routes>
              {/* Root redirect */}
              <Route path="/" element={<Navigate to="/app/strata/dashboard" replace />} />

              {/* Staff Console Routes (/app/...) */}
              <Route path="/app" element={<AppShell />}>
                <Route index element={<Navigate to="/app/strata/dashboard" replace />} />
                
                {/* Strata Product */}
                <Route path="strata/dashboard" element={<StrataDashboard />} />
                <Route path="strata/schemes" element={<SchemesList />} />
                <Route path="strata/schemes/:id" element={<SchemeDetail />} />
                <Route path="strata/schemes/:id/lots" element={<SchemeDetail />} />
                <Route path="strata/lots/:lotId" element={<LotDetailLedger />} />
                <Route path="strata/roll" element={<StrataRoll />} />
                <Route path="strata/budget" element={<BudgetEditor />} />
                <Route path="strata/levies" element={<LevyRuns />} />
                <Route path="strata/receipts" element={<ReceiptsConsole />} />
                <Route path="strata/banking" element={<BankReconciliation />} />
                <Route path="strata/arrears" element={<ArrearsConsole />} />
                <Route path="strata/invoices" element={<SupplierInvoices />} />
                <Route path="strata/invoices/:id" element={<InvoiceDetailApproval />} />
                <Route path="strata/works" element={<WorksProcurement />} />
                <Route path="strata/meetings" element={<MeetingsConsole />} />
                <Route path="strata/comms" element={<CommsCampaigns />} />
                <Route path="strata/reports" element={<ReportsConsole />} />
                <Route path="strata/ledger" element={<GeneralLedger />} />

                {/* FM Product */}
                <Route path="fm/ops-centre" element={<OpsCentre />} />
                <Route path="fm/requests" element={<TriageQueue />} />
                <Route path="fm/work-orders" element={<WorkOrdersList />} />
                <Route path="fm/work-orders/:id" element={<WorkOrderDetail />} />
                <Route path="fm/dispatch" element={<DispatchBoard />} />
                <Route path="fm/planner" element={<PPMPlans />} />
                <Route path="fm/ppm" element={<PPMPlans />} />
                <Route path="fm/assets" element={<AssetRegister />} />
                <Route path="fm/lifecycle" element={<LifecyclePlanner />} />
                <Route path="fm/properties" element={<PropertiesList />} />
                <Route path="fm/analytics" element={<FMAnalytics />} />
                <Route path="fm/contacts" element={<CRMContacts />} />

                {/* Common & Settings */}
                <Route path="common/suppliers" element={<SuppliersList />} />
                <Route path="common/approvals" element={<SupplierInvoices />} />
                <Route path="settings/users" element={<UsersAndRoles />} />
                <Route path="settings/audit" element={<AuditLogViewer />} />
                <Route path="settings/import" element={<ImportWizard />} />
                <Route path="settings/ai" element={<AISettings />} />
              </Route>

              {/* Owner Portal Routes (/portal/...) */}
              <Route path="/portal" element={<PortalLayout />}>
                <Route index element={<PortalHome />} />
                <Route path="ledger" element={<PortalLedgerPay />} />
                <Route path="requests" element={<PortalRequests />} />
                <Route path="documents" element={<PortalDocuments />} />
                <Route path="community" element={<PortalCommunity />} />
                <Route path="voting" element={<PortalVoting />} />
              </Route>

              {/* Field Technician PWA (/field/...) */}
              <Route path="/field" element={<FieldLayout />}>
                <Route index element={<FieldJobList />} />
                <Route path="upcoming" element={<FieldJobList />} />
                <Route path="job/:id" element={<FieldJobExecution />} />
                <Route path="capture" element={<FieldAssetCapture />} />
                <Route path="compliance" element={<SuppliersList />} />
              </Route>

              {/* External / Standalone Portals */}
              <Route path="/fm-portal" element={<FMCustomerPortal />} />
              <Route path="/pay/:token" element={<PublicPayLink />} />

              {/* Fallback 404 */}
              <Route
                path="*"
                element={
                  <div className="flex flex-col items-center justify-center h-screen bg-slate-50 dark:bg-slate-900 text-center p-6">
                    <h1 className="text-4xl font-bold text-slate-800 dark:text-slate-100">404</h1>
                    <p className="text-sm text-slate-500 mt-2">
                      Page not found or you do not have permission to view this scope.
                    </p>
                    <a
                      href="/app/strata/dashboard"
                      className="mt-4 px-4 py-2 bg-sky-600 text-white rounded text-xs font-semibold"
                    >
                      Return to Strata Dashboard
                    </a>
                  </div>
                }
              />
            </Routes>
          </BrowserRouter>
        </AIAssistantProvider>
      </AuthProvider>
    </TenantProvider>
  );
};
