import React, { useEffect, useState } from 'react';
import { Clock, Calendar, ShieldCheck, AlertCircle, Save } from 'lucide-react';
import { type SLAPolicy } from '../../types/fm';
import { problemText } from '../../lib/apiClient';
import { type ApiSlaPolicy, fetchSlaPolicies, slaRowProblems, slaRowsOf, targetsOf, updateSlaPolicyTargets } from '../../lib/fmRegistersApi';
import { PriorityBadge, CATEGORY_STYLES } from '../../components/ui/StatusBadge';

/** The ops screens' at-risk highlight (80 % of the window used); fixed in the API, not configurable yet. */
const AT_RISK_PCT = 80;

export const SLAPolicies: React.FC = () => {
  const [apiPolicies, setApiPolicies] = useState<ApiSlaPolicy[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [policies, setPolicies] = useState<SLAPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchSlaPolicies();
        if (!active) return;
        setApiPolicies(list);
        const first = list.find((p) => p.isDefault) ?? list[0];
        if (first) {
          setSelectedId(first.id);
          setPolicies(slaRowsOf(first));
        }
      } catch (e) {
        if (active) setLoadError(problemText(e, 'SLA policies could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selected = apiPolicies.find((p) => p.id === selectedId) ?? null;
  const dirty = !!selected && JSON.stringify(targetsOf(policies)) !== JSON.stringify(targetsOf(slaRowsOf(selected)));

  const selectPolicy = (id: string) => {
    const p = apiPolicies.find((x) => x.id === id);
    if (!p) return;
    setSelectedId(id);
    setPolicies(slaRowsOf(p));
    setSaveError(null);
  };

  const handleUpdatePolicy = (id: string, field: 'responseMinutes' | 'resolutionMinutes', val: number) => {
    setPolicies(policies.map((p) => (p.id === id ? { ...p, [field]: val } : p)));
    setSavedSuccess(false);
  };

  const handleClock = (id: string, businessHoursOnly: boolean) => {
    setPolicies(policies.map((p) => (p.id === id ? { ...p, businessHoursOnly } : p)));
    setSavedSuccess(false);
  };

  const handleSave = async () => {
    if (!selected) return;
    const problems = slaRowProblems(policies);
    if (problems.length) {
      setSaveError(problems.join(' '));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateSlaPolicyTargets(selected.id, targetsOf(policies));
      setApiPolicies(apiPolicies.map((p) => (p.id === updated.id ? updated : p)));
      setPolicies(slaRowsOf(updated));
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (e) {
      setSaveError(problemText(e, 'The SLA policy could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            SLA Policies & Business Calendars
          </h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            Configure response/resolution service targets by priority level and define business operating hours
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={!selected || !dirty || saving}
          className="flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold shadow-2xs transition"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving…' : savedSuccess ? 'Settings Saved!' : 'Save Configuration'}</span>
        </button>
      </div>

      {(loadError || saveError) && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError || saveError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading SLA policies…
        </p>
      )}
      {!loading && !loadError && apiPolicies.length === 0 && (
        <p role="status" className="p-3 rounded-xl border border-[#E5EEF5] bg-[#F9FBFE] text-xs text-[#334B68] font-medium">
          No SLA policies are set up for this organisation yet.
        </p>
      )}

      {apiPolicies.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
          <label htmlFor="sla-policy" className="font-semibold text-[#71849A]">
            Policy
          </label>
          <select
            id="sla-policy"
            value={selectedId}
            onChange={(e) => selectPolicy(e.target.value)}
            className="px-3 py-2 bg-white border border-[#E5EEF5] rounded-lg text-[#102747] font-bold text-xs focus:border-[#00B5A4] focus:outline-none"
          >
            {apiPolicies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.isDefault ? ' (default)' : ''}
              </option>
            ))}
          </select>
          {selected && (
            <span className="text-[#71849A] font-medium">
              {selected.isDefault ? 'Used by properties without their own policy. ' : ''}
              Named by {selected.propertyCount} {selected.propertyCount === 1 ? 'property' : 'properties'}. Changes apply to work orders whose due dates are computed after saving.
            </span>
          )}
        </div>
      )}

      {/* SLA Matrix Table */}
      {selected && (
        <div className="rounded-xl border border-[#E5EEF5] p-5 space-y-4 bg-white shadow-2xs">
          <div className="flex items-center gap-2 border-b pb-3 border-[#F0F5FA]">
            <Clock className="w-4 h-4 text-[#00B5A4]" />
            <h2 className="text-sm font-bold text-[#102747]">
              Priority Response & Resolution Matrix
            </h2>
          </div>

          <div className="overflow-x-auto border-t-2 border-[#CBD5E1]">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC] text-[#102747] font-bold uppercase text-sm tracking-wider">
                  <th className="py-2.5 px-3">Priority Level</th>
                  <th className="py-2.5 px-3">Scope Description</th>
                  <th className="py-2.5 px-3">Response Target</th>
                  <th className="py-2.5 px-3">Resolution Target</th>
                  <th className="py-2.5 px-3">Calendar Coverage</th>
                  <th className="py-2.5 px-3">At-Risk Alert ({AT_RISK_PCT}%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {policies.map((p) => {
                  return (
                    <tr key={p.id} className="hover:bg-[#F4F8FC] transition">
                      <td className="py-3 px-3">
                        <PriorityBadge priority={p.priority} />
                      </td>
                      <td className="py-3 px-3 font-bold text-[#102747]">
                        {p.name}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-sans font-bold text-[#102747]">
                          <input
                            type="number"
                            min={1}
                            aria-label={`${p.priority} response target in minutes`}
                            value={p.responseMinutes}
                            onChange={(e) =>
                              handleUpdatePolicy(p.id, 'responseMinutes', parseInt(e.target.value || '0'))
                            }
                            className="w-16 px-2 py-1 bg-white border border-[#E5EEF5] rounded text-center text-xs text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                          />
                          <span className="font-normal text-[11px] text-[#71849A]">min ({hours(p.responseMinutes)}h)</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-sans font-bold text-[#102747]">
                          <input
                            type="number"
                            min={1}
                            aria-label={`${p.priority} resolution target in minutes`}
                            value={p.resolutionMinutes}
                            onChange={(e) =>
                              handleUpdatePolicy(p.id, 'resolutionMinutes', parseInt(e.target.value || '0'))
                            }
                            className="w-20 px-2 py-1 bg-white border border-[#E5EEF5] rounded text-center text-xs text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                          />
                          <span className="font-normal text-[11px] text-[#71849A]">min ({hours(p.resolutionMinutes)}h)</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-bold text-[#102747]">
                        <select
                          aria-label={`${p.priority} calendar coverage`}
                          value={p.businessHoursOnly ? 'business' : '24x7'}
                          onChange={(e) => handleClock(p.id, e.target.value === 'business')}
                          className="px-2 py-1 bg-white border border-[#E5EEF5] rounded text-xs text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                        >
                          <option value="business">Business Calendar Hours Only</option>
                          <option value="24x7">24 × 7 Continuous (All Days)</option>
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`inline-flex items-center justify-center w-[75px] py-0.5 rounded text-[11px] font-sans font-bold border text-center ${CATEGORY_STYLES.amber.bg} ${CATEGORY_STYLES.amber.text} ${CATEGORY_STYLES.amber.border}`}>
                          At {hours((p.resolutionMinutes * AT_RISK_PCT) / 100)}h
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Business Calendar Configuration */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2 border-b pb-3 border-[#F0F5FA]">
            <Calendar className="w-4 h-4 text-[#00B5A4]" />
            <h3 className="text-sm font-bold text-[#102747]">
              Default Operating Business Calendar
            </h3>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <span className="block text-[#71849A] font-semibold mb-1">Calendar used by this policy</span>
              <span className="font-bold text-[#102747]">{selected?.calendar?.name ?? (selected ? 'None set on this policy' : '—')}</span>
            </div>
            <div className="p-3 bg-[#F9FBFE] rounded-xl space-y-2 border border-[#E5EEF5]">
              <p className="text-[11px] text-[#71849A] font-medium">
                Operating hours and public holidays belong to the business calendar. They cannot be edited here yet: the Vertex API has no calendar editing.
                Targets set to business hours pause outside the calendar’s working time. A property’s own calendar is used first, then this policy’s, then the organisation’s first calendar.
              </p>
            </div>
          </div>
        </div>

        {/* Breach & Alert Triggers */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2 border-b pb-3 border-[#F0F5FA]">
            <ShieldCheck className="w-4 h-4 text-[#00B5A4]" />
            <h3 className="text-sm font-bold text-[#102747]">
              SLA Alert & At-Risk Thresholds
            </h3>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="text-[#334B68]">At-Risk Amber Warning Trigger</span>
                <span className="text-[#008F87] font-bold">{AT_RISK_PCT}% of target elapsed</span>
              </div>
              <span className="text-[11px] text-[#71849A] mt-1 block font-medium">
                Ops Centre and Dispatch Board highlight work orders in Amber when {AT_RISK_PCT}% of resolution time has elapsed. This threshold is fixed for now; it is not a setting in the Vertex API yet.
              </span>
            </div>

            <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-rose-800 text-[11px] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Breach Protocol (100% Target Overdue)</span>
              </div>
              <p className="leading-relaxed font-medium">
                When 100% SLA duration is reached, the work order is marked breached, a breach event is recorded once per target, and it shows as breached in the Ops Centre and work order lists.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function hours(minutes: number): string {
  const h = minutes / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}
