import React, { useEffect, useMemo, useState } from 'react';
import { Truck, ShieldCheck, X } from 'lucide-react';
import { PriorityBadge, STATUS_STYLES } from '../../components/ui/StatusBadge';
import { type WOPriority } from '../../types/fm';
import { problemText } from '../../lib/apiClient';
import { type ApiWorkOrder, fetchPropertyOptions, fetchWorkOrders } from '../../lib/fmApi';
import { type ApiSupplier, fetchSuppliers } from '../../lib/fmRegistersApi';
import { fetchAllPages } from '../../lib/fmPropertiesApi';
import { type ApiTechnician, assignWorkOrder, fetchTechnicians, technicianState } from '../../lib/fmWorkApi';

const LIVE = new Set(['assigned', 'accepted', 'in_progress', 'on_hold']);

/** Work orders not yet given to anyone: still new, with no live assignment. */
export function unassignedOf(wos: ApiWorkOrder[]): ApiWorkOrder[] {
  return wos.filter((w) => w.status === 'new' && !w.assignment);
}

/**
 * Each technician's current job: in progress first, else a live assignment. The work-order list carries only the
 * assignee's name (the id comes with a single work order), so a technician is matched by id when present, else by name.
 */
export function currentJobs(wos: ApiWorkOrder[], techs: Array<{ id: string; name: string }>): Record<string, ApiWorkOrder> {
  const byName = new Map(techs.map((t) => [t.name, t.id]));
  const out: Record<string, ApiWorkOrder> = {};
  for (const w of wos) {
    const tech = w.assignment?.technicianId ?? (w.assignment?.assigneeName ? byName.get(w.assignment.assigneeName) : undefined);
    if (!tech || !LIVE.has(w.status)) continue;
    const cur = out[tech];
    if (!cur || (w.status === 'in_progress' && cur.status !== 'in_progress')) out[tech] = w;
  }
  return out;
}

export const DispatchBoard: React.FC = () => {
  const [technicians, setTechnicians] = useState<ApiTechnician[]>([]);
  const [suppliers, setSuppliers] = useState<ApiSupplier[]>([]);
  const [workOrders, setWorkOrders] = useState<ApiWorkOrder[]>([]);
  const [propertyNames, setPropertyNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [techError, setTechError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedWOForDispatch, setSelectedWOForDispatch] = useState<ApiWorkOrder | null>(null);
  const [dispatchTargetType, setDispatchTargetType] = useState<'technician' | 'contractor'>('technician');
  const [dispatchTargetId, setDispatchTargetId] = useState('');
  const [complianceError, setComplianceError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const load = async () => {
    const [props, wos] = await Promise.all([fetchPropertyOptions().catch(() => []), fetchAllPages((cursor) => fetchWorkOrders({ limit: 100, cursor }), 2000)]);
    setPropertyNames(Object.fromEntries(props.map((p) => [p.id, p.name])));
    setWorkOrders(wos.rows);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await load();
        const [techs, sups] = await Promise.all([
          fetchTechnicians().catch((e) => {
            if (active) setTechError(problemText(e, 'Technicians could not be loaded.'));
            return [] as ApiTechnician[];
          }),
          fetchSuppliers({ limit: 100 })
            .then((r) => r.data)
            .catch(() => [] as ApiSupplier[]),
        ]);
        if (!active) return;
        setTechnicians(techs);
        setSuppliers(sups.filter((s) => s.status === 'active'));
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Work orders could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const unassignedWOs = useMemo(() => unassignedOf(workOrders), [workOrders]);
  const jobs = useMemo(() => currentJobs(workOrders, technicians), [workOrders, technicians]);
  const propertyName = (id: string) => propertyNames[id] ?? 'Property not in your list';

  const openDispatch = (wo: ApiWorkOrder) => {
    setSelectedWOForDispatch(wo);
    setDispatchTargetType('technician');
    setDispatchTargetId(technicians[0]?.id ?? '');
    setComplianceError(null);
  };

  const handleAssign = async () => {
    if (!selectedWOForDispatch || !dispatchTargetId) return;
    setComplianceError(null);
    setAssigning(true);
    try {
      await assignWorkOrder(selectedWOForDispatch.id, dispatchTargetType === 'technician' ? { technicianId: dispatchTargetId } : { supplierId: dispatchTargetId });
      const who = dispatchTargetType === 'technician' ? technicians.find((t) => t.id === dispatchTargetId)?.name : suppliers.find((s) => s.id === dispatchTargetId)?.name;
      setNotice(`${selectedWOForDispatch.number} assigned to ${who ?? 'the selected assignee'}.`);
      setSelectedWOForDispatch(null);
      await load();
      setTechnicians(await fetchTechnicians().catch(() => technicians));
    } catch (e) {
      setComplianceError(problemText(e, 'The work order could not be assigned.'));
    } finally {
      setAssigning(false);
    }
  };

  const selectedContractor = dispatchTargetType === 'contractor' ? suppliers.find((s) => s.id === dispatchTargetId) : undefined;

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-6 max-w-7xl mx-auto font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">Dispatch Board & Resource Timeline</h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">Field workforce allocation, technician workload, and the contractor compliance gate</p>
        </div>
      </div>

      {(loadError || techError) && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError || techError}
        </p>
      )}
      {notice && (
        <p role="status" className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
          {notice}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading work orders and technicians…
        </p>
      )}

      {/* Main Grid: Unassigned Pool on Left, Timeline on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Unassigned Work Orders Queue */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#71849A]">Unassigned Queue ({unassignedWOs.length})</h2>
            <span className="text-[10.5px] text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">Awaiting Dispatch</span>
          </div>

          <div className="space-y-3">
            {!loading && unassignedWOs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#71849A] bg-[#F9FBFE] rounded-xl border border-[#E5EEF5]">All work orders currently allocated!</div>
            ) : (
              unassignedWOs.map((wo) => (
                <div key={wo.id} className="p-4 bg-white rounded-xl border border-[#E5EEF5] space-y-2 shadow-2xs hover:border-[#00B5A4] transition text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-sans font-bold text-[#102747] text-xs">{wo.number}</span>
                    <PriorityBadge priority={wo.priority as WOPriority} />
                  </div>
                  <h3 className="font-semibold text-[#102747]">{propertyName(wo.propertyId)}</h3>
                  <p className="text-[11px] text-[#71849A] line-clamp-2">{wo.description}</p>

                  <div className="pt-2 flex items-center justify-between border-t border-[#F0F5FA]">
                    <span className="font-sans font-normal text-[11px] text-[#71849A]">Trade: {wo.category ?? '—'}</span>
                    <button
                      onClick={() => openDispatch(wo)}
                      className="px-3 py-1 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-md text-xs font-bold shadow-2xs transition"
                    >
                      Assign Job
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Technician workload */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 space-y-5 shadow-2xs">
          <div className="flex items-center justify-between border-b pb-4 border-[#F0F5FA]">
            <h2 className="text-sm font-bold text-[#102747]">Technician Day Schedule & Shift Allocation</h2>
            <div className="flex items-center gap-3 font-sans font-normal text-[11px] text-[#71849A]">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> On Job
              </span>
            </div>
          </div>

          {!loading && technicians.length === 0 && !techError && <p className="text-xs text-[#71849A]">No active technicians in your reach.</p>}

          <div className="space-y-4">
            {technicians.map((tech) => {
              const assignedJob = jobs[tech.id];
              const state = technicianState(tech);
              return (
                <div key={tech.id} className="p-4 rounded-xl border border-[#E5EEF5] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs bg-[#F9FBFE]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F8F6] border border-[#A3EADF] flex items-center justify-center font-bold text-[#008F87] text-sm">
                      {tech.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-bold text-[#102747]">{tech.name}</div>
                      <div className="text-[11px] text-[#71849A] font-medium">
                        {tech.trades.join(', ') || 'No trades set'}
                        {tech.regionName ? ` • ${tech.regionName}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 sm:px-4">
                    {assignedJob ? (
                      <div className="p-2.5 rounded-lg bg-white border border-[#00B5A4]/40 flex items-center justify-between shadow-2xs">
                        <div>
                          <span className="font-sans font-bold text-[#102747] text-xs">{assignedJob.number}</span>
                          <span className="text-[11px] text-[#334B68] block font-medium">
                            {propertyName(assignedJob.propertyId)} — {assignedJob.category ?? '—'}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${STATUS_STYLES.active.bg} ${STATUS_STYLES.active.text} ${STATUS_STYLES.active.border}`}>
                          {assignedJob.status.replace('_', ' ')}
                        </span>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-white border border-[#E5EEF5] text-[#71849A] text-center italic font-medium">Available for dispatch</div>
                    )}
                    <div className="mt-1 text-[10.5px] text-[#71849A]">
                      {tech.workload.openAssignments} open assignment{tech.workload.openAssignments === 1 ? '' : 's'}, {tech.workload.inProgress} in progress
                      {tech.availability.workingMinutes != null ? ` • ${Math.round(tech.availability.bookedMinutes / 60)}h of ${Math.round(tech.availability.workingMinutes / 60)}h booked today` : ' • no calendar'}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    <span
                      className={`inline-flex items-center justify-center w-[95px] py-1 rounded-full text-[10.5px] font-bold border text-center ${state === 'busy'
                        ? `${STATUS_STYLES.warning.bg} ${STATUS_STYLES.warning.text} ${STATUS_STYLES.warning.border}`
                        : state === 'off'
                          ? `${STATUS_STYLES.error.bg} ${STATUS_STYLES.error.text} ${STATUS_STYLES.error.border}`
                          : `${STATUS_STYLES.done.bg} ${STATUS_STYLES.done.text} ${STATUS_STYLES.done.border}`
                        }`}
                    >
                      {state === 'off' ? 'NOT WORKING' : state.toUpperCase()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dispatch Assignment Modal with Compliance Gate */}
      {selectedWOForDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#102747]/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-[#E5EEF5] p-6 space-y-4 animate-in zoom-in-95 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-[#F0F5FA]">
              <h3 className="text-sm font-bold text-[#102747] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#008F87]" />
                <span>Dispatch {selectedWOForDispatch.number}</span>
              </h3>
              <button onClick={() => setSelectedWOForDispatch(null)} className="text-[#71849A] hover:text-[#102747]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-[#F9FBFE] rounded-xl space-y-1 border border-[#E5EEF5]">
              <span className="font-bold text-[#102747]">{propertyName(selectedWOForDispatch.propertyId)}</span>
              <p className="text-[#71849A] text-[11px] font-medium">{selectedWOForDispatch.description}</p>
            </div>

            {/* Target Type Selector */}
            <div className="flex items-center gap-2 bg-[#F4F8FC] border border-[#E5EEF5] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setDispatchTargetType('technician');
                  setDispatchTargetId(technicians[0]?.id ?? '');
                  setComplianceError(null);
                }}
                className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition ${dispatchTargetType === 'technician' ? 'bg-white text-[#102747] border border-[#CBD5E1] shadow-2xs' : 'text-[#71849A] hover:text-[#102747]'}`}
              >
                Internal Technician
              </button>
              <button
                type="button"
                onClick={() => {
                  setDispatchTargetType('contractor');
                  setDispatchTargetId(suppliers[0]?.id ?? '');
                  setComplianceError(null);
                }}
                className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition ${dispatchTargetType === 'contractor' ? 'bg-white text-[#102747] border border-[#CBD5E1] shadow-2xs' : 'text-[#71849A] hover:text-[#102747]'}`}
              >
                External Trade Contractor
              </button>
            </div>

            {/* Select Resource */}
            <div>
              <label htmlFor="dispatch-target" className="block text-[11px] font-semibold text-[#334B68] mb-1">Select Assignee *</label>
              <select
                id="dispatch-target"
                value={dispatchTargetId}
                onChange={(e) => setDispatchTargetId(e.target.value)}
                className="w-full p-2 bg-white border border-[#E5EEF5] rounded-lg text-xs text-[#102747] focus:border-[#00B5A4] focus:outline-none"
              >
                {dispatchTargetType === 'technician'
                  ? technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.trades.join(', ') || 'no trades'} • {technicianState(t).toUpperCase()})
                      </option>
                    ))
                  : suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.trades.join(', ') || 'no trades'} • {s.complianceStatus.replace('_', ' ').toUpperCase()})
                      </option>
                    ))}
              </select>
              {(dispatchTargetType === 'technician' ? technicians : suppliers).length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">No {dispatchTargetType === 'technician' ? 'active technicians' : 'active contractors'} available to you.</p>
              )}
            </div>

            {/* Contractor Compliance Gate Banner (BR-FM-07) */}
            {selectedContractor &&
              (selectedContractor.complianceStatus === 'non_compliant' ? (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-rose-600" />
                    <span>SUPPLIER_NON_COMPLIANT — Dispatch Blocked</span>
                  </div>
                  <p className="font-medium">{selectedContractor.name} is missing required, verified compliance records. Vertex will refuse this assignment.</p>
                </div>
              ) : selectedContractor.complianceStatus === 'expiring' ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>Compliance Warning (Expiring Soon)</span>
                  </div>
                  <p className="font-medium">A required compliance record expires soon.</p>
                </div>
              ) : (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Compliance Gate Passed (Rule BR-FM-07)</span>
                  </div>
                  <p className="font-medium">The contractor’s required compliance records are verified. Vertex checks again when assigning.</p>
                </div>
              ))}

            {complianceError && <div className="p-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold">{complianceError}</div>}

            <div className="pt-3 border-t border-[#F0F5FA] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedWOForDispatch(null)}
                className="px-4 py-2 border border-[#E5EEF5] bg-white hover:bg-[#F4F8FC] rounded-lg text-xs font-semibold text-[#102747]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleAssign()}
                disabled={!dispatchTargetId || assigning}
                className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-2xs"
              >
                {assigning ? 'Assigning…' : 'Confirm Dispatch'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
