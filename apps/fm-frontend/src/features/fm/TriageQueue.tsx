import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { X, Plus, Phone, Mail, Wrench, Globe, Activity } from 'lucide-react';
import { type WOPriority } from '../../types/fm';
import { problemText } from '../../lib/apiClient';
import { fetchPropertyOptions } from '../../lib/fmApi';
import { type ApiSupplier, fetchSuppliers } from '../../lib/fmRegistersApi';
import {
  type ApiServiceRequest,
  type ApiTechnician,
  assignWorkOrder,
  fetchServiceRequests,
  fetchTechnicians,
  markRequestDuplicate,
  rejectRequest,
  SOURCE_TEXT,
  triageRequest,
} from '../../lib/fmWorkApi';
import { fetchAllPages } from '../../lib/fmPropertiesApi';
import { LogServiceRequestModal } from './modals/LogServiceRequestModal';
import { cn } from '../../lib/utils';

const OPEN = new Set(['submitted', 'triaged']);

export const TriageQueue: React.FC = () => {
  const [requests, setRequests] = useState<ApiServiceRequest[]>([]);
  const [propertyNames, setPropertyNames] = useState<Record<string, string>>({});
  const [technicians, setTechnicians] = useState<ApiTechnician[]>([]);
  const [suppliers, setSuppliers] = useState<ApiSupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [convertingRequest, setConvertingRequest] = useState<ApiServiceRequest | null>(null);
  const [convertPriority, setConvertPriority] = useState<WOPriority>('P3');
  const [convertAssignee, setConvertAssignee] = useState('');
  const [convertNTE, setConvertNTE] = useState('');
  const [convertError, setConvertError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [props, list, techs, sups] = await Promise.all([
          fetchPropertyOptions().catch(() => []),
          fetchAllPages((cursor) => fetchServiceRequests({ cursor }), 1000),
          fetchTechnicians().catch(() => []),
          fetchSuppliers({ limit: 100 })
            .then((r) => r.data)
            .catch(() => []),
        ]);
        if (!active) return;
        setPropertyNames(Object.fromEntries(props.map((p) => [p.id, p.name])));
        setRequests(list.rows);
        setTechnicians(techs);
        setSuppliers(sups.filter((s) => s.status === 'active'));
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Service requests could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const replace = (updated: Partial<ApiServiceRequest> & { id: string }) =>
    setRequests((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));

  const handleConvert = (req: ApiServiceRequest) => {
    setConvertingRequest(req);
    setConvertPriority('P3');
    setConvertAssignee('');
    setConvertNTE('');
    setConvertError(null);
  };

  const handleConfirmConvert = async () => {
    if (!convertingRequest) return;
    const nteDollars = convertNTE.trim() ? Number(convertNTE) : null;
    if (nteDollars !== null && (!Number.isFinite(nteDollars) || nteDollars <= 0)) {
      setConvertError('The NTE budget must be a positive amount.');
      return;
    }
    setConverting(true);
    setConvertError(null);
    try {
      const wo = await triageRequest(convertingRequest.id, {
        priority: convertPriority,
        category: convertingRequest.category,
        convert: true,
        ...(nteDollars !== null ? { nte: { amountCents: Math.round(nteDollars * 100), currency: 'AUD' } } : {}),
      });
      replace({ id: convertingRequest.id, status: 'converted', workOrderId: wo.id });
      let assigned = '';
      if (convertAssignee) {
        const [kind, id] = convertAssignee.split(':') as ['tech' | 'sup', string];
        try {
          await assignWorkOrder(wo.id, kind === 'tech' ? { technicianId: id } : { supplierId: id });
          assigned = ` and assigned to ${kind === 'tech' ? technicians.find((t) => t.id === id)?.name : suppliers.find((s) => s.id === id)?.name}`;
        } catch (e) {
          assigned = `, but not assigned: ${problemText(e, 'the assignment failed')}`;
        }
      }
      setNotice(`${convertingRequest.number} converted to work order ${wo.number}${assigned}.`);
      setConvertingRequest(null);
    } catch (e) {
      setConvertError(problemText(e, 'The request could not be converted.'));
    } finally {
      setConverting(false);
    }
  };

  const handleClose = async (req: ApiServiceRequest, how: 'reject' | 'duplicate') => {
    setBusyId(req.id);
    setActionError(null);
    try {
      if (how === 'reject') await rejectRequest(req.id);
      else await markRequestDuplicate(req.id);
      replace({ id: req.id, status: how === 'reject' ? 'rejected' : 'duplicate' });
      setNotice(`${req.number} ${how === 'reject' ? 'rejected' : 'closed as a duplicate'}.`);
    } catch (e) {
      setActionError(problemText(e, 'The request could not be updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAddRequest = (created: ApiServiceRequest) => {
    setRequests((prev) => [created, ...prev]);
    setNotice(`Service request ${created.number} logged.`);
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">Helpdesk Triage & Service Requests</h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">Intake from the resident portal, staff, email and integrations; triage and convert to work orders</p>
        </div>

        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Log Service Request</span>
        </button>
      </div>

      {(loadError || actionError) && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError || actionError}
        </p>
      )}
      {notice && (
        <p role="status" className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
          {notice}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading service requests…
        </p>
      )}
      {!loading && !loadError && requests.length === 0 && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          No service requests yet.
        </p>
      )}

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
            render: (r) => <span className="font-sans font-bold text-[#102747] text-xs">{propertyNames[r.propertyId] ?? 'Property not in your list'}</span>,
          },
          {
            key: 'source',
            header: 'Intake Source',
            render: (r) => {
              const Icon = r.source === 'portal' ? Globe : r.source === 'email' ? Mail : r.source === 'api' ? Activity : Phone;
              const style = r.source === 'portal' ? CATEGORY_STYLES.teal : r.source === 'staff' ? CATEGORY_STYLES.sky : r.source === 'api' ? CATEGORY_STYLES.amber : CATEGORY_STYLES.slate;
              return (
                <span
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 w-[150px] px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap border shadow-2xs text-center',
                    style.bg,
                    style.text,
                    style.border,
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{SOURCE_TEXT[r.source] ?? r.source}</span>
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
                <p className="font-sans font-bold text-[#102747] text-xs line-clamp-1 cursor-default">{r.description}</p>
                <div className="hidden group-hover/desc:block absolute left-0 bottom-full mb-2 z-50 w-72 p-2.5 bg-[#08294A] text-white text-xs font-normal leading-relaxed rounded-lg shadow-xl border border-[#0D3866] pointer-events-none whitespace-normal">
                  {r.description}
                </div>
              </div>
            ),
          },
          {
            key: 'createdAt',
            header: 'Logged',
            className: 'whitespace-nowrap',
            render: (r) => (
              <div>
                <div className="font-sans font-bold text-[#102747] text-xs leading-snug">{r.createdAt.slice(0, 10)}</div>
                <div className="font-sans font-normal text-[11px] text-[#71849A]">
                  {r.accessConsent?.granted ? 'Access consent given' : r.requesterContactId ? 'Requester on file' : 'No requester on file'}
                </div>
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
            className: 'whitespace-nowrap min-w-[240px]',
            render: (r) =>
              OPEN.has(r.status) ? (
                <div className="flex items-center justify-start gap-1.5 whitespace-nowrap shrink-0">
                  <button
                    onClick={() => handleConvert(r)}
                    disabled={busyId === r.id}
                    className="px-2.5 py-1 text-xs font-bold bg-[#00B5A4] text-white rounded-md hover:bg-[#008F87] transition flex items-center gap-1 shadow-2xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">Convert to WO</span>
                  </button>
                  <button
                    onClick={() => void handleClose(r, 'duplicate')}
                    disabled={busyId === r.id}
                    className="px-2 py-1 text-xs font-semibold border border-slate-200 text-[#334B68] rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
                    title="Close as a duplicate of another request"
                  >
                    Duplicate
                  </button>
                  <button
                    onClick={() => void handleClose(r, 'reject')}
                    disabled={busyId === r.id}
                    className="px-2 py-1 text-xs font-semibold border border-slate-200 dark:border-slate-700 text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/20 whitespace-nowrap shrink-0 disabled:opacity-50"
                    title="Reject Request"
                  >
                    Reject
                  </button>
                </div>
              ) : r.workOrderId ? (
                <Link to={`/app/fm/work-orders/${r.workOrderId}`} className="text-xs font-bold text-[#1493B8] hover:underline">
                  Open work order
                </Link>
              ) : (
                <StatusBadge status="Closed" family="draft" />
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
                {propertyNames[convertingRequest.propertyId] ?? 'Property'} — {convertingRequest.category}
              </span>
              <p className="text-slate-500 text-[11px]">{convertingRequest.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="conv-priority" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Assign Priority Level *</label>
                <select
                  id="conv-priority"
                  value={convertPriority}
                  onChange={(e) => setConvertPriority(e.target.value as WOPriority)}
                  className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-bold"
                >
                  <option value="P1">P1 - Emergency</option>
                  <option value="P2">P2 - Urgent</option>
                  <option value="P3">P3 - Standard</option>
                  <option value="P4">P4 - Scheduled</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500">Due dates come from the property’s SLA policy.</p>
              </div>

              <div>
                <label htmlFor="conv-nte" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Initial NTE Budget ($, optional)</label>
                <input
                  id="conv-nte"
                  type="number"
                  min="0"
                  step="0.01"
                  value={convertNTE}
                  onChange={(e) => setConvertNTE(e.target.value)}
                  className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label htmlFor="conv-assignee" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Assignee (Technician / Contractor)</label>
              <select
                id="conv-assignee"
                value={convertAssignee}
                onChange={(e) => setConvertAssignee(e.target.value)}
                className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="">Leave unassigned (dispatch later)</option>
                {technicians.map((t) => (
                  <option key={t.id} value={`tech:${t.id}`}>
                    {t.name} (Technician{t.trades.length ? ` • ${t.trades.join(', ')}` : ''})
                  </option>
                ))}
                {suppliers.map((s) => (
                  <option key={s.id} value={`sup:${s.id}`}>
                    {s.name} (Contractor • {s.complianceStatus.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </div>

            {convertError && (
              <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
                {convertError}
              </p>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setConvertingRequest(null)} className="px-4 py-2 border rounded-lg text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmConvert()}
                disabled={converting}
                className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-soft"
              >
                {converting ? 'Issuing…' : 'Issue Work Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Log Request Modal */}
      <LogServiceRequestModal isOpen={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} onSubmit={handleAddRequest} />
    </div>
  );
};
