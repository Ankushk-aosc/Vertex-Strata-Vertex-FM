import React, { useState } from 'react';
import { Clock, Calendar, ShieldCheck, AlertCircle, Save } from 'lucide-react';
import { type SLAPolicy } from '../../types/fm';
import { mockSLAPolicies } from '../../lib/mockData';
import { PriorityBadge, CATEGORY_STYLES } from '../../components/ui/StatusBadge';

export const SLAPolicies: React.FC = () => {
  const [policies, setPolicies] = useState<SLAPolicy[]>(mockSLAPolicies);
  const [operatingHoursStart, setOperatingHoursStart] = useState('08:00');
  const [operatingHoursEnd, setOperatingHoursEnd] = useState('18:00');
  const [excludeHolidays, setExcludeHolidays] = useState(true);
  const [atRiskThresholdPct, setAtRiskThresholdPct] = useState(80);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleUpdatePolicy = (id: string, field: 'responseMinutes' | 'resolutionMinutes', val: number) => {
    setPolicies(policies.map((p) => (p.id === id ? { ...p, [field]: val } : p)));
  };

  const handleSave = () => {
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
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
          className="flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition"
        >
          <Save className="w-4 h-4" />
          <span>{savedSuccess ? 'Settings Saved!' : 'Save Configuration'}</span>
        </button>
      </div>

      {/* SLA Matrix Table */}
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
                <th className="py-2.5 px-3">At-Risk Alert (80%)</th>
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
                          value={p.responseMinutes}
                          onChange={(e) =>
                            handleUpdatePolicy(p.id, 'responseMinutes', parseInt(e.target.value || '0'))
                          }
                          className="w-16 px-2 py-1 bg-white border border-[#E5EEF5] rounded text-center text-xs text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                        />
                        <span className="font-normal text-[11px] text-[#71849A]">min ({p.responseMinutes / 60}h)</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5 font-sans font-bold text-[#102747]">
                        <input
                          type="number"
                          value={p.resolutionMinutes}
                          onChange={(e) =>
                            handleUpdatePolicy(p.id, 'resolutionMinutes', parseInt(e.target.value || '0'))
                          }
                          className="w-20 px-2 py-1 bg-white border border-[#E5EEF5] rounded text-center text-xs text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                        />
                        <span className="font-normal text-[11px] text-[#71849A]">min ({p.resolutionMinutes / 60}h)</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-bold text-[#102747]">
                      {p.businessHoursOnly ? 'Operating Hours Only (Mon-Fri)' : '24 × 7 Continuous (All Days)'}
                    </td>
                    <td className="py-3 px-3">
                      <span className={`inline-flex items-center justify-center w-[75px] py-0.5 rounded text-[11px] font-sans font-bold border text-center ${CATEGORY_STYLES.amber.bg} ${CATEGORY_STYLES.amber.text} ${CATEGORY_STYLES.amber.border}`}>
                        At {(p.resolutionMinutes * 0.8) / 60}h
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[#71849A] font-semibold mb-1">Operating Window Start</label>
                <input
                  type="time"
                  value={operatingHoursStart}
                  onChange={(e) => setOperatingHoursStart(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#E5EEF5] rounded-lg text-[#102747] font-sans font-bold text-xs focus:border-[#00B5A4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[#71849A] font-semibold mb-1">Operating Window End</label>
                <input
                  type="time"
                  value={operatingHoursEnd}
                  onChange={(e) => setOperatingHoursEnd(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#E5EEF5] rounded-lg text-[#102747] font-sans font-bold text-xs focus:border-[#00B5A4] focus:outline-none"
                />
              </div>
            </div>

            <div className="p-3 bg-[#F9FBFE] rounded-xl space-y-2 border border-[#E5EEF5]">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-[#102747]">
                <input
                  type="checkbox"
                  checked={excludeHolidays}
                  onChange={(e) => setExcludeHolidays(e.target.checked)}
                  className="rounded text-[#00B5A4] focus:ring-[#00B5A4]"
                />
                <span>Automatically exclude Australian Federal & State Public Holidays</span>
              </label>
              <p className="text-[11px] text-[#71849A] pl-6 font-medium">
                SLA clocks automatically pause outside operating windows for P3 & P4 routine tickets.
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
                <span className="text-[#008F87] font-bold">{atRiskThresholdPct}% of target elapsed</span>
              </div>
              <input
                type="range"
                min="50"
                max="95"
                step="5"
                value={atRiskThresholdPct}
                onChange={(e) => setAtRiskThresholdPct(parseInt(e.target.value))}
                className="w-full accent-[#00B5A4] cursor-pointer"
              />
              <span className="text-[11px] text-[#71849A] mt-1 block font-medium">
                Ops Centre and Dispatch Board highlight work orders in Amber when {atRiskThresholdPct}% of resolution time has elapsed.
              </span>
            </div>

            <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-rose-800 text-[11px] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Breach Protocol (100% Target Overdue)</span>
              </div>
              <p className="leading-relaxed font-medium">
                When 100% SLA duration is reached, the WO status clock turns Red, an urgent push notification is dispatched to the FM Coordinator, and an immutable SLA Breach event is logged to the audit trail.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
