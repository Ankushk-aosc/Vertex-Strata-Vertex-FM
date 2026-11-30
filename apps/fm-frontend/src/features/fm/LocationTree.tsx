import React, { useState } from 'react';
import {
  Building2,
  ChevronRight,
  ChevronDown,
  Layers,
  MapPin,
  Plus,
  Search,
  FolderTree,
  X,
} from 'lucide-react';
import { mockProperties } from '../../lib/mockData';
import { type LocationNode } from '../../types/fm';
import { cn } from '../../lib/utils';

const INITIAL_TREE: LocationNode[] = [
  {
    id: 'loc-b1',
    propertyId: 'prop-01',
    code: 'BLD-A',
    name: 'Tower A — Main Commercial',
    type: 'building',
    children: [
      {
        id: 'loc-f1',
        propertyId: 'prop-01',
        code: 'L-B1',
        name: 'Basement 1 — Plant & Carpark',
        type: 'floor',
        parentId: 'loc-b1',
        children: [
          { id: 'loc-r1', propertyId: 'prop-01', code: 'RM-CHILL', name: 'Chiller Plant Room', type: 'room', parentId: 'loc-f1' },
          { id: 'loc-r2', propertyId: 'prop-01', code: 'RM-PUMP', name: 'Fire Booster Pump Room', type: 'room', parentId: 'loc-f1' },
        ],
      },
      {
        id: 'loc-f2',
        propertyId: 'prop-01',
        code: 'L-01',
        name: 'Ground Lobby & Concierge',
        type: 'floor',
        parentId: 'loc-b1',
        children: [
          { id: 'loc-r3', propertyId: 'prop-01', code: 'ZN-LIFT', name: 'Main Lift Core A-D', type: 'common_area', parentId: 'loc-f2' },
        ],
      },
      {
        id: 'loc-f3',
        propertyId: 'prop-01',
        code: 'L-RF',
        name: 'Roof Level — Mechanical Deck',
        type: 'floor',
        parentId: 'loc-b1',
        children: [
          { id: 'loc-r4', propertyId: 'prop-01', code: 'ZN-HVAC', name: 'AHU & Cooling Tower Deck', type: 'common_area', parentId: 'loc-f3' },
        ],
      },
    ],
  },
  {
    id: 'loc-b2',
    propertyId: 'prop-02',
    code: 'BLD-HQ',
    name: 'Harbour Tower — East Wing',
    type: 'building',
    children: [
      {
        id: 'loc-f4',
        propertyId: 'prop-02',
        code: 'L-02',
        name: 'Level 2 — Switchboard & BMS',
        type: 'floor',
        parentId: 'loc-b2',
        children: [
          { id: 'loc-r5', propertyId: 'prop-02', code: 'RM-MSB', name: 'Main Switchboard Room', type: 'room', parentId: 'loc-f4' },
        ],
      },
    ],
  },
];

export const LocationTree: React.FC = () => {
  const [nodes, setNodes] = useState<LocationNode[]>(INITIAL_TREE);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['loc-b1', 'loc-f1', 'loc-f2', 'loc-b2']));
  const [search, setSearch] = useState('');
  const [selectedNode, setSelectedNode] = useState<LocationNode | null>(INITIAL_TREE[0]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newType, setNewType] = useState<LocationNode['type']>('room');

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addChildNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newCode.trim()) return;
    const child: LocationNode = {
      id: `loc-${Date.now()}`,
      propertyId: selectedNode?.propertyId || 'prop-01',
      name: newName.trim(),
      code: newCode.trim().toUpperCase(),
      type: newType,
      parentId: selectedNode?.id,
    };

    const insertInto = (list: LocationNode[]): LocationNode[] =>
      list.map((n) => {
        if (selectedNode && n.id === selectedNode.id) {
          return { ...n, children: [...(n.children || []), child] };
        }
        return n.children ? { ...n, children: insertInto(n.children) } : n;
      });

    if (selectedNode) {
      setNodes(insertInto(nodes));
      setExpanded((prev) => new Set(prev).add(selectedNode.id));
    } else {
      setNodes([...nodes, child]);
    }
    setNewName('');
    setNewCode('');
    setShowAddModal(false);
  };

  const renderNode = (node: LocationNode, depth = 0) => {
    const isExpanded = expanded.has(node.id);
    const hasChildren = (node.children?.length || 0) > 0;
    const matchesSearch =
      !search.trim() ||
      node.name.toLowerCase().includes(search.toLowerCase()) ||
      node.code.toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch && !hasChildren) return null;

    const typeColor =
      node.type === 'building'
        ? 'bg-[#08294A] text-white'
        : node.type === 'floor'
          ? 'bg-[#E6F8F6] text-[#008F87]'
          : 'bg-slate-100 text-[#334B68]';

    return (
      <div key={node.id}>
        <div
          onClick={() => setSelectedNode(node)}
          style={{ paddingLeft: `${depth * 20 + 12}px` }}
          className={cn(
            'flex items-center justify-between py-2 pr-3 rounded-lg cursor-pointer text-xs transition',
            selectedNode?.id === node.id ? 'bg-[#E6F8F6]/70 border border-[#00B5A4]/40' : 'hover:bg-[#F4F8FC]'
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
              {hasChildren ? (
                isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <MapPin className="w-3 h-3 text-[#00B5A4]" />
              )}
            </button>
            <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0', typeColor)}>
              {node.code}
            </span>
            <span className="font-semibold text-[#102747] truncate">{node.name}</span>
          </div>
          <span className="text-[10px] uppercase font-bold text-[#71849A] shrink-0">{node.type.replace('_', ' ')}</span>
        </div>
        {hasChildren && isExpanded && (
          <div className="space-y-0.5 mt-0.5">{node.children!.map((c) => renderNode(c, depth + 1))}</div>
        )}
      </div>
    );
  };

  const propName = mockProperties.find((p) => p.id === selectedNode?.propertyId)?.name || 'Portfolio Property';

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] flex items-center gap-2">
            <FolderTree className="w-5 h-5 text-[#008F87]" />
            <span>Location Tree & Spatial Hierarchy</span>
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Building, floor, plant room, and common-area spatial mapping across FM properties
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Space</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#71849A] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter buildings, floors, or rooms..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#D5E5F2] focus:outline-none focus:border-[#00B5A4]"
            />
          </div>
          <div className="border border-[#E5EEF5] rounded-xl p-3 space-y-1 bg-[#FBFDFF]">
            {nodes.map((node) => renderNode(node, 0))}
          </div>
        </div>

        <div className="lg:col-span-4">
          {selectedNode && (
            <div className="rounded-xl border border-[#E5EEF5] bg-[#F9FBFD] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-[#08294A] text-white font-bold text-[10px]">
                  {selectedNode.code}
                </span>
                <span className="text-[11px] font-bold uppercase text-[#008F87]">
                  {selectedNode.type.replace('_', ' ')}
                </span>
              </div>
              <h3 className="text-sm font-bold text-[#102747]">{selectedNode.name}</h3>
              <div className="text-[#71849A] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>{propName}</span>
              </div>
              <div className="pt-2 border-t border-[#E5EEF5] flex items-center justify-between text-[11px]">
                <span className="text-[#71849A]">Child Spaces</span>
                <span className="font-bold text-[#102747]">{selectedNode.children?.length || 0}</span>
              </div>
              <button
                onClick={() => setShowAddModal(true)}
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
          <form
            onSubmit={addChildNode}
            className="bg-white rounded-xl border border-[#E5EEF5] shadow-xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#102747]">
                Add Space {selectedNode ? `under ${selectedNode.name}` : ''}
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-[#71849A] hover:text-[#102747]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#334B68] mb-1">Space Code *</label>
                <input
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g. RM-ELEC-02"
                  className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#334B68] mb-1">Space Name *</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Electrical Riser Level 2"
                  className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#334B68] mb-1">Space Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as LocationNode['type'])}
                  className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2] bg-white"
                >
                  <option value="building">Building</option>
                  <option value="floor">Floor / Level</option>
                  <option value="room">Plant / Room</option>
                  <option value="common_area">Common Area / Zone</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-2 rounded-lg border border-[#E5EEF5] text-xs font-bold text-[#334B68]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] text-white text-xs font-bold"
              >
                Save Space
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
