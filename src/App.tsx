import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { TenantProvider } from './context/TenantContext';
import { AuthProvider } from './context/AuthContext';
import { AIAssistantProvider } from './context/AIAssistantContext';

// Layouts
import { AppShell } from './components/layout/AppShell';
import { FieldLayout } from './components/layout/FieldLayout';

// FM Core Features
import { FMDashboard } from './features/fm/FMDashboard';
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
import { SuppliersList } from './features/fm/SuppliersList';
import { FMApprovals } from './features/fm/FMApprovals';
import { SLAPolicies } from './features/fm/SLAPolicies';
import { InspectionsRegister } from './features/fm/InspectionsRegister';

// Field Features (PWA)
import { FieldJobList } from './features/field/FieldJobList';
import { FieldJobExecution } from './features/field/FieldJobExecution';
import { FieldAssetCapture } from './features/field/FieldAssetCapture';

// External Portals (Self-service)
import { FMCustomerPortal } from './features/external/FMCustomerPortal';
import { ContractorPortal } from './features/external/ContractorPortal';

// Settings & Governance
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
              <Route path="/" element={<Navigate to="/app/fm/dashboard" replace />} />

              {/* Staff Console Routes (/app/...) */}
              <Route path="/app" element={<AppShell />}>
                <Route index element={<Navigate to="/app/fm/dashboard" replace />} />

                {/* FM Core Modules */}
                <Route path="fm/dashboard" element={<FMDashboard />} />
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

                {/* Contractors, Compliance & Approvals */}
                <Route path="common/suppliers" element={<SuppliersList />} />
                <Route path="common/approvals" element={<FMApprovals />} />
                <Route path="fm/inspections" element={<InspectionsRegister />} />
                <Route path="fm/sla" element={<SLAPolicies />} />

                {/* System Settings & Governance */}
                <Route path="settings/users" element={<UsersAndRoles />} />
                <Route path="settings/audit" element={<AuditLogViewer />} />
                <Route path="settings/import" element={<ImportWizard />} />
                <Route path="settings/ai" element={<AISettings />} />
              </Route>

              {/* Field Technician PWA (/field/...) */}
              <Route path="/field" element={<FieldLayout />}>
                <Route index element={<FieldJobList />} />
                <Route path="upcoming" element={<FieldJobList />} />
                <Route path="job/:id" element={<FieldJobExecution />} />
                <Route path="capture" element={<FieldAssetCapture />} />
                <Route path="compliance" element={<SuppliersList />} />
              </Route>

              {/* External Self-Service Portals */}
              <Route path="/fm-portal" element={<FMCustomerPortal />} />
              <Route path="/contractor-portal" element={<ContractorPortal />} />

              {/* Fallback 404 */}
              <Route
                path="*"
                element={
                  <div className="flex flex-col items-center justify-center h-screen bg-slate-50 dark:bg-slate-900 text-center p-6">
                    <h1 className="text-4xl font-bold text-slate-800 dark:text-slate-100 font-sans">404</h1>
                    <p className="text-sm text-slate-500 mt-2">
                      Page not found or you do not have permission to view this scope.
                    </p>
                    <a
                      href="/app/fm/dashboard"
                      className="mt-4 px-4 py-2 bg-sky-600 text-white rounded text-xs font-semibold"
                    >
                      Return to FM Dashboard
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
