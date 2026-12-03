import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { TenantProvider } from '../contexts/TenantContext';
import { AIAssistantProvider } from '../contexts/AIAssistantContext';

// Layouts
import { AppShell } from './layouts/AppShell';

// Strata Core Modules
import { StrataDashboard } from '../features/dashboard/StrataDashboard';
import { AgedDebtorsPage } from '../features/reports/AgedDebtors';
import { StrataPropertyLive } from '../features/properties/StrataPropertyLive';
import { StrataFinanceLive } from '../features/finance/StrataFinanceLive';
import { StrataFinanceMore } from '../features/finance/StrataFinanceMore';
import { OperationsManagement } from '../features/meetings/OperationsManagement';
import { CommunicationEngagement } from '../features/owners/CommunicationEngagement';
import { ReportsAdministration } from '../features/reports/ReportsAdministration';
import { OwnerPortal } from '../features/owners/OwnerPortal';
import { PayLinkPage } from '../features/owners/PayLinkPage';
import { LoginPage } from '../features/auth/LoginPage';
import { AuthCallback, MfaPage, RequireSignIn } from '../features/auth/SignInGate';
import { HomeLanding } from '../features/dashboard/HomeLanding';
import { DashboardGate, LandingRedirect } from '../features/dashboard/LandingRedirect';
import { DocumentsLibrary } from '../features/documents/DocumentsLibrary';
import { TasksBoard } from '../features/tasks/TasksBoard';
import { TermDeposits } from '../features/finance/TermDeposits';
import { LotLedgerLive } from '../features/properties/LotLedgerLive';
import { DraftReplyReview } from '../features/ai/DraftReplyReview';
import { InvoiceExtractionReview } from '../features/ai/InvoiceExtractionReview';

export const App: React.FC = () => {
  return (
    <TenantProvider>
        <AIAssistantProvider>
          <BrowserRouter>
            <Routes>
              {/* Root redirect to Login */}
              <Route path="/" element={<Navigate to="/app" replace />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/mfa" element={<MfaPage />} />

              {/* Main App Layout */}
              <Route
                path="/app"
                element={
                  <RequireSignIn>
                    <AppShell />
                  </RequireSignIn>
                }
              >
                <Route index element={<LandingRedirect />} />
                <Route path="home" element={<HomeLanding />} />
                <Route path="documents" element={<DocumentsLibrary />} />
                <Route path="tasks" element={<TasksBoard />} />
                <Route path="ai/drafts" element={<DraftReplyReview />} />
                <Route path="ai/extractions" element={<InvoiceExtractionReview />} />

                {/* 1. Dashboard (DO NOT TOUCH) */}
                <Route path="fm/dashboard" element={<DashboardGate><StrataDashboard /></DashboardGate>} />
                <Route path="strata/dashboard" element={<DashboardGate><StrataDashboard /></DashboardGate>} />

                {/* 2. Property Management */}
                <Route path="property" element={<Navigate to="/app/property/schemes" replace />} />
                <Route path="property/schemes" element={<StrataPropertyLive key="property-schemes" tab="schemes" />} />
                <Route path="property/roll" element={<StrataPropertyLive key="property-roll" tab="roll" />} />
                <Route path="property/lots/:id/ledger" element={<LotLedgerLive />} />
                <Route path="property/lot-ledger" element={<LotLedgerLive />} />
                <Route path="property/compliance" element={<StrataPropertyLive key="property-compliance" tab="compliance" />} />
                {/* Backward compatibility aliases */}
                <Route path="fm/properties" element={<Navigate to="/app/property/schemes" replace />} />
                <Route path="fm/assets" element={<Navigate to="/app/property/roll" replace />} />
                <Route path="fm/compliance" element={<Navigate to="/app/property/compliance" replace />} />
                <Route path="fm/lifecycle" element={<Navigate to="/app/property/roll" replace />} />

                {/* 3. Financial Management */}
                <Route path="finance" element={<Navigate to="/app/finance/budgets" replace />} />
                <Route path="finance/budgets" element={<StrataFinanceMore key="fin-budgets" tab="budgets" />} />
                <Route path="finance/levies" element={<StrataFinanceLive key="fin-levies" tab="levies" />} />
                <Route path="finance/receipts" element={<StrataFinanceLive key="fin-receipts" tab="receipts" />} />
                <Route path="finance/bank-rec" element={<StrataFinanceLive key="fin-bank-rec" tab="bank-rec" />} />
                <Route path="finance/arrears" element={<StrataFinanceMore key="fin-arrears" tab="arrears" />} />
                <Route path="finance/invoices" element={<StrataFinanceMore key="fin-invoices" tab="invoices" />} />
                <Route path="finance/gl" element={<StrataFinanceLive key="fin-gl" tab="gl" />} />
                <Route path="finance/term-deposits" element={<TermDeposits />} />
                {/* Backward compatibility aliases */}
                <Route path="fm/planner" element={<Navigate to="/app/finance/budgets" replace />} />
                <Route path="fm/ppm" element={<Navigate to="/app/finance/budgets" replace />} />
                <Route path="fm/work-orders" element={<Navigate to="/app/finance/levies" replace />} />
                <Route path="fm/requests" element={<Navigate to="/app/finance/receipts" replace />} />
                <Route path="fm/ops-centre" element={<Navigate to="/app/finance/bank-rec" replace />} />
                <Route path="fm/inspections" element={<Navigate to="/app/finance/arrears" replace />} />
                <Route path="common/approvals" element={<Navigate to="/app/finance/invoices" replace />} />

                {/* 4. Operations & Management */}
                <Route path="operations" element={<Navigate to="/app/operations/works" replace />} />
                <Route path="operations/works" element={<OperationsManagement key="ops-works" initialTab="works" />} />
                <Route path="operations/suppliers" element={<OperationsManagement key="ops-suppliers" initialTab="suppliers" />} />
                <Route path="operations/meetings" element={<OperationsManagement key="ops-meetings" initialTab="meetings" />} />
                {/* Backward compatibility aliases */}
                <Route path="fm/dispatch" element={<Navigate to="/app/operations/works" replace />} />
                <Route path="common/suppliers" element={<Navigate to="/app/operations/suppliers" replace />} />
                <Route path="fm/contacts" element={<Navigate to="/app/operations/meetings" replace />} />

                {/* 5. Communication & Engagement */}
                <Route path="communication" element={<Navigate to="/app/communication/comms" replace />} />
                <Route path="communication/comms" element={<CommunicationEngagement key="comm-comms" initialTab="comms" />} />
                <Route path="communication/portal" element={<CommunicationEngagement key="comm-portal" initialTab="portal" />} />
                <Route path="communication/notifications" element={<CommunicationEngagement key="comm-notifications" initialTab="notifications" />} />

                {/* 6. Reports & Statements */}
                <Route path="reports" element={<Navigate to="/app/reports/statements" replace />} />
                <Route path="reports/statements" element={<ReportsAdministration initialTab="statements" />} />
                <Route path="reports/aged-debtors" element={<AgedDebtorsPage />} />
                <Route path="fm/sla" element={<ReportsAdministration initialTab="statements" />} />

                {/* Vertex Strata route aliases (from vertex-strata product.tsx) */}
                <Route path="strata/schemes" element={<Navigate to="/app/property/schemes" replace />} />
                <Route path="strata/levies" element={<Navigate to="/app/finance/levies" replace />} />
                <Route path="strata/receipts" element={<Navigate to="/app/finance/receipts" replace />} />
                <Route path="strata/banking" element={<Navigate to="/app/finance/bank-rec" replace />} />
                <Route path="strata/arrears" element={<Navigate to="/app/finance/arrears" replace />} />
                <Route path="strata/invoices" element={<Navigate to="/app/finance/invoices" replace />} />
                <Route path="strata/works" element={<Navigate to="/app/operations/works" replace />} />
                <Route path="strata/meetings" element={<Navigate to="/app/operations/meetings" replace />} />
                <Route path="strata/comms" element={<Navigate to="/app/communication/comms" replace />} />
                <Route path="strata/reports" element={<Navigate to="/app/reports/aged-debtors" replace />} />
                <Route path="strata/ledger" element={<Navigate to="/app/finance/gl" replace />} />

                {/* Administration: Users & Roles and Settings as separate options */}
                <Route path="users" element={<ReportsAdministration initialTab="users" />} />
                <Route path="settings" element={<Navigate to="/app/settings/rules" replace />} />
                <Route path="settings/rules" element={<ReportsAdministration initialTab="system" initialSubTab="rules" />} />
                <Route path="settings/jurisdictions" element={<ReportsAdministration initialTab="system" initialSubTab="jurisdictions" />} />
                <Route path="settings/banking" element={<ReportsAdministration initialTab="system" initialSubTab="banking" />} />
                <Route path="settings/gst" element={<ReportsAdministration initialTab="system" initialSubTab="gst" />} />
                <Route path="settings/system" element={<Navigate to="/app/settings/rules" replace />} />
                <Route path="settings/users" element={<Navigate to="/app/users" replace />} />
                <Route path="settings/*" element={<Navigate to="/app/settings/rules" replace />} />
              </Route>

              {/* Portals & Standalone Routes */}
              <Route path="/field" element={<RequireSignIn><CommunicationEngagement initialTab="comms" /></RequireSignIn>} />
              <Route path="/owner-portal" element={<OwnerPortal initialRole="owner" />} />
              <Route path="/fm-portal" element={<OwnerPortal initialRole="owner" />} />
              <Route path="/portal" element={<OwnerPortal initialRole="owner" />} />
              <Route path="/pay/:token" element={<PayLinkPage />} />

              {/* Fallback 404 */}
              <Route
                path="*"
                element={
                  <div className="flex flex-col items-center justify-center h-screen bg-slate-50 text-center p-6">
                    <h1 className="text-4xl font-bold text-slate-800 font-sans">404</h1>
                    <p className="text-sm text-slate-500 mt-2">
                      Page not found or you do not have permission to view this scope.
                    </p>
                    <a
                      href="/app/fm/dashboard"
                      className="mt-4 px-4 py-2 bg-[#00B5A4] text-white rounded text-xs font-semibold"
                    >
                      Return to Strata Dashboard
                    </a>
                  </div>
                }
              />
            </Routes>
          </BrowserRouter>
        </AIAssistantProvider>
    </TenantProvider>
  );
};

export default App;
