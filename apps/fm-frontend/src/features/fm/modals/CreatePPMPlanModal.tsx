import React, { useEffect, useMemo, useState } from 'react';
import { X, Calendar } from 'lucide-react';
import { type WOPriority } from '../../../types/fm';
import { problemText } from '../../../lib/apiClient';
import { fetchPropertyOptions, type PropertyOption } from '../../../lib/fmApi';
import { type ApiAsset, fetchAssets, TRADE_OPTIONS } from '../../../lib/fmRegistersApi';
import { type ApiPlan, createPlan, type PlanTargetType } from '../../../lib/fmPpmApi';

interface CreatePPMPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the plan the API created. */
  onSubmit: (plan: ApiPlan) => void;
}

type Frequency = 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL';

export function rruleOf(frequency: Frequency, dayOfMonth: number): string {
  if (frequency === 'MONTHLY') return `FREQ=MONTHLY;BYMONTHDAY=${dayOfMonth}`;
  if (frequency === 'QUARTERLY') return `FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=${dayOfMonth}`;
  if (frequency === 'SEMI_ANNUAL') return `FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=${dayOfMonth}`;
  return `FREQ=YEARLY;BYMONTHDAY=${dayOfMonth}`;
}

/** A preview of the next five dates for this pattern from today; the API computes the real schedule. */
export function previewDates(frequency: Frequency, dayOfMonth: number, today = new Date()): string[] {
  const step = frequency === 'MONTHLY' ? 1 : frequency === 'QUARTERLY' ? 3 : frequency === 'SEMI_ANNUAL' ? 6 : 12;
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth() + (today.getUTCDate() > dayOfMonth ? 1 : 0);
  return Array.from({ length: 5 }, (_, i) => new Date(Date.UTC(y, m + i * step, dayOfMonth)).toISOString().slice(0, 10));
}

export const CreatePPMPlanModal: React.FC<CreatePPMPlanModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [assets, setAssets] = useState<ApiAsset[]>([]);
  const [targetType, setTargetType] = useState<PlanTargetType>('asset_type_at_property');
  const [targetId, setTargetId] = useState('');
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('MONTHLY');
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [leadDays, setLeadDays] = useState(7);
  const [durationHours, setDurationHours] = useState(3.0);
  const [trade, setTrade] = useState(TRADE_OPTIONS[0]!.code);
  const [priority, setPriority] = useState<WOPriority>('P3');
  const [statutory, setStatutory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchPropertyOptions()
      .then((p) => {
        if (!active) return;
        setProperties(p);
        setPropertyId((cur) => cur || p[0]?.id || '');
      })
      .catch((e) => active && setError(problemText(e, 'Properties could not be loaded.')));
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !propertyId) return;
    let active = true;
    setAssets([]);
    setTargetId('');
    fetchAssets({ propertyId, limit: 100 })
      .then((r) => active && setAssets(r.data))
      .catch((e) => active && setError(problemText(e, 'Assets could not be loaded.')));
    return () => {
      active = false;
    };
  }, [isOpen, propertyId]);

  // Asset types present at the property (the API has no asset-type list), or the property's assets.
  const targetOptions = useMemo(() => {
    if (targetType === 'asset') return assets.map((a) => ({ id: a.id, label: `${a.code} — ${a.name}` }));
    const types = new Map<string, string>();
    for (const a of assets) types.set(a.assetTypeId, a.assetTypeName ?? a.assetTypeId);
    return [...types].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [assets, targetType]);

  useEffect(() => {
    setTargetId((cur) => (targetOptions.some((o) => o.id === cur) ? cur : targetOptions[0]?.id ?? ''));
  }, [targetOptions]);

  if (!isOpen) return null;

  const durationMinutes = Math.round(durationHours * 60);
  const canSave = !!name.trim() && !!propertyId && !!targetId && durationMinutes >= 5 && durationMinutes <= 1440 && leadDays >= 0 && leadDays <= 90;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const plan = await createPlan({
        name: name.trim(),
        propertyId,
        targetType,
        targetId,
        rrule: rruleOf(frequency, dayOfMonth),
        leadDays,
        durationMinutes,
        trade,
        priority,
        isStatutory: statutory,
      });
      onSubmit(plan);
      setName('');
      onClose();
    } catch (err) {
      setError(problemText(err, 'The maintenance plan could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  const field = 'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 my-8">
        <div className="px-6 py-4 bg-gradient-to-r from-[#08294A] to-[#0D4775] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-[#08294A] font-bold">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Create Planned Maintenance Plan (PPM)</h2>
              <p className="text-[11px] text-[#27C6B8]">Configure recurring routine service & statutory audits</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ppm-property" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Property / Site *
              </label>
              <select id="ppm-property" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className={field}>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.code ? ` (${p.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ppm-target-type" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Plan Covers *
              </label>
              <select id="ppm-target-type" value={targetType} onChange={(e) => setTargetType(e.target.value as PlanTargetType)} className={field}>
                <option value="asset_type_at_property">Every asset of a type at this property</option>
                <option value="asset">One asset</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ppm-target" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {targetType === 'asset' ? 'Asset *' : 'Target Asset Type *'}
            </label>
            <select id="ppm-target" value={targetId} onChange={(e) => setTargetId(e.target.value)} className={field}>
              {targetOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            {propertyId && targetOptions.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-700">No assets are registered at this property yet, so there is nothing to plan for.</p>
            )}
          </div>

          <div>
            <label htmlFor="ppm-name" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              PPM Maintenance Plan Title *
            </label>
            <input
              id="ppm-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Quarterly Chiller Tube Inspection & Descaling"
              maxLength={200}
              className={field}
              required
            />
          </div>

          {/* Recurrence Rule Builder (iCal RRULE) */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
            <span className="font-bold text-[11px] text-slate-800 dark:text-slate-200 block">
              iCalendar RFC 5545 Recurrence Pattern
            </span>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ppm-frequency" className="block text-[10px] text-slate-500 mb-1">Frequency</label>
                <select
                  id="ppm-frequency"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as Frequency)}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly (Every 3 Months)</option>
                  <option value="SEMI_ANNUAL">Semi-Annually (Every 6 Months)</option>
                  <option value="ANNUAL">Annually (Every 12 Months)</option>
                </select>
              </div>

              <div>
                <label htmlFor="ppm-day" className="block text-[10px] text-slate-500 mb-1">Day of Month</label>
                <input
                  id="ppm-day"
                  type="number"
                  min="1"
                  max="28"
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(Math.min(28, Math.max(1, parseInt(e.target.value || '1'))))}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 font-sans font-normal text-[11px] text-[#71849A]">
              <span>RRULE: {rruleOf(frequency, dayOfMonth)}</span>
            </div>

            <div>
              <span className="text-[10px] text-slate-500 block mb-1">Next 5 due dates (preview; the schedule is computed by Vertex when saved):</span>
              <div className="flex flex-wrap gap-1.5">
                {previewDates(frequency, dayOfMonth).map((d) => (
                  <span key={d} className="px-2 py-0.5 rounded bg-emerald-50 text-[#71849A] dark:bg-emerald-950/40 dark:text-emerald-300 font-sans font-normal text-[11px]">
                    {d}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ppm-trade" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Trade</label>
              <select id="ppm-trade" value={trade} onChange={(e) => setTrade(e.target.value)} className={field}>
                {TRADE_OPTIONS.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ppm-priority" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Priority</label>
              <select id="ppm-priority" value={priority} onChange={(e) => setPriority(e.target.value as WOPriority)} className={field}>
                {(['P1', 'P2', 'P3', 'P4'] as const).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ppm-lead" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Advance Lead Time (Days ahead of due date)
              </label>
              <input
                id="ppm-lead"
                type="number"
                min="0"
                max="90"
                value={leadDays}
                onChange={(e) => setLeadDays(parseInt(e.target.value || '0'))}
                className={field}
              />
            </div>
            <div>
              <label htmlFor="ppm-duration" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Est. Duration (Hours, up to 24)
              </label>
              <input
                id="ppm-duration"
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={durationHours}
                onChange={(e) => setDurationHours(parseFloat(e.target.value || '0'))}
                className={field}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <input
              type="checkbox"
              id="statutoryCheck"
              checked={statutory}
              onChange={(e) => setStatutory(e.target.checked)}
              className="rounded text-[#00B5A4]"
            />
            <label htmlFor="statutoryCheck" className="text-[11px] text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
              <strong>Statutory Compliance Check:</strong> This is a legally mandated building safety inspection (Fire safety, Lifts, Legionella).
            </label>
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
              disabled={!canSave || saving}
              className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg font-bold shadow-soft transition"
            >
              {saving ? 'Saving…' : 'Save Maintenance Plan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
