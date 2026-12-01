import React, { useState, useEffect } from 'react';
import { X, Wrench, Plus, Trash2, Clock } from 'lucide-react';
import { type WorkOrder, type WOPriority } from '../../../types/fm';
import { mockAssets, mockSuppliers, mockTechnicians } from '../../../lib/mockData';
import { fetchPropertyOptions, type PropertyOption } from '../../../lib/fmApi';

interface CreateWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (wo: Partial<WorkOrder>) => void;
}

export const CreateWorkOrderModal: React.FC<CreateWorkOrderModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [propertyOptions, setPropertyOptions] = useState<PropertyOption[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [propertyError, setPropertyError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchPropertyOptions()
      .then((opts) => {
        if (!active) return;
        setPropertyOptions(opts);
        setPropertyError(opts.length === 0 ? 'You have no properties you can raise work orders for.' : null);
        setPropertyId((prev) => (opts.some((o) => o.id === prev) ? prev : opts[0]?.id ?? ''));
      })
      .catch(() => {
        if (active) setPropertyError('Your properties could not be loaded from the Vertex API.');
      });
    return () => {
      active = false;
    };
  }, [isOpen]);
  const [assetId, setAssetId] = useState('');
  const [priority, setPriority] = useState<WOPriority>('P2');
  const [category, setCategory] = useState('HVAC');
  const [description, setDescription] = useState('');
  const [assigneeType, setAssigneeType] = useState<'technician' | 'contractor'>('technician');
  const [assigneeId, setAssigneeId] = useState(mockTechnicians[0]?.id || '');
  const [nteAmountDollars, setNteAmountDollars] = useState('1500');
  const [checklists, setChecklists] = useState<string[]>([
    'Site safety induction & PPE inspection',
    'Execute diagnostic test & inspect components',
    'Verify operation under standard load',
  ]);
  const [newChecklistText, setNewChecklistText] = useState('');

  if (!isOpen) return null;

  const filteredAssets = mockAssets.filter((a) => !propertyId || a.propertyId === propertyId);
  const selectedProperty = propertyOptions.find((p) => p.id === propertyId);
  const selectedAsset = mockAssets.find((a) => a.id === assetId);

  const handleAddChecklist = () => {
    if (newChecklistText.trim()) {
      setChecklists([...checklists, newChecklistText.trim()]);
      setNewChecklistText('');
    }
  };

  const handleRemoveChecklist = (index: number) => {
    setChecklists(checklists.filter((_, idx) => idx !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !propertyId) return;

    let assigneeName = '';
    if (assigneeType === 'technician') {
      const tech = mockTechnicians.find((t) => t.id === assigneeId);
      assigneeName = tech ? tech.name : 'Unassigned Tech';
    } else {
      const sup = mockSuppliers.find((s) => s.id === assigneeId);
      assigneeName = sup ? sup.name : 'Unassigned Contractor';
    }

    const newWO: Partial<WorkOrder> = {
      id: `wo-${Date.now().toString().slice(-4)}`,
      number: `WO-${Math.floor(1000 + Math.random() * 9000)}`,
      propertyId,
      propertyName: selectedProperty?.name || 'Managed Facility',
      assetId: selectedAsset?.id,
      assetName: selectedAsset?.name,
      priority,
      category,
      status: 'open',
      assigneeType,
      assigneeId,
      assigneeName,
      slaDue: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      slaState: 'normal',
      slaPercentUsed: 5,
      nteAmountCents: Math.round(parseFloat(nteAmountDollars || '0') * 100),
      createdDate: new Date().toISOString(),
      description,
      checklist: checklists.map((item, idx) => ({ id: `c-${idx}`, label: item, checked: false })),
    };

    onSubmit(newWO);
    onClose();
  };

  const slaDescriptions: Record<WOPriority, string> = {
    P1: '1h Response / 4h Completion (24×7 Critical Emergency)',
    P2: '4h Response / 24h Completion (High Urgency)',
    P3: '1 Business Day / 5 Business Days (Standard Routine)',
    P4: '5 Business Days / 20 Business Days (Low / Cosmetic)',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 my-8">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#08294A] to-[#0D4775] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-[#08294A] font-bold">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Create Work Order</h2>
              <p className="text-[11px] text-[#27C6B8]">Raise corrective or planned maintenance ticket</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Property & Asset Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Property / Site *
              </label>
              <select
                value={propertyId}
                onChange={(e) => {
                  setPropertyId(e.target.value);
                  setAssetId('');
                }}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
                required
              >
                {propertyOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.code ? ` (${p.code})` : ''}
                  </option>
                ))}
              </select>
              {propertyError && (
                <p role="alert" className="mt-1 text-[11px] text-red-700 font-medium">
                  {propertyError}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Linked Asset (Optional)
              </label>
              <select
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
              >
                <option value="">-- No Specific Asset (General Space) --</option>
                {filteredAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.code} • {a.type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Priority Matrix Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Priority & SLA Policy Level *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['P1', 'P2', 'P3', 'P4'] as WOPriority[]).map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPriority(p)}
                  className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                    priority === p
                      ? p === 'P1'
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 ring-2 ring-rose-400'
                        : p === 'P2'
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 ring-2 ring-amber-400'
                        : 'border-[#00B5A4] bg-[#DDF5F4]/60 text-[#008F87] ring-2 ring-[#00B5A4]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <span className="font-extrabold text-xs">{p}</span>
                  <span className="text-[10px] mt-0.5 truncate">
                    {p === 'P1' ? 'Emergency' : p === 'P2' ? 'Urgent' : p === 'P3' ? 'Standard' : 'Scheduled'}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5 font-mono">
              <Clock className="w-3.5 h-3.5 text-[#00B5A4]" />
              <span>{slaDescriptions[priority]}</span>
            </p>
          </div>

          {/* Category & NTE Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Trade Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
              >
                <option value="HVAC">HVAC & Mechanical</option>
                <option value="Vertical Transport">Vertical Transport (Lifts & Escalators)</option>
                <option value="Plumbing">Plumbing & Hydraulics</option>
                <option value="Fire Safety">Fire Safety & Alarms</option>
                <option value="Electrical">Electrical & Lighting</option>
                <option value="Security">Security & Access Control</option>
                <option value="Statutory Inspection">Statutory Compliance Inspection</option>
                <option value="General Building">General Building & Carpentry</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Not-To-Exceed (NTE) Limit ($ AUD)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-400 font-bold">$</span>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={nteAmountDollars}
                  onChange={(e) => setNteAmountDollars(e.target.value)}
                  className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 font-mono font-semibold focus:outline-none focus:border-[#00B5A4]"
                  placeholder="1500"
                />
              </div>
            </div>
          </div>

          {/* Assignee Dispatch Selector */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                Resource Allocation & Dispatch
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAssigneeType('technician');
                    setAssigneeId(mockTechnicians[0]?.id || '');
                  }}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-semibold transition ${
                    assigneeType === 'technician'
                      ? 'bg-[#00B5A4] text-white shadow-sm'
                      : 'bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Internal Tech
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAssigneeType('contractor');
                    setAssigneeId(mockSuppliers[0]?.id || '');
                  }}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-semibold transition ${
                    assigneeType === 'contractor'
                      ? 'bg-[#00B5A4] text-white shadow-sm'
                      : 'bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  External Contractor
                </button>
              </div>
            </div>

            {assigneeType === 'technician' ? (
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 text-xs"
              >
                {mockTechnicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} — {t.trade} ({t.status.toUpperCase()})
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 text-xs"
              >
                {mockSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.trades.join(', ')} ({s.complianceStatus === 'compliant' ? '✔ Compliant' : '⚠ Caution'})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Scope of Work & Fault Description *
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide exact symptoms, location details, access notes, or required parts..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-[#00B5A4]"
              required
            />
          </div>

          {/* Digital Safety Checklist Builder */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Field Checklist Items ({checklists.length})
            </label>
            <div className="space-y-1.5 mb-2">
              {checklists.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700/60 text-[11px]"
                >
                  <span className="text-slate-700 dark:text-slate-200">{item}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveChecklist(idx)}
                    className="text-slate-400 hover:text-rose-500 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newChecklistText}
                onChange={(e) => setNewChecklistText(e.target.value)}
                placeholder="Add checklist step (e.g. Verify pressure relief valve)..."
                className="flex-1 px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-[#00B5A4]"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddChecklist();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleAddChecklist}
                className="px-3 py-1.5 bg-[#DDF5F4] text-[#008F87] rounded-lg font-semibold hover:bg-[#c2eee9] transition flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-soft transition flex items-center gap-1.5"
            >
              <Wrench className="w-4 h-4" />
              <span>Issue Work Order</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
