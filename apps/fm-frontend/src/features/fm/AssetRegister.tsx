import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, STATUS_STYLES, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { problemText } from '../../lib/apiClient';
import { fetchPropertyOptions } from '../../lib/fmApi';
import { type ApiAsset, conditionText, criticalityText, fetchAssets } from '../../lib/fmRegistersApi';
import { Plus } from 'lucide-react';

/** Condition 1 (best) .. 5 (worst) to the badge colours the screen already used. */
function conditionStyle(c: number | null): string {
  const s = c == null ? CATEGORY_STYLES.slate : c <= 1 ? STATUS_STYLES.done : c === 2 ? STATUS_STYLES.active : c === 3 ? STATUS_STYLES.warning : STATUS_STYLES.error;
  return `${s.bg} ${s.text} ${s.border}`;
}

const CRITICAL_ONLY = 'Critical Only';

export const AssetRegister: React.FC = () => {
  const navigate = useNavigate();
  const [assets, setAssets] = useState<ApiAsset[]>([]);
  const [propertyNames, setPropertyNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('All');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [props, res] = await Promise.all([fetchPropertyOptions().catch(() => []), fetchAssets({ limit: 100 })]);
        if (!active) return;
        setPropertyNames(Object.fromEntries(props.map((p) => [p.id, p.name])));
        setAssets(res.data);
        setHasMore(res.nextCursor !== null);
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Assets could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // The asset types present in the register, instead of a fixed list.
  const categories = useMemo(
    () => ['All', ...[...new Set(assets.map((a) => a.assetTypeName).filter((n): n is string => !!n))].sort(), CRITICAL_ONLY],
    [assets],
  );

  const filteredAssets = assets.filter((a) => {
    if (activeCategory === 'All') return true;
    if (activeCategory === CRITICAL_ONLY) return a.criticality === 5;
    return a.assetTypeName === activeCategory;
  });

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Asset Register Directory
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Asset registry with condition ratings (1–5, 1 best), criticality (1–5) and warranty status
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            disabled
            title="Registering an asset needs the list of asset types, which the Vertex API does not provide yet"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] text-white rounded-lg text-xs font-bold shadow-2xs opacity-50 cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>Register Asset</span>
          </button>
        </div>
      </div>

      {loadError && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading assets…
        </p>
      )}
      {!loading && !loadError && assets.length === 0 && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          No assets are registered in the properties you can see.
        </p>
      )}
      {hasMore && (
        <p role="status" className="text-xs text-[#71849A] font-medium">
          Showing the first 100 assets.
        </p>
      )}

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
            {cat} {cat === CRITICAL_ONLY ? '⚠' : ''}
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
            render: (a) => <span className="font-sans font-bold text-[#102747] text-xs">{propertyNames[a.propertyId] ?? 'Property not in your list'}</span>,
          },
          {
            key: 'type',
            header: 'Type',
            render: (a) => <span className="font-sans font-bold text-[#102747] text-xs">{a.assetTypeName ?? '—'}</span>,
          },
          {
            key: 'condition',
            header: 'Condition (1-5)',
            render: (a) => (
              <span className={`inline-flex items-center justify-center min-w-[85px] px-1.5 py-0.5 rounded text-[10.5px] font-bold border text-center ${conditionStyle(a.condition)}`}>
                {conditionText(a.condition).toUpperCase()}
              </span>
            ),
          },
          {
            key: 'criticality',
            header: 'Criticality',
            render: (a) => (
              <span
                className={`inline-flex items-center justify-center w-[75px] py-0.5 rounded font-bold text-[11px] border text-center ${a.criticality === 5
                  ? `${STATUS_STYLES.error.bg} ${STATUS_STYLES.error.text} ${STATUS_STYLES.error.border}`
                  : `${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`
                  }`}
              >
                {criticalityText(a.criticality).toUpperCase()}
              </span>
            ),
          },
          {
            key: 'replacementCostCents',
            header: 'Replacement Cost',
            align: 'left',
            render: (a) =>
              a.replacementCost ? (
                <MoneyText cents={a.replacementCost.amountCents} className="font-sans font-bold text-[#102747] text-xs" />
              ) : (
                <span className="text-[11px] text-[#71849A]">—</span>
              ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (a) => <StatusBadge status={a.status} />,
          },
        ]}
      />
    </div>
  );
};
