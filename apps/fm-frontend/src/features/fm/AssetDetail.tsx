import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Building2, MapPin, Calendar, ShieldCheck, AlertTriangle, FileText, Plus, Cpu, CheckCircle2 } from 'lucide-react';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { EmptyState } from '../../components/ui/UXStates';
import { mockAssets, mockWorkOrders, mockMaintenancePlans } from '../../lib/mockData';
import { CreateWorkOrderModal } from './modals/CreateWorkOrderModal';
import { cn } from '../../lib/utils';

type AssetTab = 'overview' | 'work_orders' | 'plans' | 'documents';

export const AssetDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<AssetTab>('overview');
  const [isWOModalOpen, setIsWOModalOpen] = useState(false);

  const asset = mockAssets.find((a) => a.id === id);

  if (!asset) {
    return (
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-6">
        <EmptyState
          title="Asset not found"
          description="The requested asset could not be located or you do not have permission to view this scope."
          action={
            <button
              onClick={() => navigate('/app/fm/assets')}
              className="px-4 py-2 bg-[#00B5A4] text-white rounded-lg text-xs font-bold hover:bg-[#008F87] transition cursor-pointer"
            >
              Back to Asset Register
            </button>
          }
        />
      </div>
    );
  }

  const linkedWOs = mockWorkOrders.filter(
    (w) => w.assetId === asset.id || (w.propertyId === asset.propertyId && w.category === asset.type)
  );
  const linkedPlans = mockMaintenancePlans.filter(
    (p) => p.propertyId === asset.propertyId && p.targetAssetType.toLowerCase().includes(asset.type.toLowerCase())
  );

  const warrantyDate = new Date(asset.warrantyExpiry);
  const now = new Date();
  const daysToExpiry = Math.ceil((warrantyDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const warrantyStatus =
    daysToExpiry < 0 ? 'Expired' : daysToExpiry <= 90 ? 'Expiring Soon' : 'Active Warranty';

  const tabs: { id: AssetTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview & Specs' },
    { id: 'work_orders', label: 'Work Orders', count: linkedWOs.length },
    { id: 'plans', label: 'PPM Plans', count: linkedPlans.length },
    { id: 'documents', label: 'Documents & Manuals', count: 2 },
  ];

  return (
    <div className="space-y-4 font-sans">
      <button
        onClick={() => navigate('/app/fm/assets')}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1493B8] hover:text-[#08294A] transition cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Asset Register
      </button>

      <EntityHeader
        title={`${asset.code} — ${asset.name}`}
        subtitle={`${asset.propertyName} • ${asset.locationName}`}
        status={asset.status}
        statusFamily={asset.status === 'operational' ? 'done' : asset.status === 'degraded' ? 'warning' : 'error'}
        keyFacts={[
          { label: 'Asset Type', value: asset.type },
          { label: 'Criticality', value: asset.criticality.toUpperCase() },
          { label: 'Condition', value: asset.condition.toUpperCase() },
          { label: 'Replacement Cost', value: <MoneyText cents={asset.replacementCostCents} /> },
        ]}
        secondaryActions={
          <span
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1',
              daysToExpiry < 0
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : daysToExpiry <= 90
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            )}
          >
            {daysToExpiry < 0 ? <AlertTriangle className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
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
                    <div className="font-bold text-[#102747] mt-0.5">{asset.make || 'Carrier Commercial'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Model Number</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.model || '30XA-450'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Serial Number</div>
                    <div className="font-mono font-semibold text-[#102747] mt-0.5">{asset.serial || 'SN-99284-AU'}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Install Date</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.installDate}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Warranty Expiry</div>
                    <div className="font-bold text-[#102747] mt-0.5">{asset.warrantyExpiry}</div>
                  </div>
                  <div>
                    <div className="text-[#71849A] font-medium">Location Space</div>
                    <div className="font-bold text-[#1493B8] mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {asset.locationName}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#102747]">Field Photo & QR Tag</h3>
                <div className="rounded-xl border border-[#E5EEF5] bg-[#F4F8FC] p-4 flex flex-col items-center justify-center text-center space-y-2 min-h-[160px]">
                  <Building2 className="w-8 h-8 text-[#008F87]/60" />
                  <div className="text-xs font-bold text-[#102747]">{asset.code}</div>
                  <div className="text-[11px] text-[#71849A]">QR Asset Tag Registered • Ready for Field Scan</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'work_orders' && (
            <div className="space-y-3">
              {linkedWOs.length === 0 ? (
                <EmptyState
                  title="No work orders linked"
                  description="No reactive or preventive work orders have been logged for this asset yet."
                />
              ) : (
                linkedWOs.map((wo) => (
                  <Link
                    key={wo.id}
                    to={`/app/fm/work-orders/${wo.id}`}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EEF5] hover:border-[#00B5A4] hover:bg-[#F9FBFD] transition"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-[#102747]">{wo.number}</span>
                        <PriorityBadge priority={wo.priority} />
                        <StatusBadge status={wo.status} />
                      </div>
                      <p className="text-xs text-[#334B68] font-medium">{wo.description}</p>
                    </div>
                    <div className="text-right text-[11px] text-[#71849A]">
                      <div className="font-semibold text-[#102747]">{wo.assigneeName}</div>
                      <div>SLA: {wo.slaDue}</div>
                    </div>
                  </Link>
                ))
              )}
            </div>
          )}

          {activeTab === 'plans' && (
            <div className="space-y-3">
              {linkedPlans.length === 0 ? (
                <EmptyState
                  title="No PPM plans assigned"
                  description="Create a preventive maintenance schedule to automate recurring inspections."
                />
              ) : (
                linkedPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EEF5] bg-[#F9FBFD]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#008F87]" />
                        <span className="font-bold text-xs text-[#102747]">{plan.name}</span>
                        {plan.statutory && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Statutory
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#71849A]">
                        Rule: <code className="font-mono text-[#102747]">{plan.rrule}</code> • Trade: {plan.trade}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" /> Active
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'documents' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { name: `${asset.code}_OM_Manual.pdf`, size: '4.2 MB', type: 'O&M Manual', date: asset.installDate },
                { name: `${asset.code}_Warranty_Cert.pdf`, size: '1.1 MB', type: 'Warranty Certificate', date: asset.warrantyExpiry },
              ].map((doc) => (
                <div
                  key={doc.name}
                  className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EEF5] bg-white"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#E6F8F6] text-[#008F87] flex items-center justify-center">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#102747]">{doc.name}</div>
                      <div className="text-[11px] text-[#71849A]">
                        {doc.type} • {doc.size} • {doc.date}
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
      </div>

      {isWOModalOpen && (
        <CreateWorkOrderModal
          isOpen={isWOModalOpen}
          onClose={() => setIsWOModalOpen(false)}
          onSubmit={() => setIsWOModalOpen(false)}
        />
      )}
    </div>
  );
};
