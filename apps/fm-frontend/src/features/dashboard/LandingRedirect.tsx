import React from 'react';
import { Navigate } from 'react-router-dom';
import { firstAllowedPath } from '../../config/navigation';
import { useCan } from '../../lib/myPermissions';

/** Sends the user to the first screen their roles allow (GET /me), so nobody lands on a page the API would refuse. */
export const LandingRedirect: React.FC = () => {
  const { can, loaded } = useCan();
  if (!loaded) return <div className="p-6 text-xs text-slate-500">Loading…</div>;
  return <Navigate to={firstAllowedPath(can)} replace />;
};

/** The FM dashboard needs fm.workorder.read; anyone else goes to their first allowed screen instead of a 403. */
export const DashboardGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { can, loaded } = useCan();
  if (!loaded) return <div className="p-6 text-xs text-slate-500">Loading…</div>;
  if (!can('fm.workorder.read')) return <Navigate to={firstAllowedPath(can)} replace />;
  return <>{children}</>;
};
