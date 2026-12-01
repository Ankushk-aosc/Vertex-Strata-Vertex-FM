import React, { useEffect, useMemo, useState } from 'react';
import { Building2, ChevronRight, ChevronDown, Layers, MapPin, Plus, Search, FolderTree, X } from 'lucide-react';
import { problemText } from '../../lib/apiClient';
import { fetchPropertyOptions, type PropertyOption } from '../../lib/fmApi';
import { type ApiAsset, fetchAssets } from '../../lib/fmRegistersApi';
import { type ApiLocation, createLocation, fetchAllPages, fetchLocations, type LocationTreeNode, locationTree } from '../../lib/fmPropertiesApi';
import { cn } from '../../lib/utils';

const TYPES = [
  { value: 'building', label: 'Building' },
  { value: 'floor', label: 'Floor / Level' },
  { value: 'room', label: 'Plant / Room' },
  { value: 'common_area', label: 'Common Area / Zone' },
];

/** Every id in the tree, so it opens fully expanded. */
function allIds(nodes: LocationTreeNode[]): string[] {
  return nodes.flatMap((n) => [n.id, ...allIds(n.children)]);
}

/** Nodes whose name matches, plus the ancestors that lead to them. */
export function filterTree(nodes: LocationTreeNode[], q: string): LocationTreeNode[] {
  const s = q.trim().toLowerCase();
  if (!s) return nodes;
  return nodes.flatMap((n) => {
    const children = filterTree(n.children, q);
    return n.name.toLowerCase().includes(s) || children.length ? [{ ...n, children }] : [];
  });
}

export const LocationTree: React.FC = () => {
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [locations, setLocations] = useState<ApiLocation[]>([]);
  const [assets, setAssets] = useState<ApiAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('room');
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    fetchPropertyOptions()
      .then((p) => {
        setProperties(p);
        setPropertyId((cur) => cur || p[0]?.id || '');
        if (p.length === 0) setLoading(false);
      })
      .catch((e) => {
        setLoadError(problemText(e, 'Properties could not be loaded.'));
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!propertyId) return;
    let active = true;
    setLoading(true);
    setSelectedId(null);
    (async () => {
      try {
        const [locs, assetPages] = await Promise.all([
          fetchLocations(propertyId),
          fetchAllPages((cursor) => fetchAssets({ propertyId, limit: 100, cursor }), 2000).catch(() => ({ rows: [] as ApiAsset[], complete: true })),
        ]);
        if (!active) return;
        setLocations(locs);
        setAssets(assetPages.rows);
        setLoadError(null);
      } catch (e) {
        if (active) {
          setLocations([]);
          setLoadError(problemText(e, 'Locations could not be loaded.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [propertyId]);

  const tree = useMemo(() => locationTree(locations, assets), [locations, assets]);
  useEffect(() => setExpanded(new Set(allIds(tree))), [tree]);
  const shown = useMemo(() => filterTree(tree, search), [tree, search]);
  const selected = locations.find((l) => l.id === selectedId) ?? null;
  const findNode = (nodes: LocationTreeNode[], id: string): LocationTreeNode | undefined =>
    nodes.reduce<LocationTreeNode | undefined>((hit, n) => hit ?? (n.id === id ? n : findNode(n.children, id)), undefined);
  const selectedNode = selectedId ? findNode(tree, selectedId) : undefined;

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addChildNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !propertyId) return;
    setSaving(true);
    setAddError(null);
    try {
      const created = await createLocation(propertyId, { name: newName.trim(), type: newType, ...(selected ? { parentId: selected.id } : {}) });
      setLocations((prev) => [...prev, created]);
      setSelectedId(created.id);
      setNewName('');
      setShowAddModal(false);
    } catch (err) {
      setAddError(problemText(err, 'The space could not be added.'));
    } finally {
      setSaving(false);
    }
  };

  const renderNode = (node: LocationTreeNode, depth = 0): React.ReactNode => {
    const isExpanded = expanded.has(node.id) || search.trim() !== '';
    const hasChildren = node.children.length > 0;
    const typeColor = node.type === 'building' ? 'bg-[#08294A] text-white' : node.type === 'floor' ? 'bg-[#E6F8F6] text-[#008F87]' : 'bg-slate-100 text-[#334B68]';

    return (
      <div key={node.id}>
        <div
          onClick={() => setSelectedId(node.id)}
          style={{ paddingLeft: `${depth * 20 + 12}px` }}
          className={cn(
            'flex items-center justify-between py-2 pr-3 rounded-lg cursor-pointer text-xs transition',
            selectedId === node.id ? 'bg-[#E6F8F6]/70 border border-[#00B5A4]/40' : 'hover:bg-[#F4F8FC]',
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (hasChildren) toggleExpand(node.id);
              }}
              className="w-5 h-5 flex items-center justify-center text-[#71849A] hover:text-[#102747]"
              aria-label={isExpanded ? 'Collapse space' : 'Expand space'}
            >
              {hasChildren ? isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" /> : <MapPin className="w-3 h-3 text-[#00B5A4]" />}
            </button>
            <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0', typeColor)}>{node.type.replace('_', ' ')}</span>
            <span className="font-semibold text-[#102747] truncate">{node.name}</span>
          </div>
          <span className="text-[10px] font-bold text-[#71849A] shrink-0">{node.assetCount > 0 ? `${node.assetCount} assets` : ''}</span>
        </div>
        {hasChildren && isExpanded && <div className="space-y-0.5 mt-0.5">{node.children.map((c) => renderNode(c, depth + 1))}</div>}
      </div>
    );
  };

  const propName = properties.find((p) => p.id === propertyId)?.name ?? '—';

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] flex items-center gap-2">
            <FolderTree className="w-5 h-5 text-[#008F87]" />
            <span>Location Tree & Spatial Hierarchy</span>
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">Building, floor, plant room, and common-area spatial mapping across FM properties</p>
        </div>

        <button
          onClick={() => {
            setAddError(null);
            setShowAddModal(true);
          }}
          disabled={!propertyId}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Space</span>
        </button>
      </div>

      {loadError && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Property"
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[#D5E5F2] bg-white font-semibold text-[#102747] focus:outline-none focus:border-[#00B5A4]"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#71849A] absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter buildings, floors, or rooms..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#D5E5F2] focus:outline-none focus:border-[#00B5A4]"
              />
            </div>
          </div>
          <div className="border border-[#E5EEF5] rounded-xl p-3 space-y-1 bg-[#FBFDFF] min-h-[120px]">
            {loading ? (
              <p role="status" className="text-xs text-[#334B68] font-medium p-2">
                Loading locations…
              </p>
            ) : shown.length === 0 ? (
              <p className="text-xs text-[#71849A] p-2">{search.trim() ? 'No spaces match the filter.' : 'No spaces mapped for this property yet. Use Add Space to create the first building.'}</p>
            ) : (
              shown.map((node) => renderNode(node, 0))
            )}
          </div>
        </div>

        <div className="lg:col-span-4">
          {selected && (
            <div className="rounded-xl border border-[#E5EEF5] bg-[#F9FBFD] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-[#08294A] text-white font-bold text-[10px] uppercase">{selected.type.replace('_', ' ')}</span>
                <span className="text-[11px] font-bold text-[#008F87]">Level {selected.depth}</span>
              </div>
              <h3 className="text-sm font-bold text-[#102747]">{selected.name}</h3>
              <div className="text-[#71849A] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>{propName}</span>
              </div>
              <div className="pt-2 border-t border-[#E5EEF5] flex items-center justify-between text-[11px]">
                <span className="text-[#71849A]">Child Spaces</span>
                <span className="font-bold text-[#102747]">{selectedNode?.children.length ?? 0}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#71849A]">Assets placed here</span>
                <span className="font-bold text-[#102747]">{selectedNode?.assetCount ?? 0}</span>
              </div>
              <button
                onClick={() => {
                  setAddError(null);
                  setShowAddModal(true);
                }}
                className="w-full py-2 rounded-lg border border-[#00B5A4] text-[#008F87] hover:bg-[#E6F8F6] font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" /> Add Child Space Here
              </button>
            </div>
          )}
        </div>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={addChildNode} className="bg-white rounded-xl border border-[#E5EEF5] shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#102747]">Add Space {selected ? `under ${selected.name}` : `at the top of ${propName}`}</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-[#71849A] hover:text-[#102747]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="space-name" className="block font-bold text-[#334B68] mb-1">Space Name *</label>
                <input
                  id="space-name"
                  required
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Electrical Riser Level 2"
                  className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2]"
                />
              </div>
              <div>
                <label htmlFor="space-type" className="block font-bold text-[#334B68] mb-1">Space Type</label>
                <select id="space-type" value={newType} onChange={(e) => setNewType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2] bg-white">
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              {addError && (
                <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
                  {addError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="px-3.5 py-2 rounded-lg border border-[#E5EEF5] text-xs font-bold text-[#334B68]">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white text-xs font-bold">
                {saving ? 'Saving…' : 'Save Space'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
