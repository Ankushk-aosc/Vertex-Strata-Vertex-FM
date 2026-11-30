import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { X, Plus, Phone, Mail, Wrench, Globe, Activity } from 'lucide-react';
import { type ServiceRequest, type WOPriority } from '../../types/fm';
import { mockServiceRequests, mockTechnicians, mockSuppliers } from '../../lib/mockData';
import { CreateServiceRequestModal } from './modals/CreateServiceRequestModal';
import { cn } from '../../lib/utils';

export const TriageQueue: React.FC = () => {
  const [requests, setRequests] = useState<ServiceRequest[]>(mockServiceRequests);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [convertingRequest, setConvertingRequest] = useState<ServiceRequest | null>(null);
  const [convertPriority, setConvertPriority] = useState<WOPriority>('P2');
  const [convertAssignee, setConvertAssignee] = useState(mockTechnicians[0]?.name);
  const [convertNTE, setConvertNTE] = useState('1200');

  const handleConvert = (req: ServiceRequest) => {
    setConvertingRequest(req);
  };

  const handleConfirmConvert = () => {
    if (!convertingRequest) return;
    setRequests(
      requests.map((r) => (r.id === convertingRequest.id ? { ...r, status: 'converted' } : r))
    );
    alert(`Request ${convertingRequest.number} successfully converted to reactive Work Order with Priority ${convertPriority} assigned to ${convertAssignee}!`);
    setConvertingRequest(null);
  };

  const handleReject = (reqId: string) => {
    setRequests(requests.map((r) => (r.id === reqId ? { ...r, status: 'rejected' } : r)));
  };

  // The modal builds a complete request; its prop type is Partial for the shared modal signature.
  const handleAddRequest = (newSR: Partial<ServiceRequest>) => {
    setRequests([newSR as ServiceRequest, ...requests]);
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Helpdesk Triage & Service Requests
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Intake from Customer Portal, phone, email & IoT sensors; triage and convert to work orders
          </p>
        </div>

        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Log Service Request</span>
        </button>
      </div>

      <DataTable
        data={requests}
        keyExtractor={(r) => r.id}
        columns={[
          {
            key: 'number',
            header: 'Request Number',
            render: (r) => <span className="font-sans font-bold text-[#102747] text-xs">{r.number}</span>,
          },
          {
            key: 'propertyName',
            header: 'Property',
            render: (r) => <span className="font-sans font-bold text-[#102747] text-xs">{r.propertyName}</span>,
          },
          {
            key: 'source',
            header: 'Intake Source',
            render: (r) => {
              const getBadgeConfig = () => {
                switch (r.source) {
                  case 'resident_portal':
                    return {
                      label: 'Resident Portal',
                      Icon: Globe,
                      className: `${CATEGORY_STYLES.teal.bg} ${CATEGORY_STYLES.teal.text} ${CATEGORY_STYLES.teal.border}`,
                    };
                  case 'phone':
                    return {
                      label: 'Phone Intake',
                      Icon: Phone,
                      className: `${CATEGORY_STYLES.sky.bg} ${CATEGORY_STYLES.sky.text} ${CATEGORY_STYLES.sky.border}`,
                    };
                  case 'email':
                    return {
                      label: 'Email Intake',
                      Icon: Mail,
                      className: `${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`,
                    };
                  case 'iot_sensor':
                    return {
                      label: 'IoT Sensor',
                      Icon: Activity,
                      className: `${CATEGORY_STYLES.amber.bg} ${CATEGORY_STYLES.amber.text} ${CATEGORY_STYLES.amber.border}`,
                    };
                  default:
                    return {
                      label: (r.source as string).replace('_', ' '),
                      Icon: Globe,
                      className: `${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`,
                    };
                }
              };
              const { label, Icon, className } = getBadgeConfig();
              return (
                <span
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 w-[140px] px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap border shadow-2xs text-center',
                    className
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </span>
              );
            },
          },
          {
            key: 'category',
            header: 'Category',
            render: (r) => <span className="font-sans font-bold text-[#102747] text-xs">{r.category}</span>,
          },
          {
            key: 'description',
            header: 'Reported Fault Description',
            className: 'min-w-[200px]',
            render: (r) => (
              <div className="relative group/desc max-w-[260px]">
                <p className="font-sans font-bold text-[#102747] text-xs line-clamp-1 cursor-default">
                  {r.description}
                </p>
                <div className="hidden group-hover/desc:block absolute left-0 bottom-full mb-2 z-50 w-72 p-2.5 bg-[#08294A] text-white text-xs font-normal leading-relaxed rounded-lg shadow-xl border border-[#0D3866] pointer-events-none whitespace-normal">
                  {r.description}
                </div>
              </div>
            ),
          },
          {
            key: 'requesterName',
            header: 'Requester',
            className: 'min-w-[175px]',
            render: (r) => (
              <div>
                <div className="font-sans font-bold text-[#102747] text-xs leading-snug">{r.requesterName}</div>
                <div className="font-sans font-normal text-[11px] text-[#71849A]">{r.requesterPhone}</div>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (r) => <StatusBadge status={r.status} />,
          },
          {
            key: 'actions',
            header: 'Triage Actions',
            align: 'left',
            className: 'whitespace-nowrap min-w-[200px]',
            render: (r) =>
              r.status === 'new' || r.status === 'triaged' ? (
                <div className="flex items-center justify-start gap-1.5 whitespace-nowrap shrink-0">
                  <button
                    onClick={() => handleConvert(r)}
                    className="px-2.5 py-1 text-xs font-bold bg-[#00B5A4] text-white rounded-md hover:bg-[#008F87] transition flex items-center gap-1 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">Convert to WO</span>
                  </button>
                  <button
                    onClick={() => handleReject(r.id)}
                    className="px-2 py-1 text-xs font-semibold border border-slate-200 dark:border-slate-700 text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/20 whitespace-nowrap shrink-0"
                    title="Reject Request"
                  >
                    Reject
                  </button>
                </div>
              ) : (
                <StatusBadge status="Triaged" family="info" />
              ),
          },
        ]}
      />

      {/* Convert to WO Modal */}
      {convertingRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 space-y-4 animate-in zoom-in-95 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#00B5A4]" />
                <span>Convert {convertingRequest.number} to Work Order</span>
              </h3>
              <button onClick={() => setConvertingRequest(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl space-y-1">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                {convertingRequest.propertyName} — {convertingRequest.category}
              </span>
              <p className="text-slate-500 text-[11px]">{convertingRequest.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Assign Priority Level *
                </label>
                <select
                  value={convertPriority}
                  onChange={(e) => setConvertPriority(e.target.value as typeof convertPriority)}
                  className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-bold"
                >
                  <option value="P1">P1 - Emergency (4h completion)</option>
                  <option value="P2">P2 - Urgent (24h completion)</option>
                  <option value="P3">P3 - Standard (5 business days)</option>
                  <option value="P4">P4 - Scheduled (20 business days)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Initial NTE Budget ($)
                </label>
                <input
                  type="number"
                  value={convertNTE}
                  onChange={(e) => setConvertNTE(e.target.value)}
                  className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Assignee (Technician / Contractor) *
              </label>
              <select
                value={convertAssignee}
                onChange={(e) => setConvertAssignee(e.target.value)}
                className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {mockTechnicians.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name} (Lead Tech • {t.trade})
                  </option>
                ))}
                {mockSuppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} (Contractor • {s.trades.join(', ')})
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvertingRequest(null)}
                className="px-4 py-2 border rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmConvert}
                className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-soft"
              >
                Issue Work Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Log Request Modal */}
      <CreateServiceRequestModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleAddRequest}
      />
    </div>
  );
};
