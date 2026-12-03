import React, { useEffect, useState } from 'react';
import { X, Layers } from 'lucide-react';
import { useTenant } from '../../../contexts/TenantContext';
import { problemText } from '../../../lib/apiClient';
import { createAsset, fetchAssetTypes, type ApiAssetType } from '../../../lib/fieldApi';
import { fetchPropertyOptions, type PropertyOption } from '../../../lib/fmApi';
import { CONDITION_LABEL, fetchPropertyLocations, type ApiAsset } from '../../../lib/fmRegistersApi';

interface CreateAssetModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the asset the API created. */
  onSubmit: (asset: ApiAsset) => void;
}

const field =
  'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]';
const label = 'block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1';
const CRITICALITY_LABEL: Record<number, string> = { 1: 'Very low', 2: 'Low', 3: 'Medium', 4: 'High', 5: 'Critical' };

/** Register an asset (POST /fm/assets, fm.asset.manage) against an existing property and asset type. */
export const CreateAssetModal: React.FC<CreateAssetModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const { tenant } = useTenant();
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [types, setTypes] = useState<ApiAssetType[]>([]);
  const [locations, setLocations] = useState<Array<{ id: string; name: string }>>([]);
  const [propertyId, setPropertyId] = useState('');
  const [assetTypeId, setAssetTypeId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [serial, setSerial] = useState('');
  const [condition, setCondition] = useState('');
  const [criticality, setCriticality] = useState('');
  const [installDate, setInstallDate] = useState('');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');
  const [replacementCostDollars, setReplacementCostDollars] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.all([fetchPropertyOptions(), fetchAssetTypes()])
      .then(([p, t]) => {
        if (!active) return;
        setProperties(p);
        setTypes(t);
        setPropertyId((cur) => (p.some((o) => o.id === cur) ? cur : p[0]?.id ?? ''));
        setAssetTypeId((cur) => (t.some((o) => o.id === cur) ? cur : t[0]?.id ?? ''));
        if (!p.length) setError('You have no properties to register assets against.');
        else if (!t.length) setError('No asset types exist yet. An FM manager needs to add one first.');
      })
      .catch((e) => active && setError(problemText(e, 'Properties and asset types could not be loaded.')));
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !propertyId) return;
    let active = true;
    setLocationId('');
    // Locations need fm.property.manage; without it the asset is registered at property level.
    fetchPropertyLocations(propertyId)
      .then((l) => active && setLocations(l))
      .catch(() => active && setLocations([]));
    return () => {
      active = false;
    };
  }, [isOpen, propertyId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || !propertyId || !assetTypeId) return;
    setSaving(true);
    setError(null);
    try {
      const cost = replacementCostDollars ? Math.round(parseFloat(replacementCostDollars) * 100) : null;
      const created = await createAsset({
        propertyId,
        assetTypeId,
        code,
        name,
        locationId: locationId || undefined,
        make,
        model,
        serial,
        installDate,
        warrantyExpiry,
        condition: condition ? Number(condition) : undefined,
        criticality: criticality ? Number(criticality) : undefined,
        ...(cost != null && tenant.currency ? { replacementCost: { amountCents: cost, currency: tenant.currency } } : {}),
      });
      onSubmit(created);
      onClose();
    } catch (err) {
      setError(problemText(err, 'The asset could not be registered.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Register new asset">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-8">
        <div className="px-6 py-4 bg-gradient-to-r from-[#08294A] to-[#0D4775] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-[#08294A] font-bold">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Register New Asset</h2>
              <p className="text-[11px] text-[#27C6B8]">Add a mechanical, electrical, or structural plant item</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="as-property" className={label}>Property *</label>
              <select id="as-property" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className={field} required>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="as-location" className={label}>Location</label>
              <select id="as-location" value={locationId} onChange={(e) => setLocationId(e.target.value)} className={field}>
                <option value="">Property level</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="as-type" className={label}>Asset Type *</label>
              <select id="as-type" value={assetTypeId} onChange={(e) => setAssetTypeId(e.target.value)} className={field} required>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="as-code" className={label}>Asset Code *</label>
              <input id="as-code" value={code} onChange={(e) => setCode(e.target.value)} className={`${field} font-mono`} required maxLength={50} />
            </div>
            <div>
              <label htmlFor="as-name" className={label}>Asset Name *</label>
              <input id="as-name" value={name} onChange={(e) => setName(e.target.value)} className={field} required />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="as-make" className={label}>Make</label>
              <input id="as-make" value={make} onChange={(e) => setMake(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="as-model" className={label}>Model</label>
              <input id="as-model" value={model} onChange={(e) => setModel(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="as-serial" className={label}>Serial</label>
              <input id="as-serial" value={serial} onChange={(e) => setSerial(e.target.value)} className={`${field} font-mono`} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="as-condition" className={label}>Condition</label>
              <select id="as-condition" value={condition} onChange={(e) => setCondition(e.target.value)} className={field}>
                <option value="">Not assessed</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} – {CONDITION_LABEL[n]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="as-criticality" className={label}>Criticality</label>
              <select id="as-criticality" value={criticality} onChange={(e) => setCriticality(e.target.value)} className={field}>
                <option value="">Not rated</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} – {CRITICALITY_LABEL[n]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="as-install" className={label}>Install Date</label>
              <input id="as-install" type="date" value={installDate} onChange={(e) => setInstallDate(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="as-warranty" className={label}>Warranty Expiry</label>
              <input id="as-warranty" type="date" value={warrantyExpiry} onChange={(e) => setWarrantyExpiry(e.target.value)} className={field} />
            </div>
          </div>

          {tenant.currency && (
            <div className="sm:w-1/2">
              <label htmlFor="as-cost" className={label}>Replacement Cost ({tenant.currency})</label>
              <input id="as-cost" type="number" min="0" step="0.01" value={replacementCostDollars} onChange={(e) => setReplacementCostDollars(e.target.value)} className={`${field} font-mono`} />
            </div>
          )}

          {error && (
            <p role="alert" className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={saving || !propertyId || !assetTypeId} className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-soft transition disabled:opacity-50">
              {saving ? 'Saving…' : 'Register Asset'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
