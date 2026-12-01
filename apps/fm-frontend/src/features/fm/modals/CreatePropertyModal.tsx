import React, { useState } from 'react';
import { Building2, X, ShieldAlert } from 'lucide-react';
import { problemText } from '../../../lib/apiClient';
import { type ApiProperty, createProperty, type NamedRef, type PropertyFlag } from '../../../lib/fmPropertiesApi';

interface CreatePropertyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the property the API created. */
  onSubmit: (prop: ApiProperty) => void;
  regions: NamedRef[];
  clients: NamedRef[];
}

const field = 'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100';

export const CreatePropertyModal: React.FC<CreatePropertyModalProps> = ({ isOpen, onClose, onSubmit, regions, clients }) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [line1, setLine1] = useState('');
  const [suburb, setSuburb] = useState('');
  const [state, setState] = useState('');
  const [postcode, setPostcode] = useState('');
  const [regionId, setRegionId] = useState('');
  const [clientId, setClientId] = useState('');
  const [childSafeFlag, setChildSafeFlag] = useState(false);
  const [agedCareFlag, setAgedCareFlag] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const address = Object.fromEntries(
      Object.entries({ line1, suburb, state, postcode }).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v !== ''),
    );
    const flags: PropertyFlag[] = [...(childSafeFlag ? (['child_safe'] as const) : []), ...(agedCareFlag ? (['aged_care'] as const) : [])];
    setSaving(true);
    setError(null);
    try {
      const created = await createProperty({
        name: name.trim(),
        ...(code.trim() ? { code: code.trim() } : {}),
        ...(regionId ? { regionId } : {}),
        ...(clientId ? { clientId } : {}),
        ...(Object.keys(address).length ? { address } : {}),
        ...(flags.length ? { flags } : {}),
      });
      onSubmit(created);
      setCode('');
      setName('');
      setLine1('');
      setSuburb('');
      setState('');
      setPostcode('');
      onClose();
    } catch (err) {
      setError(problemText(err, 'The property could not be added.'));
    } finally {
      setSaving(false);
    }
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
              <label htmlFor="prop-code" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Site Code</label>
              <input
                id="prop-code"
                type="text"
                value={code}
                maxLength={30}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. PR-NORTH"
                className={`${field} font-mono font-bold`}
              />
            </div>
            <div>
              <label htmlFor="prop-region" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Region</label>
              <select id="prop-region" value={regionId} onChange={(e) => setRegionId(e.target.value)} className={field}>
                <option value="">No region</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="prop-name" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Property / Facility Name *</label>
            <input
              id="prop-name"
              type="text"
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sydney Tech Central Campus"
              className={field}
              required
            />
          </div>

          <div>
            <label htmlFor="prop-line1" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Street Address</label>
            <input id="prop-line1" type="text" value={line1} maxLength={200} onChange={(e) => setLine1(e.target.value)} placeholder="e.g. 100 George St" className={field} />
            <div className="grid grid-cols-3 gap-2 mt-2">
              <input aria-label="Suburb" type="text" value={suburb} maxLength={200} onChange={(e) => setSuburb(e.target.value)} placeholder="Suburb" className={field} />
              <input aria-label="State" type="text" value={state} maxLength={200} onChange={(e) => setState(e.target.value)} placeholder="State" className={field} />
              <input aria-label="Postcode" type="text" value={postcode} maxLength={200} onChange={(e) => setPostcode(e.target.value)} placeholder="Postcode" className={field} />
            </div>
          </div>

          <div>
            <label htmlFor="prop-client" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Client Organisation / Owner Entity</label>
            <select id="prop-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className={field}>
              <option value="">No client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Statutory Compliance Flags (BR-FM-07) */}
          <div className="p-3 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 rounded-xl space-y-2">
            <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-bold text-[11px]">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Special Safeguarding & Compliance Requirements</span>
            </div>
            <div className="space-y-1 text-[11px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={childSafeFlag} onChange={(e) => setChildSafeFlag(e.target.checked)} className="rounded text-[#00B5A4]" />
                <span className="text-slate-700 dark:text-slate-300">Child Safe Site (Requires Working With Children / WWCC verified contractors)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={agedCareFlag} onChange={(e) => setAgedCareFlag(e.target.checked)} className="rounded text-[#00B5A4]" />
                <span className="text-slate-700 dark:text-slate-300">Aged Care / Health Facility (Requires infection control & emergency protocol induction)</span>
              </label>
            </div>
          </div>

          {error && (
            <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
              {error}
            </p>
          )}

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
              disabled={saving}
              className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg font-bold shadow-soft transition"
            >
              {saving ? 'Saving…' : 'Onboard Property'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
