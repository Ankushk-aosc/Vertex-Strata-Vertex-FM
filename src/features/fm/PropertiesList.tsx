import React, { useState } from 'react';
import {
  Building2,
  ChevronRight,
  ChevronDown,
  FolderTree,
  Plus,
  MapPin,
  ShieldCheck,
  Search,
  Filter,
  CheckCircle,
  AlertTriangle,
  QrCode,
  Layers,
  Wrench,
  X,
  Compass,
} from 'lucide-react';
import { Property } from '../../types/fm';
import { mockProperties, mockLocations } from '../../lib/mockData';
import { CreatePropertyModal } from './modals/CreatePropertyModal';
import { useNavigate } from 'react-router-dom';

interface LocationNode {
  id: string;
  name: string;
  type: 'building' | 'floor' | 'space' | 'asset';
  code: string;
  assetCount?: number;
  activeWOs?: number;
  children?: LocationNode[];
  expanded?: boolean;
}

export const PropertiesList: React.FC = () => {
  const navigate = useNavigate();
  const [properties, setProperties] = useState<Property[]>(mockProperties);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(mockProperties[0]?.id || 'prop-01');
  const [isAddPropertyOpen, setIsAddPropertyOpen] = useState(false);
  const [isAddSpaceOpen, setIsAddSpaceOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('all');
  const [inspectingProperty, setInspectingProperty] = useState<Property | null>(null);

  // Space addition form state
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceType, setNewSpaceType] = useState<'building' | 'floor' | 'space'>('space');
  const [newSpaceCode, setNewSpaceCode] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Dynamic tree structure for selected property
  const [treeData, setTreeData] = useState<{ [propId: string]: LocationNode[] }>({
    'prop-01': [
      {
        id: 'node-bld-1',
        name: 'North Tower',
        type: 'building',
        code: 'BLD-NT',
        expanded: true,
        children: [
          {
            id: 'node-lvl-1',
            name: 'Level 1 (Commercial Suites 101–108)',
            type: 'floor',
            code: 'FLR-01',
            assetCount: 12,
            activeWOs: 1,
            expanded: true,
            children: [
              { id: 'node-spc-1', name: 'Suite 102 Distribution Board', type: 'space', code: 'SPC-DB1', assetCount: 2, activeWOs: 0 },
              { id: 'node-spc-2', name: 'Level 1 Fan Coil Unit A', type: 'space', code: 'SPC-FCU1', assetCount: 1, activeWOs: 1 },
            ],
          },
          {
            id: 'node-lvl-2',
            name: 'Level 2 (Executive Suites 201–208)',
            type: 'floor',
            code: 'FLR-02',
            assetCount: 14,
            activeWOs: 0,
            expanded: false,
            children: [
              { id: 'node-spc-3', name: 'Suite 205 Server Room', type: 'space', code: 'SPC-SRV2', assetCount: 4, activeWOs: 0 },
            ],
          },
          {
            id: 'node-lft-1',
            name: 'Lift Shaft A (Vertical Transport)',
            type: 'space',
            code: 'SPC-LFT-A',
            assetCount: 3,
            activeWOs: 1,
            expanded: false,
          },
        ],
      },
      {
        id: 'node-bld-2',
        name: 'Basement & Mechanical Plant',
        type: 'building',
        code: 'BLD-BSM',
        expanded: true,
        children: [
          {
            id: 'node-plnt-1',
            name: 'Plant Room B2 (Hydraulics & Fire)',
            type: 'space',
            code: 'SPC-PLT-B2',
            assetCount: 8,
            activeWOs: 1,
            expanded: true,
            children: [
              { id: 'node-ast-1', name: 'Booster Pump Station 1 (AST-PMP-002)', type: 'asset', code: 'AST-PMP-002', activeWOs: 1 },
              { id: 'node-ast-2', name: 'Fire Main Backflow Preventer', type: 'asset', code: 'AST-BFP-001', activeWOs: 0 },
            ],
          },
        ],
      },
    ],
    'prop-02': [
      {
        id: 'node-aria-1',
        name: 'Main Residential Podium',
        type: 'building',
        code: 'BLD-POD',
        expanded: true,
        children: [
          { id: 'node-aria-lvl1', name: 'Basement Carpark B2', type: 'floor', code: 'CP-B2', assetCount: 16, activeWOs: 2 },
          { id: 'node-aria-lvl2', name: 'Level 4 Central Plant Zone', type: 'space', code: 'PLT-L4', assetCount: 22, activeWOs: 1 },
        ],
      },
    ],
  });

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId) || properties[0];

  const handleAddProperty = (newPropData: Partial<Property>) => {
    const newProp: Property = {
      id: newPropData.id || `prop-${Date.now().toString().slice(-4)}`,
      code: newPropData.code || 'PR-SITE',
      name: newPropData.name || 'New Property Site',
      address: newPropData.address || 'Address',
      region: newPropData.region || 'Sydney CBD',
      client: newPropData.client || 'Commercial Trust',
      totalAssets: 0,
      activeWOs: 0,
    };
    setProperties([newProp, ...properties]);
    setSelectedPropertyId(newProp.id);
    setToastMessage(`Property "${newProp.name}" added successfully.`);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleAddSpaceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;

    const newNode: LocationNode = {
      id: `node-${Date.now().toString().slice(-4)}`,
      name: newSpaceName,
      type: newSpaceType,
      code: newSpaceCode || `LOC-${newSpaceType.toUpperCase().slice(0, 3)}`,
      assetCount: 0,
      activeWOs: 0,
      children: [],
      expanded: false,
    };

    const currentNodes = treeData[selectedPropertyId] || [];
    setTreeData({
      ...treeData,
      [selectedPropertyId]: [...currentNodes, newNode],
    });

    setIsAddSpaceOpen(false);
    setNewSpaceName('');
    setNewSpaceCode('');
    setToastMessage(`Space "${newNode.name}" added to location hierarchy.`);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const toggleNodeExpanded = (nodeId: string, nodes: LocationNode[]): LocationNode[] => {
    return nodes.map((node) => {
      if (node.id === nodeId) {
        return { ...node, expanded: !node.expanded };
      }
      if (node.children) {
        return { ...node, children: toggleNodeExpanded(nodeId, node.children) };
      }
      return node;
    });
  };

  const handleToggleNode = (nodeId: string) => {
    const currentNodes = treeData[selectedPropertyId] || [];
    setTreeData({
      ...treeData,
      [selectedPropertyId]: toggleNodeExpanded(nodeId, currentNodes),
    });
  };

  const filteredProperties = properties.filter((p) => {
    const matchSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.address.toLowerCase().includes(searchQuery.toLowerCase());
    const matchRegion = selectedRegion === 'all' || p.region.toLowerCase().includes(selectedRegion.toLowerCase());
    return matchSearch && matchRegion;
  });

  const currentTreeNodes = treeData[selectedPropertyId] || [];

  const renderTreeNodes = (nodes: LocationNode[], depth = 0) => {
    return (
      <div className={`space-y-1.5 ${depth > 0 ? 'pl-4 border-l border-slate-200 dark:border-slate-800' : ''}`}>
        {nodes.map((node) => {
          const hasChildren = node.children && node.children.length > 0;
          return (
            <div key={node.id} className="space-y-1">
              <div
                className={`flex items-center justify-between p-1.5 rounded-lg text-xs cursor-pointer transition ${node.type === 'asset'
                  ? 'hover:bg-teal-50 dark:hover:bg-teal-950/30 text-teal-950 dark:text-teal-200'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                onClick={() => hasChildren && handleToggleNode(node.id)}
              >
                <div className="flex items-center gap-1.5 truncate">
                  {hasChildren ? (
                    <button
                      type="button"
                      className="p-0.5 text-slate-400 hover:text-slate-600 rounded"
                    >
                      {node.expanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="w-3.5 h-3.5 flex items-center justify-center text-slate-400 font-mono text-[10px]">
                      •
                    </span>
                  )}

                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${node.type === 'building'
                      ? 'bg-blue-100 text-blue-800'
                      : node.type === 'floor'
                        ? 'bg-purple-100 text-purple-800'
                        : node.type === 'asset'
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-slate-200 text-slate-800'
                      }`}
                  >
                    {node.type}
                  </span>

                  <span className="font-semibold truncate">{node.name}</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {node.assetCount !== undefined && node.assetCount > 0 && (
                    <span className="text-[10px] text-slate-500 font-medium">
                      {node.assetCount} assets
                    </span>
                  )}
                  {node.activeWOs !== undefined && node.activeWOs > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800">
                      {node.activeWOs} WOs
                    </span>
                  )}
                </div>
              </div>

              {hasChildren && node.expanded && renderTreeNodes(node.children!, depth + 1)}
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
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Properties Directory
          </h1>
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

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Managed Sites</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {properties.length}
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#E6F8F6] text-[#00B5A4] flex items-center justify-center">
            <Building2 className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Mapped Spaces</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              24 Nodes
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#F4F8FC] text-[#0D4775] flex items-center justify-center">
            <FolderTree className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Total Registered Assets</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {properties.reduce((acc, p) => acc + p.totalAssets, 0)}
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EAF3F8] text-[#0D4775] flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Active Maintenance WOs</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {properties.reduce((acc, p) => acc + p.activeWOs, 0)}
            </p>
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
                <option value="sydney">Sydney Metro</option>
                <option value="melbourne">Melbourne Metro</option>
                <option value="brisbane">Brisbane CBD</option>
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
                    return (
                      <tr
                        key={prop.id}
                        onClick={() => setSelectedPropertyId(prop.id)}
                        className={`cursor-pointer transition ${isSelected
                          ? 'bg-[#E6F8F6]/50 border-l-4 border-[#00B5A4]'
                          : 'hover:bg-[#F4F8FC]'
                          }`}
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
                              <span className="font-sans font-bold text-[#102747] text-xs block">
                                {prop.name}
                              </span>
                              <span className="font-sans font-normal text-[11px] text-[#71849A]">
                                {prop.code}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="relative group/addr max-w-[200px]">
                            <span className="font-sans font-bold text-[#102747] text-xs block truncate cursor-default">
                              {prop.address}
                            </span>
                            <div className="hidden group-hover/addr:block absolute left-0 bottom-full mb-1.5 z-50 w-64 p-2 bg-[#08294A] text-white text-xs font-normal rounded-lg shadow-xl border border-[#0D3866] pointer-events-none whitespace-normal">
                              {prop.address}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <span className="font-sans font-bold text-[#102747] text-xs">
                            {prop.region}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-left">
                          <span className="font-sans font-bold text-[#102747] text-xs">
                            {prop.totalAssets}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-left">
                          <span className="font-sans font-bold text-[#102747] text-xs">
                            {prop.activeWOs}
                          </span>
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
        </div>

        {/* Location Tree Structure - lg:col-span-1 */}
        <div className="bg-[#F9FBFE] rounded-xl border border-[#E5EEF5] p-5 space-y-4 text-xs shadow-2xs flex flex-col">
          <div className="flex items-center justify-between border-b pb-3 border-[#E5EEF5]">
            <div className="flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-[#00B5A4]" />
              <div>
                <h3 className="font-bold text-[#102747]">
                  Location Hierarchy
                </h3>
                <span className="text-[10px] text-[#71849A] block truncate max-w-[180px] font-medium">
                  {selectedProperty?.name}
                </span>
              </div>
            </div>

            <button
              onClick={() => setIsAddSpaceOpen(true)}
              className="px-2.5 py-1 text-[#08294A] hover:bg-white rounded-lg transition flex items-center gap-1 text-[11px] font-bold border border-[#E5EEF5] bg-white/70 shadow-2xs"
              title="Add Building, Floor, or Space"
            >
              <Plus className="w-3.5 h-3.5 text-[#00B5A4]" />
              <span>Add Space</span>
            </button>
          </div>

          {/* Tree View Content */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[300px]">
            {currentTreeNodes.length > 0 ? (
              renderTreeNodes(currentTreeNodes)
            ) : (
              <div className="text-center py-8 text-slate-400 space-y-2">
                <Compass className="w-8 h-8 mx-auto text-slate-300" />
                <p>No location nodes mapped for this property yet.</p>
                <button
                  onClick={() => setIsAddSpaceOpen(true)}
                  className="px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded text-xs text-slate-700 font-semibold"
                >
                  Create First Building Node
                </button>
              </div>
            )}
          </div>

          {/* Tree Footer Actions */}
          <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-between text-[11px]">
            <span className="font-sans font-normal text-[11px] text-[#71849A]">Selected: {selectedProperty?.code}</span>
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
      />

      {/* Add Space / Node Modal Dialog */}
      {isAddSpaceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FolderTree className="w-4 h-4 text-[#00B5A4]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Add Location Node to {selectedProperty?.code}
                </h3>
              </div>
              <button
                onClick={() => setIsAddSpaceOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSpaceSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Node Type
                </label>
                <select
                  value={newSpaceType}
                  onChange={(e) => setNewSpaceType(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                >
                  <option value="building">Building / Wing</option>
                  <option value="floor">Floor / Level</option>
                  <option value="space">Space / Plant Room / Zone</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Space Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Roof Plant Room B, Level 3 North"
                  value={newSpaceName}
                  onChange={(e) => setNewSpaceName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Space / Node Code
                </label>
                <input
                  type="text"
                  placeholder="e.g. LOC-PLT-RF"
                  value={newSpaceCode}
                  onChange={(e) => setNewSpaceCode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddSpaceOpen(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#00B5A4] hover:bg-[#009e8f] text-[#08294A] font-bold text-xs rounded-lg transition"
                >
                  Add Node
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
                  <span className="text-[11px] text-[#27C6B8] font-mono">{inspectingProperty.code} • {inspectingProperty.region}</span>
                </div>
              </div>
              <button
                onClick={() => setInspectingProperty(null)}
                className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[#F8FAFC] border border-[#E5EEF5] p-3 rounded-xl">
                  <span className="text-[#71849A] block text-[10px] uppercase font-bold">Registered Assets</span>
                  <span className="text-base font-black text-[#102747]">{inspectingProperty.totalAssets}</span>
                  <span className="text-[10px] text-[#008F87] block font-semibold mt-0.5">Asset Registry Linked</span>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5EEF5] p-3 rounded-xl">
                  <span className="text-[#71849A] block text-[10px] uppercase font-bold">Active WOs</span>
                  <span className="text-base font-black text-[#102747]">{inspectingProperty.activeWOs}</span>
                  <span className="text-[10px] text-amber-600 block font-semibold mt-0.5">Open Maintenance</span>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5EEF5] p-3 rounded-xl">
                  <span className="text-[#71849A] block text-[10px] uppercase font-bold">Compliance Status</span>
                  <span className="text-base font-black text-emerald-600">Compliant</span>
                  <span className="text-[10px] text-emerald-700 block font-semibold mt-0.5">AFSS Up-to-Date</span>
                </div>
              </div>

              <div className="space-y-1.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#E5EEF5]">
                <div className="flex justify-between py-1 border-b border-[#E5EEF5]">
                  <span className="text-[#71849A] font-semibold">Street Address:</span>
                  <span className="text-[#102747] font-bold">{inspectingProperty.address}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-[#E5EEF5]">
                  <span className="text-[#71849A] font-semibold">Managing Client:</span>
                  <span className="text-[#102747] font-bold">{inspectingProperty.client}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#71849A] font-semibold">Spatial Hierarchy Nodes:</span>
                  <span className="text-[#102747] font-bold">24 active location nodes</span>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E5EEF5] flex items-center justify-between">
                <span className="text-[11px] text-[#71849A]">Location tree updated for active inspection</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setInspectingProperty(null);
                      navigate('/app/fm/assets');
                    }}
                    className="px-3 py-1.5 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold text-xs hover:bg-[#F4F8FC]"
                  >
                    View Scheme Assets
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
