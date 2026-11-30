import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, STATUS_STYLES, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { mockAssets } from '../../lib/mockData';
import { type Asset } from '../../types/fm';
import { useTenant } from '../../contexts/TenantContext';
import { CreateAssetModal } from './modals/CreateAssetModal';
import { Plus, Layers, X } from 'lucide-react';

export const AssetRegister: React.FC = () => {
  const navigate = useNavigate();
  const { properties } = useTenant();
  const tenantPropertyIds = new Set(properties.map((p) => p.id));
  const [assets, setAssets] = useState<Asset[]>(mockAssets);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const categories = ['All', 'HVAC', 'Lift', 'Fire Safety', 'Plumbing', 'Critical Only'];

  const filteredAssets = assets.filter((a) => {
    if (!tenantPropertyIds.has(a.propertyId)) return false;
    if (activeCategory === 'All') return true;
    if (activeCategory === 'Critical Only') return a.criticality === 'critical';
    return a.type === activeCategory;
  });

  // The modal builds a complete asset; its prop type is Partial for the shared modal signature.
  const handleCreateAsset = (newAsset: Partial<Asset>) => {
    setAssets([newAsset as Asset, ...assets]);
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Asset Register Directory
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Asset registry covering 30+ plant types, condition ratings (1–5), and warranty status
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register Asset</span>
          </button>
        </div>
      </div>

      {/* Category Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5 w-fit overflow-x-auto">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${activeCategory === cat
              ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] shadow-2xs'
              : 'bg-transparent text-[#4A6585] border-transparent hover:text-[#008F87] hover:bg-[#F4F8FC]'
              }`}
          >
            {cat} {cat === 'Critical Only' ? '⚠' : ''}
          </button>
        ))}
      </div>

      {/* Asset Data Table */}
      <DataTable
        data={filteredAssets}
        keyExtractor={(a) => a.id}
        onRowClick={(a) => navigate(`/app/fm/assets/${a.id}`)}
        columns={[
          {
            key: 'code',
            header: 'Asset Code',
            render: (a) => (
              <span className="font-sans font-bold text-[#102747] text-xs whitespace-nowrap">{a.code}</span>
            ),
          },
          {
            key: 'name',
            header: 'Asset Name',
            render: (a) => (
              <div>
                <div className="font-sans font-bold text-[#102747] text-xs">{a.name}</div>
                <div className="font-sans font-normal text-[11px] text-[#71849A]">
                  {a.make} {a.model && `• ${a.model}`}
                </div>
              </div>
            ),
          },
          {
            key: 'propertyName',
            header: 'Property / Site',
            render: (a) => <span className="font-sans font-bold text-[#102747] text-xs">{a.propertyName}</span>,
          },
          {
            key: 'type',
            header: 'Type',
            render: (a) => <span className="font-sans font-bold text-[#102747] text-xs">{a.type}</span>,
          },
          {
            key: 'locationName',
            header: 'Location / Space',
            render: (a) => <span className="font-sans font-bold text-[#102747] text-xs">{a.locationName}</span>,
          },
          {
            key: 'condition',
            header: 'Condition (1-5)',
            render: (a) => (
              <span
                className={`inline-flex items-center justify-center w-[85px] py-0.5 rounded text-[10.5px] font-bold border text-center ${a.condition === 'excellent'
                  ? `${STATUS_STYLES.done.bg} ${STATUS_STYLES.done.text} ${STATUS_STYLES.done.border}`
                  : a.condition === 'good'
                    ? `${STATUS_STYLES.active.bg} ${STATUS_STYLES.active.text} ${STATUS_STYLES.active.border}`
                    : a.condition === 'fair'
                      ? `${STATUS_STYLES.warning.bg} ${STATUS_STYLES.warning.text} ${STATUS_STYLES.warning.border}`
                      : `${STATUS_STYLES.error.bg} ${STATUS_STYLES.error.text} ${STATUS_STYLES.error.border}`
                  }`}
              >
                {a.condition.toUpperCase()}
              </span>
            ),
          },
          {
            key: 'criticality',
            header: 'Criticality',
            render: (a) => (
              <span
                className={`inline-flex items-center justify-center w-[75px] py-0.5 rounded font-bold text-[11px] border text-center ${a.criticality === 'critical'
                  ? `${STATUS_STYLES.error.bg} ${STATUS_STYLES.error.text} ${STATUS_STYLES.error.border}`
                  : `${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`
                  }`}
              >
                {a.criticality.toUpperCase()}
              </span>
            ),
          },
          {
            key: 'replacementCostCents',
            header: 'Replacement Cost',
            align: 'left',
            render: (a) => <MoneyText cents={a.replacementCostCents} className="font-sans font-bold text-[#102747] text-xs" />,
          },
          {
            key: 'status',
            header: 'Status',
            render: (a) => <StatusBadge status={a.status} />,
          },
        ]}
      />

      {/* Asset 360 Detail Modal / Side Drawer (SCR-205) */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 my-8">
            <div className="px-6 py-4 bg-gradient-to-r from-[#08294A] to-[#0D4775] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-[#08294A] font-bold">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white tracking-tight">
                    {selectedAsset.name} ({selectedAsset.code})
                  </h2>
                  <p className="text-[11px] text-[#27C6B8]">
                    {selectedAsset.propertyName} • {selectedAsset.locationName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedAsset(null)}
                className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              {/* Asset Key Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Category</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">{selectedAsset.type}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Condition</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-xs capitalize">{selectedAsset.condition}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Criticality</span>
                  <span className="font-bold text-rose-600 text-xs capitalize">{selectedAsset.criticality}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Replacement Cost</span>
                  <MoneyText cents={selectedAsset.replacementCostCents} className="font-bold text-slate-900 dark:text-slate-100 text-xs" />
                </div>
              </div>

              {/* Specifications */}
              <div className="space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs">Technical Specifications</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Make / Model</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{selectedAsset.make || 'N/A'} {selectedAsset.model}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Serial Number</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold">{selectedAsset.serial || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Installation Date</span>
                    <span className="text-slate-700 dark:text-slate-300">{selectedAsset.installDate}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Warranty Status</span>
                    <span className="text-emerald-600 font-bold">Valid until {selectedAsset.warrantyExpiry}</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end">
                <button
                  onClick={() => setSelectedAsset(null)}
                  className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-soft"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Asset Modal */}
      <CreateAssetModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateAsset}
      />
    </div>
  );
};
