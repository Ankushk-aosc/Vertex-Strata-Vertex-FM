import React, { useState } from 'react';
import { X, Building2, MapPin, ShieldAlert, Check } from 'lucide-react';
import { Property } from '../../../types/fm';

interface CreatePropertyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (prop: Partial<Property>) => void;
}

export const CreatePropertyModal: React.FC<CreatePropertyModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [code, setCode] = useState('PR-NEW');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [region, setRegion] = useState('Sydney CBD');
  const [client, setClient] = useState('Asset Management Trust');
  const [childSafeFlag, setChildSafeFlag] = useState(false);
  const [agedCareFlag, setAgedCareFlag] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) return;

    const newProp: Partial<Property> = {
      id: `prop-${Date.now().toString().slice(-4)}`,
      code,
      name,
      address,
      region,
      client,
      totalAssets: 0,
      activeWOs: 0,
    };

    onSubmit(newProp);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 my-8">
        <div className="px-6 py-4 bg-gradient-to-r from-[#08294A] to-[#0D4775] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-[#08294A] font-bold">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Onboard New Property / Site</h2>
              <p className="text-[11px] text-[#27C6B8]">Add commercial, residential or industrial property</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Site Code *
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. PR-NORTH"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 font-mono font-bold"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Region *
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Sydney CBD">Sydney CBD</option>
                <option value="Sydney Northern Beaches">Sydney Northern Beaches</option>
                <option value="Melbourne Metro">Melbourne Metro</option>
                <option value="Brisbane Central">Brisbane Central</option>
                <option value="Perth Metro">Perth Metro</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Property / Facility Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sydney Tech Central Campus"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full Physical Street Address *
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. 100 George St, Sydney NSW 2000"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Client Organisation / Owner Entity *
            </label>
            <input
              type="text"
              value={client}
              onChange={(e) => setClient(e.target.value)}
              placeholder="e.g. Tech Central Asset Holdings Pty Ltd"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              required
            />
          </div>

          {/* Statutory Compliance Flags (BR-FM-07) */}
          <div className="p-3 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 rounded-xl space-y-2">
            <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-bold text-[11px]">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Special Safeguarding & Compliance Requirements</span>
            </div>
            <div className="space-y-1 text-[11px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={childSafeFlag}
                  onChange={(e) => setChildSafeFlag(e.target.checked)}
                  className="rounded text-[#00B5A4]"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  Child Safe Site (Requires Working With Children / WWCC verified contractors)
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agedCareFlag}
                  onChange={(e) => setAgedCareFlag(e.target.checked)}
                  className="rounded text-[#00B5A4]"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  Aged Care / Health Facility (Requires infection control & emergency protocol induction)
                </span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-soft transition"
            >
              Onboard Property
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
