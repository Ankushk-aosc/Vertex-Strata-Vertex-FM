import React from 'react';
import { useCan } from '../../services/api/myPermissions';
import { MeetingsTab } from './MeetingsTab';
import { SuppliersTab } from './SuppliersTab';
import { WorksTab } from './WorksTab';

interface OperationsManagementProps {
  initialTab?: 'works' | 'suppliers' | 'meetings';
}

/**
 * Operations: Works & Procurement, Suppliers, and Meetings & Voting, on the real API (operationsApi.ts). Each tab
 * shows a short notice instead of calling the API when the user lacks its permission, and hides every action the
 * user cannot take. The API still checks every request.
 */
export const OperationsManagement: React.FC<OperationsManagementProps> = ({ initialTab = 'works' }) => {
  const { can, loaded } = useCan();
  return (
    <div className="space-y-4">
      {initialTab === 'works' && <WorksTab can={can} loaded={loaded} />}
      {initialTab === 'suppliers' && <SuppliersTab can={can} loaded={loaded} />}
      {initialTab === 'meetings' && <MeetingsTab can={can} loaded={loaded} />}
    </div>
  );
};
