import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Truck, ArrowLeft } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { RequireSignIn } from '../auth/SignInGate';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../contexts/TenantContext';
import { problemText } from '../../lib/apiClient';
import {
  ACTION_TEXT,
  fetchComplianceRecords,
  fetchMyWorkOrders,
  supplierIdsOf,
  transitionJob,
  type ApiComplianceRecord,
  type ApiFieldWorkOrder,
} from '../../lib/fieldApi';
import { useCan } from '../../lib/myPermissions';

const panel = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-soft';
const OPEN = new Set(['assigned', 'accepted', 'in_progress', 'on_hold', 'awaiting_approval']);

/**
 * Contractor portal: the work orders assigned to the contractor's company (GET /fm/me/work-orders, which the API limits
 * to the caller's supplier) and that company's compliance records. Invoices and quotes have no contractor API yet.
 */
export const ContractorPortal: React.FC = () => (
  <RequireSignIn>
    <ContractorPortalBody />
  </RequireSignIn>
);

const ContractorPortalBody: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { tenant } = useTenant();
  const { can, loaded } = useCan();
  const canRead = can('fm.workorder.read');
  const canExecute = can('fm.workorder.execute');
  const canCompliance = can('supplier.compliance.upload');
  const [activeTab, setActiveTab] = useState<'jobs' | 'compliance'>('jobs');
  const [jobs, setJobs] = useState<ApiFieldWorkOrder[] | null>(null);
  const [records, setRecords] = useState<ApiComplianceRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const supplierIds = user ? supplierIdsOf(user.roles) : [];
  const supplierKey = supplierIds.join(',');

  const handleBack = () => {
    if (window.history.length > 2) navigate(-1);
    else navigate('/app/fm/dashboard');
  };

  const loadJobs = useCallback(async () => {
    try {
      const page = await fetchMyWorkOrders();
      setJobs(page.data.filter((w) => OPEN.has(w.status)));
    } catch (e) {
      setError(problemText(e, 'Your work orders could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    if (canRead) void loadJobs();
  }, [canRead, loadJobs]);

  useEffect(() => {
    if (!canCompliance || !supplierKey) return;
    let active = true;
    Promise.all(supplierKey.split(',').map(fetchComplianceRecords))
      .then((lists) => active && setRecords(lists.flat()))
      .catch((e) => active && setError(problemText(e, 'Compliance records could not be loaded.')));
    return () => {
      active = false;
    };
  }, [canCompliance, supplierKey]);

  const respond = async (wo: ApiFieldWorkOrder, to: 'accepted' | 'declined') => {
    setBusyId(wo.id);
    setError(null);
    try {
      await transitionJob(wo.id, to);
      await loadJobs();
    } catch (e) {
      setError(problemText(e, 'The work order could not be updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const tabCls = (on: boolean) => `px-3 py-1.5 rounded-lg transition ${on ? 'bg-white dark:bg-slate-700 text-[#08294A] dark:text-white shadow-sm font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;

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
          <div className="w-10 h-10 rounded-xl bg-[#08294A] flex items-center justify-center text-[#00B5A4] font-bold shadow-sm">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">Contractor Portal</h1>
            <p className="text-xs text-slate-500">{[user?.name, tenant.name].filter(Boolean).join(' · ')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl text-xs font-semibold">
          <button type="button" onClick={() => setActiveTab('jobs')} className={tabCls(activeTab === 'jobs')}>
            Assigned Work Orders{jobs ? ` (${jobs.length})` : ''}
          </button>
          {canCompliance && (
            <button type="button" onClick={() => setActiveTab('compliance')} className={tabCls(activeTab === 'compliance')}>
              Compliance Documents
            </button>
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}

      {loaded && !canRead && (
        <p role="status" className={`${panel} text-xs text-slate-600`}>
          Your account has no access to work orders.
        </p>
      )}

      {activeTab === 'jobs' && canRead && (
        <div className={panel}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Open Work Orders</h2>
          {!jobs && !error && <p className="text-xs text-slate-500">Loading…</p>}
          {jobs && jobs.length === 0 && <p className="text-xs text-slate-500">No open work orders are assigned to you.</p>}
          <div className="space-y-3">
            {jobs?.map((wo) => (
              <div key={wo.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#08294A] dark:text-slate-100">{wo.number}</span>
                    <StatusBadge status={wo.status} />
                    <span className="font-bold text-slate-500">{wo.priority}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{wo.description}</p>
                  <p className="text-[11px] text-slate-400">{wo.category}{wo.completeDueAt ? ` · due ${new Date(wo.completeDueAt).toLocaleString('en-AU')}` : ''}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canExecute && wo.status === 'assigned' && (
                    <>
                      <button type="button" disabled={busyId === wo.id} onClick={() => void respond(wo, 'accepted')} className="px-3 py-1.5 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold disabled:opacity-50">
                        {ACTION_TEXT.accepted}
                      </button>
                      <button type="button" disabled={busyId === wo.id} onClick={() => void respond(wo, 'declined')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold disabled:opacity-50">
                        {ACTION_TEXT.declined}
                      </button>
                    </>
                  )}
                  <Link to={`/field/job/${wo.id}`} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-[#1493B8]">
                    Open job
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'compliance' && canCompliance && (
        <div className={panel}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Compliance Records</h2>
          {supplierIds.length === 0 && <p className="text-xs text-slate-500">Your account is not linked to a contractor company.</p>}
          {supplierIds.length > 0 && !records && !error && <p className="text-xs text-slate-500">Loading…</p>}
          {records && records.length === 0 && <p className="text-xs text-slate-500">No compliance records are on file for your company.</p>}
          {records && records.length > 0 && (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[11px] uppercase text-slate-500">
                  <th className="py-1.5">Type</th>
                  <th className="py-1.5">Number</th>
                  <th className="py-1.5">Issuer</th>
                  <th className="py-1.5">Expires</th>
                  <th className="py-1.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="py-1.5 font-bold">{r.typeCode.replace(/_/g, ' ')}</td>
                    <td className="py-1.5 font-mono">{r.number ?? '—'}</td>
                    <td className="py-1.5">{r.issuer ?? '—'}</td>
                    <td className="py-1.5">{r.expiryDate ?? '—'}</td>
                    <td className="py-1.5">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-[11px] text-slate-500">Uploading new certificates is not available from this portal yet.</p>
        </div>
      )}
    </div>
  );
};
