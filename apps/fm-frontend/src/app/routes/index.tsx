import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

// Layouts
import { AppShell } from '../../components/layout/AppShell';
import { FieldLayout } from '../../components/layout/FieldLayout';

// FM Core Features
import { FMDashboard } from '../../features/dashboard';
import { DashboardGate, LandingRedirect } from '../../features/dashboard/LandingRedirect';
import { OpsCentre } from '../../features/ops-centre';
import { WorkOrdersList, WorkOrderDetail } from '../../features/work-orders';
import { DispatchBoard } from '../../features/dispatch';
import { TriageQueue } from '../../features/service-requests';
import { AssetRegister, AssetDetail } from '../../features/assets';
import { LocationTree } from '../../features/locations';
import { LifecyclePlanner } from '../../features/lifecycle-plans';
import { PPMPlans } from '../../features/ppm';
import { PropertiesList } from '../../features/properties';
import { FMAnalytics } from '../../features/analytics';
import { CRMContacts } from '../../features/crm';
import { SuppliersList } from '../../features/suppliers';
import { FMApprovals } from '../../features/approvals';
import { SLAPolicies } from '../../features/sla-management';
import { InspectionsRegister } from '../../features/inspections';
import { DocumentsLibrary } from '../../features/documents';
import { TasksBoard } from '../../features/tasks';
import { NotificationsPage } from '../../features/notifications';
import { LoginPage } from '../../features/auth/LoginPage';
import { AuthCallback, MfaPage, RequireSignIn } from '../../features/auth/SignInGate';

// Field Features (PWA)
import { FieldJobList, FieldJobExecution, FieldAssetCapture } from '../../features/technicians';

// External Portals (Self-service)
import { FMCustomerPortal } from '../../features/customer-portal';
import { ContractorPortal } from '../../features/supplier-compliance';

// Settings & Governance
import { AISettings, UsersAndRoles, AuditLogViewer, ImportWizard } from '../../features/settings';

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Auth & Root redirect */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/mfa" element={<MfaPage />} />
      <Route path="/" element={<Navigate to="/app" replace />} />

      {/* Staff Console Routes (/app/...) */}
      <Route
        path="/app"
        element={
          <RequireSignIn>
            <AppShell />
          </RequireSignIn>
        }
      >
        <Route index element={<LandingRedirect />} />

        {/* FM Core Modules */}
        <Route path="fm/dashboard" element={<DashboardGate><FMDashboard /></DashboardGate>} />
        <Route path="fm/ops-centre" element={<OpsCentre />} />
        <Route path="fm/requests" element={<TriageQueue />} />
        <Route path="fm/work-orders" element={<WorkOrdersList />} />
        <Route path="fm/work-orders/:id" element={<WorkOrderDetail />} />
        <Route path="fm/dispatch" element={<DispatchBoard />} />
        <Route path="fm/planner" element={<PPMPlans />} />
        <Route path="fm/ppm" element={<PPMPlans />} />
        <Route path="fm/assets" element={<AssetRegister />} />
        <Route path="fm/assets/:id" element={<AssetDetail />} />
        <Route path="fm/locations" element={<LocationTree />} />
        <Route path="fm/lifecycle" element={<LifecyclePlanner />} />
        <Route path="fm/properties" element={<PropertiesList />} />
        <Route path="fm/analytics" element={<FMAnalytics />} />
        <Route path="fm/contacts" element={<CRMContacts />} />
        <Route path="documents" element={<DocumentsLibrary />} />
        <Route path="tasks" element={<TasksBoard />} />
        <Route path="notifications" element={<NotificationsPage />} />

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
      <Route
        path="/field"
        element={
          <RequireSignIn>
            <FieldLayout />
          </RequireSignIn>
        }
      >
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
  );
};
