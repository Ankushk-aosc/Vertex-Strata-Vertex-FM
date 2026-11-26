import React, { useState } from 'react';
import { X, Calendar, Clock, ShieldCheck, Plus, RefreshCw } from 'lucide-react';
import { MaintenancePlan, WOPriority } from '../../../types/fm';
import { mockProperties, mockSuppliers, mockTechnicians } from '../../../lib/mockData';

interface CreatePPMPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (plan: Partial<MaintenancePlan>) => void;
}

export const CreatePPMPlanModal: React.FC<CreatePPMPlanModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [propertyId, setPropertyId] = useState(mockProperties[0]?.id || '');
  const [name, setName] = useState('');
  const [targetAssetType, setTargetAssetType] = useState('HVAC');
  const [frequency, setFrequency] = useState<'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL'>('MONTHLY');
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [leadDays, setLeadDays] = useState(7);
  const [durationHours, setDurationHours] = useState(3.0);
  const [trade, setTrade] = useState('HVAC & Mechanical');
  const [assigneeName, setAssigneeName] = useState('Airflow Systems Australia');
  const [priority, setPriority] = useState<WOPriority>('P2');
  const [statutory, setStatutory] = useState(false);

  if (!isOpen) return null;

  const selectedProperty = mockProperties.find((p) => p.id === propertyId);

  const getRRuleString = () => {
    if (frequency === 'MONTHLY') return `FREQ=MONTHLY;BYMONTHDAY=${dayOfMonth}`;
    if (frequency === 'QUARTERLY') return `FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=${dayOfMonth}`;
    if (frequency === 'SEMI_ANNUAL') return `FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=${dayOfMonth}`;
    return `FREQ=YEARLY;BYMONTHDAY=${dayOfMonth}`;
  };

  const getNextDates = () => {
    const dates = [];
    let d = new Date();
    d.setDate(dayOfMonth);
    const monthsStep = frequency === 'MONTHLY' ? 1 : frequency === 'QUARTERLY' ? 3 : frequency === 'SEMI_ANNUAL' ? 6 : 12;
    for (let i = 1; i <= 5; i++) {
      d.setMonth(d.getMonth() + monthsStep);
      dates.push(d.toISOString().split('T')[0]);
    }
    return dates;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const newPlan: Partial<MaintenancePlan> = {
      id: `ppm-${Date.now().toString().slice(-4)}`,
      propertyId,
      propertyName: selectedProperty?.name || 'Managed Facility',
      name,
      targetAssetType,
      rrule: getRRuleString(),
      leadDays,
      durationHours,
      trade,
      assigneeName,
      priority,
      statutory,
      next5Dates: getNextDates(),
      status: 'active',
    };

    onSubmit(newPlan);
    onClose();
  };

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
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Property / Site *
              </label>
              <select
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {mockProperties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Target Asset Type *
              </label>
              <select
                value={targetAssetType}
                onChange={(e) => setTargetAssetType(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="HVAC">HVAC & Chiller Plant</option>
                <option value="Lift">Vertical Transport (Lifts)</option>
                <option value="Fire Safety">Fire Protection & Alarms</option>
                <option value="Plumbing">Hydraulics & Pumps</option>
                <option value="Electrical">Main Switchboard & RCDs</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              PPM Maintenance Plan Title *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Quarterly Chiller Tube Inspection & Descaling"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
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
                <label className="block text-[10px] text-slate-500 mb-1">Frequency</label>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly (Every 3 Months)</option>
                  <option value="SEMI_ANNUAL">Semi-Annually (Every 6 Months)</option>
                  <option value="ANNUAL">Annually (Every 12 Months)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Day of Month</label>
                <input
                  type="number"
                  min="1"
                  max="28"
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(parseInt(e.target.value || '1'))}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 font-sans font-normal text-[11px] text-[#71849A]">
              <span>RRULE: {getRRuleString()}</span>
            </div>

            {/* Next 5 Dates Preview */}
            <div>
              <span className="text-[10px] text-slate-500 block mb-1">Next 5 Scheduled Generation Dates:</span>
              <div className="flex flex-wrap gap-1.5">
                {getNextDates().map((d, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded bg-emerald-50 text-[#71849A] dark:bg-emerald-950/40 dark:text-emerald-300 font-sans font-normal text-[11px]">
                    {d}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Advance Lead Time (Days ahead of due date)
              </label>
              <input
                type="number"
                min="1"
                max="30"
                value={leadDays}
                onChange={(e) => setLeadDays(parseInt(e.target.value || '7'))}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Est. Duration (Hours)
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={durationHours}
                onChange={(e) => setDurationHours(parseFloat(e.target.value || '2'))}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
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
              Save Maintenance Plan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
