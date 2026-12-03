import React from 'react';
import { Navigate } from 'react-router-dom';
import { firstAllowedPath } from '../../constants/navigation';
import { useCan } from '../../services/api/myPermissions';

/** Sends the user to the first screen their roles allow (GET /me), so nobody lands on a page the API would refuse. */
export const LandingRedirect: React.FC = () => {
  const { can, loaded } = useCan();
  if (!loaded) return <div className="p-6 text-xs text-slate-500">Loading…</div>;
  return <Navigate to={firstAllowedPath(can)} replace />;
};

/** The portfolio dashboard needs strata.report.run; anyone else goes to their first allowed screen instead of a 403. */
export const DashboardGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { can, loaded } = useCan();
  if (!loaded) return <div className="p-6 text-xs text-slate-500">Loading…</div>;
  if (!can('strata.report.run')) return <Navigate to={firstAllowedPath(can)} replace />;
  return <>{children}</>;
};
