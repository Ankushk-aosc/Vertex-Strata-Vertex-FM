import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ClipboardList, ArrowRight, X, Check } from 'lucide-react';
import { ServiceRequest } from '../../types/fm';

export const TriageQueue: React.FC = () => {
  const [requests, setRequests] = useState<ServiceRequest[]>([
    {
      id: 'req-1',
      number: 'SR-10492',
      propertyId: 'prop-01',
      propertyName: 'The Pacific Heights',
      source: 'resident_portal',
      category: 'Plumbing',
      description: 'Water leak dripping through basement B1 ceiling near visitor parking bay 4.',
      requesterName: 'Elena Rostova (Unit 102)',
      requesterPhone: '0423 456 789',
      status: 'new',
      createdDate: '2026-11-23T07:45:00Z',
    },
    {
      id: 'req-2',
      number: 'SR-10493',
      propertyId: 'prop-01',
      propertyName: 'The Pacific Heights',
      source: 'phone',
      category: 'Security',
      description: 'Visitor intercom buzzer not connecting to Unit 201 handset.',
      requesterName: 'David Thorne (Unit 201)',
      requesterPhone: '0434 567 890',
      status: 'new',
      createdDate: '2026-11-23T08:15:00Z',
    },
  ]);

  const handleConvert = (reqId: string) => {
    alert(`Request ${reqId} converted into Work Order WO-8804 (Priority P2 assigned).`);
    setRequests(requests.map((r) => (r.id === reqId ? { ...r, status: 'converted' } : r)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Service Requests & Helpdesk Triage
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Resident and IoT service requests, deduplication, and priority conversion to work orders
          </p>
        </div>
      </div>

      <DataTable
        data={requests}
        keyExtractor={(r) => r.id}
        columns={[
          { key: 'number', header: 'Request #' },
          { key: 'propertyName', header: 'Property' },
          { key: 'source', header: 'Source' },
          { key: 'category', header: 'Category' },
          { key: 'description', header: 'Reported Issue' },
          { key: 'requesterName', header: 'Requester' },
          {
            key: 'status',
            header: 'Status',
            render: (r) => <StatusBadge status={r.status} />,
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) => (
              <button
                onClick={() => handleConvert(r.id)}
                className="px-2.5 py-1 text-xs font-semibold bg-sky-600 text-white rounded hover:bg-sky-700"
              >
                Convert to Work Order
              </button>
            ),
          },
        ]}
      />
    </div>
  );
};
