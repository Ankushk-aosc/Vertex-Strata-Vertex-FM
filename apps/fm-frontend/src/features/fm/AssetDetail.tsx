import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Building2, MapPin, Calendar, ShieldCheck, AlertTriangle, FileText, Plus, Cpu, CheckCircle2 } from 'lucide-react';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { EmptyState } from '../../components/ui/UXStates';
import { type WorkOrder, type WOPriority } from '../../types/fm';
import { ApiProblemError, problemText } from '../../lib/apiClient';
import { createWorkOrderApi, fetchPropertyOptions } from '../../lib/fmApi';
import {
  type ApiAsset,
  type ApiAssetHistory,
  type ApiDocument,
  type ApiMaintenancePlan,
  conditionText,
  criticalityText,
  daysUntil,
  fetchAsset,
  fetchAssetHistory,
  fetchEntityDocuments,
  fetchMaintenancePlans,
  fetchPropertyLocations,
} from '../../lib/fmRegistersApi';
import { CreateWorkOrderModal } from './modals/CreateWorkOrderModal';
import { cn } from '../../lib/utils';

type AssetTab = 'overview' | 'work_orders' | 'plans' | 'documents';

/** A tab's data: loaded, or the reason it is not shown (e.g. no permission). */
type Section<T> = { data: T } | { error: string };

async function section<T>(p: Promise<T>, fallback: string): Promise<Section<T>> {
  try {
    return { data: await p };
  } catch (e) {
    return { error: problemText(e, fallback) };
  }
}

function sizeText(bytes: number): string {
  return bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const AssetDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<AssetTab>('overview');
  const [isWOModalOpen, setIsWOModalOpen] = useState(false);
  const [woError, setWoError] = useState<string | null>(null);

  const [asset, setAsset] = useState<ApiAsset | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [propertyName, setPropertyName] = useState<string>('');
  const [locationName, setLocationName] = useState<string>('');
  const [history, setHistory] = useState<Section<ApiAssetHistory> | null>(null);
  const [plans, setPlans] = useState<Section<ApiMaintenancePlan[]> | null>(null);
  const [documents, setDocuments] = useState<Section<ApiDocument[]> | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const a = await fetchAsset(id);
        if (!active) return;
        setAsset(a);
        const [props, locs, hist, pl, docs] = await Promise.all([
          fetchPropertyOptions().catch(() => []),
          a.locationId ? fetchPropertyLocations(a.propertyId).catch(() => []) : Promise.resolve([]),
          section(fetchAssetHistory(a.id), 'Work order history could not be loaded.'),
          section(
            fetchMaintenancePlans(a.propertyId).then((all) => all.filter((p) => p.targetType === 'asset' && p.targetId === a.id)),
            'Maintenance plans could not be loaded.',
          ),
          section(fetchEntityDocuments('asset', a.id), 'Documents could not be loaded.'),
        ]);
        if (!active) return;
        setPropertyName(props.find((p) => p.id === a.propertyId)?.name ?? '');
        setLocationName(locs.find((l) => l.id === a.locationId)?.name ?? '');
        setHistory(hist);
        setPlans(pl);
        setDocuments(docs);
      } catch (e) {
        if (!active) return;
        if (e instanceof ApiProblemError && e.status === 404) setNotFound(true);
        else setLoadError(problemText(e, 'The asset could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const handleCreateWO = async (newWO: Partial<WorkOrder>) => {
    setWoError(null);
    try {
      const created = await createWorkOrderApi({
        propertyId: newWO.propertyId || asset?.propertyId || '',
        priority: (newWO.priority ?? 'P3') as WOPriority,
        category: newWO.category || asset?.assetTypeName || 'General Maintenance',
        description: newWO.description ?? '',
        ...(newWO.nteAmountCents ? { nte: { amountCents: newWO.nteAmountCents, currency: asset?.replacementCost?.currency ?? 'AUD' } } : {}),
        ...(newWO.checklist?.length ? { checklist: newWO.checklist.map((c) => ({ label: c.label })) } : {}),
      });
      setIsWOModalOpen(false);
      navigate(`/app/fm/work-orders/${created.id}`);
    } catch (e) {
      setWoError(problemText(e, 'The work order could not be raised.'));
      setIsWOModalOpen(false);
    }
  };

  const back = (
    <button
      onClick={() => navigate('/app/fm/assets')}
      className="px-4 py-2 bg-[#00B5A4] text-white rounded-lg text-xs font-bold hover:bg-[#008F87] transition cursor-pointer"
    >
      Back to Asset Register
    </button>
  );

  if (loading) {
    return (
      <p role="status" className="bg-white rounded-xl border border-[#E5EEF5] p-6 text-xs text-[#334B68] font-medium">
        Loading asset…
      </p>
    );
  }

  if (notFound || loadError || !asset) {
    return (
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-6">
        <EmptyState
          title={notFound ? 'Asset not found' : 'Asset could not be loaded'}
          description={loadError ?? 'The requested asset could not be located or you do not have permission to view this scope.'}
          action={back}
        />
      </div>
    );
  }

  const workOrders = history && 'data' in history ? history.data.workOrders : [];
  const assetPlans = plans && 'data' in plans ? plans.data : [];
  const docs = documents && 'data' in documents ? documents.data : [];

  const daysToExpiry = daysUntil(asset.warrantyExpiry);
  const warrantyStatus =
    daysToExpiry === null ? 'No Warranty Recorded' : daysToExpiry < 0 ? 'Expired' : daysToExpiry <= 90 ? 'Expiring Soon' : 'Active Warranty';

  const tabs: { id: AssetTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview & Specs' },
    { id: 'work_orders', label: 'Work Orders', count: history && 'data' in history ? workOrders.length : undefined },
    { id: 'plans', label: 'PPM Plans', count: plans && 'data' in plans ? assetPlans.length : undefined },
    { id: 'documents', label: 'Documents & Manuals', count: documents && 'data' in documents ? docs.length : undefined },
  ];

  const sectionError = (s: Section<unknown> | null) =>
    s && 'error' in s ? (
      <p role="alert" className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-800 font-medium">
        {s.error}
      </p>
    ) : null;

  return (
    <div className="space-y-4 font-sans">
      <button
        onClick={() => navigate('/app/fm/assets')}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1493B8] hover:text-[#08294A] transition cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Asset Register
      </button>

      {woError && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {woError}
        </p>
      )}

      <EntityHeader
        title={`${asset.code} — ${asset.name}`}
        subtitle={[propertyName || 'Property not in your list', locationName].filter(Boolean).join(' • ')}
        status={asset.status}
        statusFamily={asset.status === 'active' ? 'done' : asset.status === 'inactive' ? 'warning' : 'error'}
        keyFacts={[
          { label: 'Asset Type', value: asset.assetTypeName ?? '—' },
          { label: 'Criticality', value: criticalityText(asset.criticality).toUpperCase() },
          { label: 'Condition', value: conditionText(asset.condition).toUpperCase() },
          { label: 'Replacement Cost', value: asset.replacementCost ? <MoneyText cents={asset.replacementCost.amountCents} /> : '—' },
        ]}
        secondaryActions={
          <span
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1',
              daysToExpiry === null
                ? 'bg-slate-50 text-slate-600 border-slate-200'
                : daysToExpiry < 0
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : daysToExpiry <= 90
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            )}
          >
            {daysToExpiry !== null && daysToExpiry < 0 ? <AlertTriangle className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
            {warrantyStatus}
          </span>
        }
        primaryActions={
          <button
            onClick={() => setIsWOModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Raise Work Order</span>
          </button>
        }
      />

      {/* Tabs Bar */}
      <div className="bg-white rounded-xl border border-[#E5EEF5] shadow-[0_1px_3px_rgba(8,41,74,0.03)] overflow-hidden">
        <div className="flex items-center gap-1 px-4 pt-3 border-b border-[#F0F5FA] overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'px-3.5 py-2 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5',
                activeTab === tab.id
                  ? 'border-[#00B5A4] text-[#008F87]'
                  : 'border-transparent text-[#71849A] hover:text-[#102747]'
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#F4F8FC] text-[#334B68]">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="p-5 sm:p-6">
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-5">
                <h3 className="text-sm font-bold text-[#102747] flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#008F87]" />
                  Technical Specifications & Attributes
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-[#F9FBFD] p-4 rounded-xl border border-[#E5EEF5] text-xs">
                  <div>
                    <div className="text-[#71849A] font-medium">Make / Manufacturer</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.make || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Model Number</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.model || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Serial Number</div>
                    <div className="font-mono font-semibold text-[#102747] mt-0.5">{asset.serial || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Install Date</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.installDate ?? '—'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Warranty Expiry</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.warrantyExpiry ?? '—'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Location Space</div>
                    <div className="font-bold text-[#1493B8] mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {locationName || (asset.locationId ? 'Not visible to you' : 'Not set')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Remaining Life</div>
                    <div className="font-bold text-[#102747] mt-0.5">
                      {asset.remainingLifeYears == null ? '—' : `${asset.remainingLifeYears} years`}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#102747]">Asset Tag</h3>
                <div className="rounded-xl border border-[#E5EEF5] bg-[#F4F8FC] p-4 flex flex-col items-center justify-center text-center space-y-2 min-h-[160px]">
                  <Building2 className="w-8 h-8 text-[#008F87]/60" />
                  <div className="text-xs font-bold text-[#102747]">{asset.code}</div>
                  <div className="text-[11px] text-[#71849A]">Asset code for tagging and field look-up</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'work_orders' && (
            <div className="space-y-3">
              {sectionError(history)}
              {history && 'data' in history && workOrders.length === 0 ? (
                <EmptyState
                  title="No work orders linked"
                  description="No reactive or preventive work orders have been logged for this asset yet."
                />
              ) : (
                workOrders.map((wo) => (
                  <Link
                    key={wo.id}
                    to={`/app/fm/work-orders/${wo.id}`}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EEF5] hover:border-[#00B5A4] hover:bg-[#F9FBFD] transition"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-[#102747]">{wo.number}</span>
                        <PriorityBadge priority={wo.priority as WOPriority} />
                        <StatusBadge status={wo.status} />
                      </div>
                      <p className="text-xs text-[#334B68] font-medium">{wo.category}</p>
                    </div>
                    <div className="text-right text-[11px] text-[#71849A]">
                      <div className="font-semibold text-[#102747]">
                        <MoneyText cents={wo.costCents} />
                      </div>
                      <div>{wo.completedAt ? `Completed ${wo.completedAt.slice(0, 10)}` : `Raised ${wo.createdAt.slice(0, 10)}`}</div>
                    </div>
                  </Link>
                ))
              )}
            </div>
          )}

          {activeTab === 'plans' && (
            <div className="space-y-3">
              {sectionError(plans)}
              {plans && 'data' in plans && assetPlans.length === 0 ? (
                <EmptyState
                  title="No PPM plans assigned"
                  description="Create a preventive maintenance schedule to automate recurring inspections."
                />
              ) : (
                assetPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EEF5] bg-[#F9FBFD]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#008F87]" />
                        <span className="font-bold text-xs text-[#102747]">{plan.name}</span>
                        {plan.isStatutory && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Statutory
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#71849A]">
                        Rule: <code className="font-mono text-[#102747]">{plan.rrule}</code> • Trade: {plan.trade || '—'}
                      </div>
                    </div>
                    <div className={cn('flex items-center gap-1.5 text-xs font-bold', plan.active === false ? 'text-[#71849A]' : 'text-emerald-700')}>
                      <CheckCircle2 className="w-4 h-4" /> {plan.active === false ? 'Inactive' : 'Active'}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'documents' && (
            <div className="space-y-3">
              {sectionError(documents)}
              {documents && 'data' in documents && docs.length === 0 ? (
                <EmptyState title="No documents" description="No manuals, certificates or photos are attached to this asset." />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {docs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EEF5] bg-white"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#E6F8F6] text-[#008F87] flex items-center justify-center">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[#102747]">{doc.title}</div>
                          <div className="text-[11px] text-[#71849A]">
                            {doc.kind} • {sizeText(doc.sizeBytes)} • {doc.createdAt.slice(0, 10)}
                            {doc.scanStatus !== 'clean' ? ` • scan: ${doc.scanStatus}` : ''}
                          </div>
                        </div>
                      </div>
                      <Link
                        to="/app/documents"
                        className="text-xs font-bold text-[#1493B8] hover:underline"
                      >
                        Open
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isWOModalOpen && (
        <CreateWorkOrderModal
          isOpen={isWOModalOpen}
          onClose={() => setIsWOModalOpen(false)}
          onSubmit={handleCreateWO}
        />
      )}
    </div>
  );
};
