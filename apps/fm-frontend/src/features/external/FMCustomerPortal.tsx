import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Plus, ChevronRight, ArrowLeft } from 'lucide-react';
import { KPITile } from '../../components/ui/KPITile';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { RequireSignIn } from '../auth/SignInGate';
import { useTenant } from '../../contexts/TenantContext';
import { problemText } from '../../lib/apiClient';
import { fetchPortalRequests, type ApiPortalRequest } from '../../lib/fieldApi';
import { approvalRef, decideApproval, fetchApprovals, type ApiApproval } from '../../lib/fmWorkApi';
import { useCan } from '../../lib/myPermissions';
import { CreateServiceRequestModal } from '../fm/modals/CreateServiceRequestModal';

const panel = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-soft';
const STEP_DONE = 'font-bold text-[#008F87]';

/** Submitted → triaged → work order raised → work order completed, from the request's own status and work order. */
function steps(r: ApiPortalRequest): Array<{ label: string; done: boolean }> {
  const triaged = r.status !== 'submitted';
  const woDone = !!r.workOrder && ['completed', 'verified', 'closed'].includes(r.workOrder.status);
  return [
    { label: 'Submitted', done: true },
    { label: r.status === 'rejected' ? 'Rejected' : r.status === 'duplicate' ? 'Duplicate' : 'Triaged', done: triaged },
    { label: r.workOrder ? `Work order ${r.workOrder.number}` : 'Work order', done: !!r.workOrder },
    { label: 'Completed', done: woDone },
  ];
}

/**
 * Customer (fm_client) portal: the caller's service requests (GET/POST /fm/portal/requests, fm.request.create) and
 * the approvals waiting on them (GET /approvals, POST /approvals/{id}/decision, fm.approval.decide).
 */
export const FMCustomerPortal: React.FC = () => (
  <RequireSignIn>
    <FMCustomerPortalBody />
  </RequireSignIn>
);

const FMCustomerPortalBody: React.FC = () => {
  const navigate = useNavigate();
  const { tenant } = useTenant();
  const { can, loaded } = useCan();
  const canRequest = can('fm.request.create');
  const canDecide = can('fm.approval.decide');
  const [requests, setRequests] = useState<ApiPortalRequest[] | null>(null);
  const [approvals, setApprovals] = useState<ApiApproval[]>([]);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'requests' | 'approvals'>('requests');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleBack = () => {
    if (window.history.length > 2) navigate(-1);
    else navigate('/app/fm/dashboard');
  };

  const loadRequests = useCallback(async () => {
    try {
      setRequests(await fetchPortalRequests());
    } catch (e) {
      setError(problemText(e, 'Your requests could not be loaded.'));
    }
  }, []);

  const loadApprovals = useCallback(async () => {
    try {
      setApprovals(await fetchApprovals('pending'));
    } catch (e) {
      setError(problemText(e, 'Approvals could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    if (canRequest) void loadRequests();
  }, [canRequest, loadRequests]);
  useEffect(() => {
    if (canDecide) void loadApprovals();
  }, [canDecide, loadApprovals]);

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setBusyId(id);
    setError(null);
    try {
      await decideApproval(id, decision);
      await loadApprovals();
    } catch (e) {
      setError(problemText(e, 'The decision could not be recorded.'));
    } finally {
      setBusyId(null);
    }
  };

  const open = (requests ?? []).filter((r) => r.workOrder && !['completed', 'verified', 'closed', 'cancelled'].includes(r.workOrder.status)).length;
  const waiting = (requests ?? []).filter((r) => r.status === 'submitted').length;
  const shown = canRequest ? activeTab : 'approvals';
  const tab = (on: boolean) => `px-4 py-2 rounded-lg transition flex items-center gap-1.5 ${on ? 'bg-[#08294A] text-white font-bold shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800'}`;

  return (
    <div className="min-h-screen bg-[#F0F4F8] p-4 sm:p-6 max-w-7xl mx-auto space-y-6 font-sans">
      <header className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#00B5A4]" />
            <span>Back</span>
          </button>
          <div className="w-10 h-10 rounded-xl bg-[#08294A] flex items-center justify-center text-[#00B5A4] font-bold">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">Facilities Service Portal</h1>
            <p className="text-xs text-slate-500">{tenant.name || ' '}</p>
          </div>
        </div>

        {canRequest && (
          <button type="button" onClick={() => setIsRequestModalOpen(true)} className="flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-soft transition">
            <Plus className="w-4 h-4" />
            <span>Raise Service Request</span>
          </button>
        )}
      </header>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}

      {loaded && !canRequest && !canDecide && (
        <p role="status" className={`${panel} text-xs text-slate-600`}>
          Your account has no access to the service portal.
        </p>
      )}

      {canRequest && requests && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KPITile title="Requests" value={String(requests.length)} subtitle="Requests you can see" />
          <KPITile title="Awaiting triage" value={String(waiting)} />
          <KPITile title="Work orders in progress" value={String(open)} />
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-semibold">
        {canRequest && (
          <button type="button" onClick={() => setActiveTab('requests')} className={tab(shown === 'requests')}>
            My Requests & Jobs{requests ? ` (${requests.length})` : ''}
          </button>
        )}
        {canDecide && (
          <button type="button" onClick={() => setActiveTab('approvals')} className={tab(shown === 'approvals')}>
            <span>Pending Approvals</span>
            {approvals.length > 0 && <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center font-bold">{approvals.length}</span>}
          </button>
        )}
      </div>

      {shown === 'requests' && canRequest && (
        <div className={panel}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Service Requests</h2>
          {!requests && !error && <p className="text-xs text-slate-500">Loading…</p>}
          {requests && requests.length === 0 && <p className="text-xs text-slate-500">No service requests yet. Use “Raise Service Request” to log an issue.</p>}
          <div className="space-y-3">
            {requests?.map((sr) => (
              <div key={sr.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-sans font-bold text-[#102747] text-xs">{sr.number}</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">• {sr.category}</span>
                    {sr.propertyName && <span className="text-slate-400">• {sr.propertyName}</span>}
                  </div>
                  <StatusBadge status={sr.workOrder?.status ?? sr.status} />
                </div>
                <p className="text-slate-600 dark:text-slate-300">{sr.description}</p>
                <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                  {steps(sr).map((s, i) => (
                    <React.Fragment key={s.label}>
                      {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300" />}
                      <span className={s.done ? STEP_DONE : ''}>
                        {i + 1}. {s.label} {s.done && '✔'}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
                {sr.workOrder?.scheduledStart && <p className="text-[11px] text-slate-500">Scheduled {new Date(sr.workOrder.scheduledStart).toLocaleString('en-AU')}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {shown === 'approvals' && canDecide && (
        <div className={panel}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Work Order Variation & Quote Approvals</h2>
          {approvals.length === 0 && <p className="text-xs text-slate-500">Nothing is waiting for your approval.</p>}
          <div className="space-y-3">
            {approvals.map((a) => (
              <div key={a.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">{a.title}</div>
                  <div className="text-slate-500">Ref: {approvalRef(a)}{a.context?.reason ? ` • ${a.context.reason}` : ''}</div>
                  {a.amount && (
                    <div className="text-[11px] pt-1">
                      Requested: <MoneyText cents={a.amount.amountCents} currency={a.amount.currency} className="font-bold text-slate-900 dark:text-slate-100" />
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" disabled={busyId === a.id} onClick={() => void decide(a.id, 'reject')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold disabled:opacity-50">
                    Reject
                  </button>
                  <button type="button" disabled={busyId === a.id} onClick={() => void decide(a.id, 'approve')} className="px-4 py-1.5 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold disabled:opacity-50">
                    Approve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <CreateServiceRequestModal isOpen={isRequestModalOpen} onClose={() => setIsRequestModalOpen(false)} onSubmit={(sr) => setRequests((prev) => [sr, ...(prev ?? [])])} />
    </div>
  );
};
