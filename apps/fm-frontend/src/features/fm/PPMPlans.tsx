import React, { useCallback, useEffect, useState } from 'react';
import { RRuleBuilder } from '../../components/ui/RRuleBuilder';
import { STATUS_STYLES, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { CalendarDays, Plus, CheckCircle, Clock, Wrench, ShieldCheck, Play, Pause, Filter, Calendar, Info, X, ClipboardList, CalendarRange, Repeat } from 'lucide-react';
import { cn } from '../../lib/utils';
import { problemText } from '../../lib/apiClient';
import { fetchPropertyOptions } from '../../lib/fmApi';
import { tradeLabel } from '../../lib/fmRegistersApi';
import { type ApiPlan, fetchPlanner, fetchPlans, generatePlan, nextDatesByPlan, type Planner52 } from '../../lib/fmPpmApi';
import { type MaintenancePlan } from '../../types/fm';
import { CreatePPMPlanModal } from './modals/CreatePPMPlanModal';
import { AnnualWorkloadHeatmap } from './AnnualWorkloadHeatmap';

const TARGET_TEXT: Record<string, string> = {
  asset: 'One asset',
  asset_type_at_property: 'Asset type at property',
  location: 'Location',
};

export const PPMPlans: React.FC = () => {
  const [apiPlans, setApiPlans] = useState<ApiPlan[]>([]);
  const [planner, setPlanner] = useState<Planner52 | null>(null);
  const [propertyNames, setPropertyNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [plannerError, setPlannerError] = useState<string | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [dispatchedPlanIds, setDispatchedPlanIds] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'plans' | 'planner52' | 'builder'>('plans');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedTradeFilter, setSelectedTradeFilter] = useState<string>('all');
  const [selectedCellOccurrence, setSelectedCellOccurrence] = useState<{
    week: number;
    trade: string;
    plans: MaintenancePlan[];
    hours?: number;
  } | null>(null);
  const [generationToast, setGenerationToast] = useState<string | null>(null);

  const loadPlanner = useCallback(async () => {
    try {
      setPlanner(await fetchPlanner());
      setPlannerError(null);
    } catch (e) {
      setPlannerError(problemText(e, 'The 52-week planner could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [props, list] = await Promise.all([fetchPropertyOptions().catch(() => []), fetchPlans()]);
        if (!active) return;
        setPropertyNames(Object.fromEntries(props.map((p) => [p.id, p.name])));
        setApiPlans(list);
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Maintenance plans could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    void loadPlanner();
    return () => {
      active = false;
    };
  }, [loadPlanner]);

  const nextDates = nextDatesByPlan(planner);
  const plans: MaintenancePlan[] = apiPlans.map((p) => ({
    id: p.id,
    propertyId: p.propertyId,
    propertyName: propertyNames[p.propertyId] ?? 'Property not in your list',
    name: p.name,
    targetAssetType: TARGET_TEXT[p.targetType] ?? p.targetType,
    rrule: p.rrule,
    leadDays: p.leadDays,
    durationHours: Math.round((p.durationMinutes / 60) * 100) / 100,
    trade: p.trade ? tradeLabel(p.trade) : 'No trade set',
    assigneeName: p.defaultAssignee ? 'Default technician set' : 'Unassigned',
    priority: (['P1', 'P2', 'P3', 'P4'].includes(p.priority) ? p.priority : 'P3') as MaintenancePlan['priority'],
    statutory: p.isStatutory,
    next5Dates: (nextDates[p.id] ?? []).slice(0, 5),
    status: p.active ? 'active' : 'paused',
  }));
  const plannedHours = planner ? planner.weeks.reduce((n, w) => n + w.totalMinutes, 0) / 60 : null;
  const tradeChoices = [...new Set(plans.map((p) => p.trade))].sort();

  const handleCreatePlan = (created: ApiPlan) => {
    setApiPlans((prev) => [created, ...prev]);
    setGenerationToast(`Maintenance Plan "${created.name}" saved.`);
    setTimeout(() => setGenerationToast(null), 4000);
    void loadPlanner();
  };

  const handleToggleDispatch = async (plan: MaintenancePlan) => {
    setDispatchingId(plan.id);
    try {
      const r = await generatePlan(plan.id);
      setDispatchedPlanIds((prev) => new Set(prev).add(plan.id));
      setGenerationToast(
        r.workOrdersCreated > 0
          ? `"${plan.name}": ${r.workOrdersCreated} work order${r.workOrdersCreated === 1 ? '' : 's'} created${r.skipped ? `, ${r.skipped} skipped (earlier job still open)` : ''}.`
          : `"${plan.name}": nothing due within its ${plan.leadDays}-day lead time${r.skipped ? ` (${r.skipped} skipped)` : ''}.`,
      );
      void loadPlanner();
    } catch (e) {
      setGenerationToast(problemText(e, 'Work orders could not be generated.'));
    } finally {
      setDispatchingId(null);
      setTimeout(() => setGenerationToast(null), 5000);
    }
  };

  const handleInstantDispatch = (plan: MaintenancePlan) => {
    void handleToggleDispatch(plan);
  };

  const filteredPlans =
    selectedTradeFilter === 'all'
      ? plans
      : plans.filter((p) => p.trade === selectedTradeFilter);

  return (
    <div className="space-y-5">
      {/* Toast Notification */}
      {generationToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#08294A] text-white px-4 py-3 rounded-xl shadow-2xl border border-[#00B5A4] flex items-center gap-3 animate-in fade-in slide-in-from-bottom-3 text-xs">
          <CheckCircle className="w-4 h-4 text-[#27C6B8] shrink-0" />
          <span>{generationToast}</span>
        </div>
      )}

      {/* Top Header Card matching Enterprise SubModuleNav */}
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)] select-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-[#F0F5FA]">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-3.5 bg-[#00B5A4] rounded-full inline-block shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.4)]" />
              <h1 className="text-base sm:text-lg font-black text-[#102747] tracking-tight font-sans">
                Preventative Maintenance & 52-Week Planner
              </h1>
            </div>
            <p className="text-xs text-[#71849A] font-medium mt-0.5 pl-3.5 font-sans leading-normal">
              RFC 5545 RRULE recurring maintenance regimes, advance lead-time dispatch, and 52-week trade workload distribution
            </p>
          </div>

          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold text-xs rounded-lg transition shadow-2xs shrink-0 self-start sm:self-center cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create PPM Plan</span>
          </button>
        </div>

        {/* Horizontal Tabs: Exactly matching enterprise sub-module navigation */}
        <div className="flex items-center gap-2 pt-2.5 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('plans')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer',
              activeTab === 'plans'
                ? 'bg-[#00B5A4] text-white shadow-[0_2px_8px_rgba(0,181,164,0.3)] border border-[#00B5A4]'
                : 'bg-[#F4F8FC] text-[#334B68] hover:bg-[#EAF3F8] hover:text-[#102747] border border-[#E5EEF5] hover:border-[#CBD5E1]'
            )}
          >
            <ClipboardList
              className={cn(
                'w-3.5 h-3.5 shrink-0 transition-colors',
                activeTab === 'plans' ? 'text-white' : 'text-[#00B5A4]'
              )}
            />
            <span>PPM Registry ({plans.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('planner52')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer',
              activeTab === 'planner52'
                ? 'bg-[#00B5A4] text-white shadow-[0_2px_8px_rgba(0,181,164,0.3)] border border-[#00B5A4]'
                : 'bg-[#F4F8FC] text-[#334B68] hover:bg-[#EAF3F8] hover:text-[#102747] border border-[#E5EEF5] hover:border-[#CBD5E1]'
            )}
          >
            <CalendarRange
              className={cn(
                'w-3.5 h-3.5 shrink-0 transition-colors',
                activeTab === 'planner52' ? 'text-white' : 'text-[#00B5A4]'
              )}
            />
            <span>52-Week Heatmap</span>
          </button>

          <button
            onClick={() => setActiveTab('builder')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer',
              activeTab === 'builder'
                ? 'bg-[#00B5A4] text-white shadow-[0_2px_8px_rgba(0,181,164,0.3)] border border-[#00B5A4]'
                : 'bg-[#F4F8FC] text-[#334B68] hover:bg-[#EAF3F8] hover:text-[#102747] border border-[#E5EEF5] hover:border-[#CBD5E1]'
            )}
          >
            <Repeat
              className={cn(
                'w-3.5 h-3.5 shrink-0 transition-colors',
                activeTab === 'builder' ? 'text-white' : 'text-[#00B5A4]'
              )}
            />
            <span>RRULE Visualizer</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Active PPM Plans</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {plans.filter((p) => p.status === 'active').length}
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#E8FAF2] text-[#00A878] flex items-center justify-center">
            <CheckCircle className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Statutory Regimes</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {plans.filter((p) => p.statutory).length}
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EAF3F8] text-[#0D4775] flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold" title="Occurrences in the next 52 weeks x plan duration">Annual Planned Hours</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {plannedHours === null ? '—' : `${plannedHours.toFixed(0)} hrs`}
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#FEF7EC] text-[#D97706] flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl p-3.5 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[13px] text-[#008F87] font-bold">Avg Lead Time</span>
            <p className="text-lg font-bold text-[#102747] mt-0.5">
              {(plans.reduce((acc, p) => acc + p.leadDays, 0) / (plans.length || 1)).toFixed(0)} Days
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#F4F8FC] text-[#00B5A4] flex items-center justify-center">
            <Calendar className="w-4 h-4" />
          </div>
        </div>
      </div>

      {(loadError || plannerError) && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError || plannerError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading maintenance plans…
        </p>
      )}
      {!loading && !loadError && plans.length === 0 && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          No maintenance plans yet. Use Create PPM Plan to add the first one.
        </p>
      )}

      {/* Tab 1: PPM Registry Table */}
      {activeTab === 'plans' && (
        <div className="bg-white rounded-xl border border-[#E5EEF5] shadow-2xs overflow-hidden">
          {/* Filter Bar */}
          <div className="p-3 border-b border-[#F0F5FA] flex flex-wrap items-center justify-between gap-3 text-xs bg-[#F8FAFC]">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-[#71849A]" />
              <span className="font-bold text-[#102747]">Filter Trade:</span>
              <select
                value={selectedTradeFilter}
                onChange={(e) => setSelectedTradeFilter(e.target.value)}
                className="px-2.5 py-1 bg-white border border-[#E5EEF5] rounded-md text-xs font-semibold text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]"
              >
                <option value="all">All Trades</option>
                {tradeChoices.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border-t-2 border-[#CBD5E1]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC] text-[#102747] font-bold text-sm uppercase tracking-wider">
                  <th className="py-2.5 px-4 whitespace-nowrap min-w-[170px]">Plan Name & Regime</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Site / Facility</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Trade / Contractor</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Recurrence (RRULE)</th>
                  <th className="py-2.5 px-3 text-left whitespace-nowrap">Lead Time</th>
                  <th className="py-2.5 px-3 min-w-[110px] leading-tight">
                    <span className="whitespace-nowrap">Next Trigger</span>
                    <br />
                    <span>Date</span>
                  </th>
                  <th className="py-2.5 px-3 text-left whitespace-nowrap">Statutory</th>
                  <th className="py-2.5 px-3 text-left whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-left whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {filteredPlans.map((plan) => (
                  <tr
                    key={plan.id}
                    className="hover:bg-[#F4F8FC] transition"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-[#F4F8FC] border border-[#E5EEF5] flex items-center justify-center text-[#00B5A4] font-bold shrink-0">
                          <Wrench className="w-3.5 h-3.5 text-[#00B5A4]" />
                        </div>
                        <div>
                          <span className="font-sans font-bold text-[#102747] text-xs block">
                            {plan.name}
                          </span>
                          <span className="font-sans font-normal text-[11px] text-[#71849A]">
                            {plan.targetAssetType}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <span className="font-sans font-bold text-[#102747] text-xs block">
                        {plan.propertyName}
                      </span>
                    </td>

                    <td className="py-3 px-3">
                      <span className="font-sans font-bold text-[#102747] text-xs block">
                        {plan.assigneeName || 'Unassigned'}
                      </span>
                      <span className="font-sans font-normal text-[11px] text-[#71849A] block">{plan.trade}</span>
                    </td>

                    <td className="py-3 px-3">
                      <div className="relative group/rrule max-w-[170px]">
                        <span className="font-sans font-bold text-[#102747] text-xs py-0.5 block truncate cursor-default">
                          {plan.rrule}
                        </span>
                        <div className="hidden group-hover/rrule:block absolute left-0 bottom-full mb-1.5 z-50 w-max max-w-xs p-2 bg-[#08294A] text-white text-xs font-normal rounded-lg shadow-xl border border-[#0D3866] pointer-events-none whitespace-normal">
                          {plan.rrule}
                        </div>
                        <span className="font-sans font-normal text-[11px] text-[#71849A] mt-0.5 block">
                          Est: {plan.durationHours} hrs
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-left">
                      <span className={`whitespace-nowrap inline-flex items-center justify-center w-[85px] px-2.5 py-0.5 rounded-md text-[11px] font-bold border text-center ${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.border} ${CATEGORY_STYLES.slate.text}`}>
                        {plan.leadDays} Days
                      </span>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 font-bold text-[#102747] text-xs">
                        <Calendar className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
                        <span>{plan.next5Dates?.[0] || (planner ? 'None in 52 weeks' : '—')}</span>
                      </div>
                      {plan.next5Dates && plan.next5Dates.length > 1 && (
                        <span className="font-sans font-normal text-[11px] text-[#71849A] block">
                          Follow-up: {plan.next5Dates[1]}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-left">
                      {plan.statutory ? (
                        <span className={`inline-flex items-center justify-center gap-1 w-[90px] py-0.5 rounded-full text-[10px] font-bold border text-center ${STATUS_STYLES.error.bg} ${STATUS_STYLES.error.text} ${STATUS_STYLES.error.border}`}>
                          <ShieldCheck className="w-3 h-3" />
                          <span>Statutory</span>
                        </span>
                      ) : (
                        <span className={`inline-flex items-center justify-center w-[90px] py-0.5 rounded-full text-[10px] font-bold border text-center ${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.text} ${CATEGORY_STYLES.slate.border}`}>Routine</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-left">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex items-center justify-center w-[80px] py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border text-center ${plan.status === 'active'
                            ? `${STATUS_STYLES.active.bg} ${STATUS_STYLES.active.text} ${STATUS_STYLES.active.border}`
                            : `${STATUS_STYLES.warning.bg} ${STATUS_STYLES.warning.text} ${STATUS_STYLES.warning.border}`
                            }`}
                        >
                          {plan.status}
                        </span>
                        {dispatchedPlanIds.has(plan.id) && (
                          <span className={`inline-flex items-center justify-center gap-0.5 w-[80px] py-0.5 rounded text-[9.5px] font-bold border text-center ${CATEGORY_STYLES.cyan.bg} ${CATEGORY_STYLES.cyan.text} ${CATEGORY_STYLES.cyan.border}`}>
                            Dispatched
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 text-left">
                      <div className="flex items-center justify-start gap-1.5">
                        <button
                          onClick={() => void handleToggleDispatch(plan)}
                          disabled={dispatchingId === plan.id || plan.status !== 'active'}
                          title="Create the work orders that are due within this plan's lead time"

                          className={`px-2.5 py-1 rounded text-[11px] font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${dispatchedPlanIds.has(plan.id)
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                            : 'bg-[#08294A] hover:bg-[#0D4775] text-[#27C6B8] border border-transparent'
                            }`}
                        >
                          {dispatchedPlanIds.has(plan.id) ? (
                            <>
                              <CheckCircle className="w-3 h-3 text-emerald-600" />
                              <span>Dispatched</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" />
                              <span>Dispatch</span>
                            </>
                          )}
                        </button>
                        <button
                          disabled
                          title="Pausing or resuming a plan is not available yet: the Vertex API has no plan update"
                          className="p-1 text-[#71849A] rounded border border-[#E5EEF5] bg-white shadow-2xs opacity-50 cursor-not-allowed"
                        >
                          {plan.status === 'active' ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Annual Trade Discipline Workload Heatmap Dashboard */}
      {activeTab === 'planner52' && (
        <AnnualWorkloadHeatmap planner={planner} />
      )}

      {/* Tab 3: Interactive RRULE Builder */}
      {activeTab === 'builder' && (
        <div className="space-y-4">
          <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl p-4 text-xs text-sky-800 dark:text-sky-200 flex items-start gap-3">
            <Info className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block">iCalendar RFC 5545 Recurrence Engine</span>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                Configure recurrences using daily, weekly, monthly, or statutory intervals. Vertex FM evaluates recurrence intervals against property operating calendars and dispatches work orders automatically in accordance with lead-time days.
              </p>
            </div>
          </div>

          <RRuleBuilder />
        </div>
      )}

      {/* Selected Occurrence Detail Modal */}
      {selectedCellOccurrence && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-[#00B5A4]" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Week {selectedCellOccurrence.week} Occurrence
                  </h3>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {selectedCellOccurrence.trade}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedCellOccurrence(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg space-y-1.5 border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                  Regime Details
                </span>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  {selectedCellOccurrence.plans[0]?.name || 'Standard Preventative Maintenance'}
                </p>
                <div className="flex items-center justify-between text-slate-500 text-[11px] pt-1">
                  <span>Assigned Contractor:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCellOccurrence.plans[0]?.assigneeName || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>Estimated Duration:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCellOccurrence.hours ? `${selectedCellOccurrence.hours} Hours` : `${selectedCellOccurrence.plans[0]?.durationHours ?? '—'} Hours`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>Lead-time Notice:</span>
                  <span className="font-semibold text-[#008F87]">
                    {selectedCellOccurrence.plans[0]?.leadDays ?? '—'} Days Prior
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setSelectedCellOccurrence(null)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800"
                >
                  Close
                </button>
                <button
                  onClick={() => {
                    const first = selectedCellOccurrence.plans[0];
                    if (first) handleInstantDispatch(first);
                    setSelectedCellOccurrence(null);
                  }}
                  className="px-3 py-1.5 bg-[#00B5A4] hover:bg-[#009e8f] text-[#08294A] font-bold text-xs rounded-lg transition"
                >
                  Generate Work Order Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create PPM Plan Modal */}
      <CreatePPMPlanModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreatePlan}
      />
    </div>
  );
};
