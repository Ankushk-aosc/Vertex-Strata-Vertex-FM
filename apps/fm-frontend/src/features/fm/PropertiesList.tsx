import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, ChevronRight, ChevronDown, FolderTree, Plus, Search, CheckCircle, Layers, Wrench, X, Compass } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { problemText } from '../../lib/apiClient';
import { fetchWorkOrders, type ApiWorkOrder } from '../../lib/fmApi';
import { type ApiAsset, fetchAssets } from '../../lib/fmRegistersApi';
import {
  addressText,
  type ApiLocation,
  type ApiProperty,
  countsByProperty,
  createLocation,
  fetchAllPages,
  fetchClients,
  fetchLocations,
  fetchProperties,
  fetchRegions,
  FLAG_TEXT,
  type LocationTreeNode,
  locationTree,
  type NamedRef,
} from '../../lib/fmPropertiesApi';
import { CreatePropertyModal } from './modals/CreatePropertyModal';

const LOCATION_TYPES = [
  { value: 'building', label: 'Building / Wing' },
  { value: 'floor', label: 'Floor / Level' },
  { value: 'room', label: 'Room / Plant Room / Zone' },
];

export const PropertiesList: React.FC = () => {
  const navigate = useNavigate();
  const [properties, setProperties] = useState<ApiProperty[]>([]);
  const [regions, setRegions] = useState<NamedRef[]>([]);
  const [clients, setClients] = useState<NamedRef[]>([]);
  const [assets, setAssets] = useState<ApiAsset[]>([]);
  const [workOrders, setWorkOrders] = useState<ApiWorkOrder[]>([]);
  const [countsComplete, setCountsComplete] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [isAddPropertyOpen, setIsAddPropertyOpen] = useState(false);
  const [isAddSpaceOpen, setIsAddSpaceOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('all');
  const [inspectingProperty, setInspectingProperty] = useState<ApiProperty | null>(null);

  // Location tree of the selected property
  const [locations, setLocations] = useState<ApiLocation[]>([]);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // Space addition form state
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceType, setNewSpaceType] = useState('room');
  const [newSpaceParent, setNewSpaceParent] = useState('');
  const [spaceError, setSpaceError] = useState<string | null>(null);
  const [savingSpace, setSavingSpace] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toast = (m: string) => {
    setToastMessage(m);
    setTimeout(() => setToastMessage(null), 4000);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [props, regs, cls, assetPages, woPages] = await Promise.all([
          fetchAllPages(fetchProperties, 500),
          fetchRegions().catch(() => []),
          fetchClients().catch(() => []),
          fetchAllPages((cursor) => fetchAssets({ limit: 100, cursor }), 2000).catch(() => ({ rows: [] as ApiAsset[], complete: false })),
          fetchAllPages((cursor) => fetchWorkOrders({ limit: 100, cursor }), 2000).catch(() => ({ rows: [] as ApiWorkOrder[], complete: false })),
        ]);
        if (!active) return;
        setProperties(props.rows);
        setRegions(regs);
        setClients(cls);
        setAssets(assetPages.rows);
        setWorkOrders(woPages.rows);
        setCountsComplete(assetPages.complete && woPages.complete);
        setSelectedPropertyId((cur) => cur || props.rows[0]?.id || '');
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Properties could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadLocations = useCallback(async (propertyId: string) => {
    if (!propertyId) return;
    try {
      setLocations(await fetchLocations(propertyId));
      setLocationsError(null);
    } catch (e) {
      setLocations([]);
      setLocationsError(problemText(e, 'Locations could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    void loadLocations(selectedPropertyId);
  }, [selectedPropertyId, loadLocations]);

  const regionName = (id: string | null) => (id ? regions.find((r) => r.id === id)?.name ?? '—' : '—');
  const clientName = (id: string | null) => (id ? clients.find((c) => c.id === id)?.name ?? '—' : '—');
  const counts = useMemo(() => countsByProperty(assets, workOrders), [assets, workOrders]);
  const countText = (n: number) => (countsComplete ? String(n) : `${n}+`);

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId) ?? properties[0];
  const currentTreeNodes = useMemo(
    () => locationTree(locations, assets.filter((a) => a.propertyId === selectedPropertyId)),
    [locations, assets, selectedPropertyId],
  );

  const handleAddProperty = (created: ApiProperty) => {
    setProperties((prev) => [created, ...prev]);
    setSelectedPropertyId(created.id);
    toast(`Property "${created.name}" added.`);
  };

  const handleAddSpaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim() || !selectedProperty) return;
    setSavingSpace(true);
    setSpaceError(null);
    try {
      const created = await createLocation(selectedProperty.id, {
        name: newSpaceName.trim(),
        type: newSpaceType,
        ...(newSpaceParent ? { parentId: newSpaceParent } : {}),
      });
      setLocations((prev) => [...prev, created]);
      setIsAddSpaceOpen(false);
      setNewSpaceName('');
      setNewSpaceParent('');
      toast(`Location "${created.name}" added to ${selectedProperty.name}.`);
    } catch (err) {
      setSpaceError(problemText(err, 'The location could not be added.'));
    } finally {
      setSavingSpace(false);
    }
  };

  const handleToggleNode = (nodeId: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const filteredProperties = properties.filter((p) => {
    const q = searchQuery.toLowerCase();
    const matchSearch =
      p.name.toLowerCase().includes(q) || (p.code ?? '').toLowerCase().includes(q) || addressText(p.address).toLowerCase().includes(q);
    const matchRegion = selectedRegion === 'all' || p.regionId === selectedRegion;
    return matchSearch && matchRegion;
  });

  const totalAssets = properties.reduce((n, p) => n + (counts[p.id]?.assets ?? 0), 0);
  const totalOpenWOs = properties.reduce((n, p) => n + (counts[p.id]?.openWorkOrders ?? 0), 0);

  const renderTreeNodes = (nodes: LocationTreeNode[], depth = 0) => {
    return (
      <div className={`space-y-1.5 ${depth > 0 ? 'pl-4 border-l border-slate-200 dark:border-slate-800' : ''}`}>
        {nodes.map((node) => {
          const hasChildren = node.children.length > 0;
          const expanded = !collapsed.has(node.id);
          return (
            <div key={node.id} className="space-y-1">
              <div
                className="flex items-center justify-between p-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
                onClick={() => hasChildren && handleToggleNode(node.id)}
              >
                <div className="flex items-center gap-1.5 truncate">
                  {hasChildren ? (
                    <button type="button" aria-label={expanded ? 'Collapse' : 'Expand'} className="p-0.5 text-slate-400 hover:text-slate-600 rounded">
                      {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                  ) : (
                    <span className="w-3.5 h-3.5 flex items-center justify-center text-slate-400 font-mono text-[10px]">•</span>
                  )}

                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${node.type === 'building'
                      ? 'bg-blue-100 text-blue-800'
                      : node.type === 'floor'
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-slate-200 text-slate-800'
                      }`}
                  >
                    {node.type}
                  </span>

                  <span className="font-semibold truncate">{node.name}</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {node.assetCount > 0 && <span className="text-[10px] text-slate-500 font-medium">{node.assetCount} assets</span>}
                </div>
              </div>

              {hasChildren && expanded && renderTreeNodes(node.children, depth + 1)}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-5">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#08294A] text-white px-4 py-3 rounded-xl shadow-2xl border border-[#00B5A4] flex items-center gap-3 animate-in fade-in slide-in-from-bottom-3 text-xs">
          <CheckCircle className="w-4 h-4 text-[#27C6B8] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">Properties Directory</h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Multi-site real estate register, building spatial nodes, plant rooms, and asset location mapping
          </p>
        </div>

        <button
          onClick={() => setIsAddPropertyOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold text-xs rounded-lg transition shadow-2xs self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Property</span>
        </button>
      </div>

      {loadError && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading properties…
        </p>
      )}
      {!loading && !loadError && properties.length === 0 && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          No properties in your reach yet. Use Add Property to onboard the first site.
        </p>
      )}

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Managed Sites</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">{properties.length}</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#E6F8F6] text-[#00B5A4] flex items-center justify-center">
            <Building2 className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Mapped Spaces</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5" title="Locations of the selected property">
              {locations.length} Nodes
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#F4F8FC] text-[#0D4775] flex items-center justify-center">
            <FolderTree className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Total Registered Assets</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">{countText(totalAssets)}</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EAF3F8] text-[#0D4775] flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Active Maintenance WOs</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">{countText(totalOpenWOs)}</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#FEF7EC] text-[#D97706] flex items-center justify-center">
            <Wrench className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Main Grid: Properties Table (2 Cols) + Interactive Location Tree (1 Col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Properties Register Table (lg:col-span-2) */}
        <div className="lg:col-span-2 space-y-3">
          {/* Search & Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F4F8FC] border border-[#E5EEF5] p-2.5 rounded-xl text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#71849A]" />
              <input
                type="text"
                placeholder="Search site code, name, or street address..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#E5EEF5] rounded-lg text-xs text-[#102747] placeholder-[#71849A] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[#71849A] text-[11px] font-bold">Region:</span>
              <select
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-[#E5EEF5] rounded-lg text-xs font-semibold text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]"
              >
                <option value="all">All Regions</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white border border-[#E5EEF5] rounded-xl shadow-2xs overflow-hidden text-xs">
            <div className="overflow-x-auto border-t-2 border-[#CBD5E1]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC] text-[#102747] font-bold text-sm uppercase tracking-wider">
                    <th className="py-2.5 px-4">Site Code & Name</th>
                    <th className="py-2.5 px-3">Street Address</th>
                    <th className="py-2.5 px-3">Region</th>
                    <th className="py-2.5 px-3 text-left">Assets</th>
                    <th className="py-2.5 px-3 text-left">Active WOs</th>
                    <th className="py-2.5 px-4 text-left">Hierarchy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F5FA]">
                  {filteredProperties.map((prop) => {
                    const isSelected = prop.id === selectedPropertyId;
                    const addr = addressText(prop.address) || '—';
                    return (
                      <tr
                        key={prop.id}
                        onClick={() => setSelectedPropertyId(prop.id)}
                        className={`cursor-pointer transition ${isSelected ? 'bg-[#E6F8F6]/50 border-l-4 border-[#00B5A4]' : 'hover:bg-[#F4F8FC]'}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold shrink-0 ${isSelected
                                ? 'bg-[#08294A] text-[#27C6B8]'
                                : 'bg-[#F4F8FC] text-[#00B5A4] border border-[#E5EEF5]'
                                }`}
                            >
                              <Building2 className="w-3.5 h-3.5" />
                            </div>
                            <div>
                              <span className="font-sans font-bold text-[#102747] text-xs block">{prop.name}</span>
                              <span className="font-sans font-normal text-[11px] text-[#71849A]">{prop.code ?? '—'}</span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="relative group/addr max-w-[200px]">
                            <span className="font-sans font-bold text-[#102747] text-xs block truncate cursor-default">{addr}</span>
                            <div className="hidden group-hover/addr:block absolute left-0 bottom-full mb-1.5 z-50 w-64 p-2 bg-[#08294A] text-white text-xs font-normal rounded-lg shadow-xl border border-[#0D3866] pointer-events-none whitespace-normal">
                              {addr}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <span className="font-sans font-bold text-[#102747] text-xs">{regionName(prop.regionId)}</span>
                        </td>

                        <td className="py-3 px-3 text-left">
                          <span className="font-sans font-bold text-[#102747] text-xs">{counts[prop.id]?.assets ?? 0}</span>
                        </td>

                        <td className="py-3 px-3 text-left">
                          <span className="font-sans font-bold text-[#102747] text-xs">{counts[prop.id]?.openWorkOrders ?? 0}</span>
                        </td>

                        <td className="py-3 px-4 text-left">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPropertyId(prop.id);
                              setInspectingProperty(prop);
                            }}
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-md transition cursor-pointer ${isSelected
                              ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40 shadow-2xs'
                              : 'text-[#00B5A4] hover:bg-[#F4F8FC] hover:text-[#008F87]'
                              }`}
                          >
                            <span>Inspect</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {!countsComplete && (
            <p className="text-[11px] text-[#71849A]">Asset and work order counts stop at 2,000 records each; totals marked “+” are at least that many.</p>
          )}
        </div>

        {/* Location Tree Structure - lg:col-span-1 */}
        <div className="bg-[#F9FBFE] rounded-xl border border-[#E5EEF5] p-5 space-y-4 text-xs shadow-2xs flex flex-col">
          <div className="flex items-center justify-between border-b pb-3 border-[#E5EEF5]">
            <div className="flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-[#00B5A4]" />
              <div>
                <h3 className="font-bold text-[#102747]">Location Hierarchy</h3>
                <span className="text-[10px] text-[#71849A] block truncate max-w-[180px] font-medium">{selectedProperty?.name ?? '—'}</span>
              </div>
            </div>

            <button
              onClick={() => setIsAddSpaceOpen(true)}
              disabled={!selectedProperty}
              className="px-2.5 py-1 text-[#08294A] hover:bg-white rounded-lg transition flex items-center gap-1 text-[11px] font-bold border border-[#E5EEF5] bg-white/70 shadow-2xs disabled:opacity-50"
              title="Add Building, Floor, or Room"
            >
              <Plus className="w-3.5 h-3.5 text-[#00B5A4]" />
              <span>Add Space</span>
            </button>
          </div>

          {/* Tree View Content */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[300px]">
            {locationsError ? (
              <p role="alert" className="p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-medium">
                {locationsError}
              </p>
            ) : currentTreeNodes.length > 0 ? (
              renderTreeNodes(currentTreeNodes)
            ) : (
              <div className="text-center py-8 text-slate-400 space-y-2">
                <Compass className="w-8 h-8 mx-auto text-slate-300" />
                <p>No location nodes mapped for this property yet.</p>
                {selectedProperty && (
                  <button onClick={() => setIsAddSpaceOpen(true)} className="px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded text-xs text-slate-700 font-semibold">
                    Create First Building Node
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Tree Footer Actions */}
          <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-between text-[11px]">
            <span className="font-sans font-normal text-[11px] text-[#71849A]">Selected: {selectedProperty?.code ?? selectedProperty?.name ?? '—'}</span>
            <button
              onClick={() => navigate('/app/fm/assets')}
              className="font-bold text-[#00B5A4] hover:text-[#008F87] hover:underline flex items-center gap-1"
            >
              <span>View Assets in Site</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Add Property Modal */}
      <CreatePropertyModal
        isOpen={isAddPropertyOpen}
        onClose={() => setIsAddPropertyOpen(false)}
        onSubmit={handleAddProperty}
        regions={regions}
        clients={clients}
      />

      {/* Add Space / Node Modal Dialog */}
      {isAddSpaceOpen && selectedProperty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FolderTree className="w-4 h-4 text-[#00B5A4]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add Location Node to {selectedProperty.code ?? selectedProperty.name}</h3>
              </div>
              <button onClick={() => setIsAddSpaceOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSpaceSubmit} className="space-y-3 text-xs">
              <div>
                <label htmlFor="loc-type" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Node Type</label>
                <select
                  id="loc-type"
                  value={newSpaceType}
                  onChange={(e) => setNewSpaceType(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                >
                  {LOCATION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="loc-parent" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Inside</label>
                <select
                  id="loc-parent"
                  value={newSpaceParent}
                  onChange={(e) => setNewSpaceParent(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                >
                  <option value="">Top level of the property</option>
                  {[...locations]
                    .sort((a, b) => a.path.localeCompare(b.path))
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {'— '.repeat(Math.max(0, l.depth - Math.min(...locations.map((x) => x.depth))))}
                        {l.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="loc-name" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Space Name *</label>
                <input
                  id="loc-name"
                  type="text"
                  placeholder="e.g. Roof Plant Room B, Level 3 North"
                  value={newSpaceName}
                  maxLength={100}
                  onChange={(e) => setNewSpaceName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  required
                />
              </div>

              {spaceError && (
                <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
                  {spaceError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsAddSpaceOpen(false)} className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSpace}
                  className="px-4 py-1.5 bg-[#00B5A4] hover:bg-[#009e8f] disabled:opacity-50 text-[#08294A] font-bold text-xs rounded-lg transition"
                >
                  {savingSpace ? 'Adding…' : 'Add Node'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Property 360 Inspection Modal */}
      {inspectingProperty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] overflow-hidden animate-in fade-in zoom-in-95 my-8">
            <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-[#00B5A4] text-[#08294A] flex items-center justify-center font-bold">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">{inspectingProperty.name}</h3>
                  <span className="text-[11px] text-[#27C6B8] font-mono">
                    {inspectingProperty.code ?? '—'} • {regionName(inspectingProperty.regionId)}
                  </span>
                </div>
              </div>
              <button onClick={() => setInspectingProperty(null)} className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[#F8FAFC] border border-[#E5EEF5] p-3 rounded-xl">
                  <span className="text-[#71849A] block text-[10px] uppercase font-bold">Registered Assets</span>
                  <span className="text-base font-black text-[#102747]">{counts[inspectingProperty.id]?.assets ?? 0}</span>
                  <span className="text-[10px] text-[#008F87] block font-semibold mt-0.5">Asset Registry Linked</span>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5EEF5] p-3 rounded-xl">
                  <span className="text-[#71849A] block text-[10px] uppercase font-bold">Active WOs</span>
                  <span className="text-base font-black text-[#102747]">{counts[inspectingProperty.id]?.openWorkOrders ?? 0}</span>
                  <span className="text-[10px] text-amber-600 block font-semibold mt-0.5">Open Maintenance</span>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5EEF5] p-3 rounded-xl">
                  <span className="text-[#71849A] block text-[10px] uppercase font-bold">Site Requirements</span>
                  {inspectingProperty.flags.length === 0 ? (
                    <span className="text-xs font-bold text-[#102747]">None set</span>
                  ) : (
                    inspectingProperty.flags.map((f) => (
                      <span key={f} className="text-[11px] font-bold text-amber-700 block">
                        {FLAG_TEXT[f] ?? f}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-1.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#E5EEF5]">
                <div className="flex justify-between py-1 border-b border-[#E5EEF5]">
                  <span className="text-[#71849A] font-semibold">Street Address:</span>
                  <span className="text-[#102747] font-bold">{addressText(inspectingProperty.address) || '—'}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-[#E5EEF5]">
                  <span className="text-[#71849A] font-semibold">Managing Client:</span>
                  <span className="text-[#102747] font-bold">{clientName(inspectingProperty.clientId)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#71849A] font-semibold">Spatial Hierarchy Nodes:</span>
                  <span className="text-[#102747] font-bold">
                    {inspectingProperty.id === selectedPropertyId ? `${locations.length} location nodes` : '—'}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E5EEF5] flex items-center justify-end">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setInspectingProperty(null);
                      navigate('/app/fm/assets');
                    }}
                    className="px-3 py-1.5 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold text-xs hover:bg-[#F4F8FC]"
                  >
                    View Site Assets
                  </button>
                  <button
                    onClick={() => setInspectingProperty(null)}
                    className="px-4 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold text-xs shadow-2xs"
                  >
                    Close Inspection
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
