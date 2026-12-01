import React, { useState } from 'react';
import { Truck, ShieldCheck, X } from 'lucide-react';
import { mockWorkOrders, mockTechnicians, mockSuppliers } from '../../lib/mockData';
import { type WorkOrder } from '../../types/fm';
import { PriorityBadge, STATUS_STYLES } from '../../components/ui/StatusBadge';

export const DispatchBoard: React.FC = () => {
  const [technicians] = useState(mockTechnicians);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>(mockWorkOrders);
  const [selectedWOForDispatch, setSelectedWOForDispatch] = useState<WorkOrder | null>(null);
  const [dispatchTargetType, setDispatchTargetType] = useState<'technician' | 'contractor'>('technician');
  const [dispatchTargetId, setDispatchTargetId] = useState(technicians[0]?.id || '');
  const [complianceError, setComplianceError] = useState<string | null>(null);

  const unassignedWOs = workOrders.filter((w) => w.status === 'open');

  const handleAssign = () => {
    if (!selectedWOForDispatch) return;
    setComplianceError(null);

    if (dispatchTargetType === 'contractor') {
      const contractor = mockSuppliers.find((s) => s.id === dispatchTargetId);
      if (contractor?.complianceStatus === 'non_compliant') {
        setComplianceError(
          `SUPPLIER_NON_COMPLIANT: ${contractor.name} cannot be dispatched — mandatory compliance/insurance expired or unverified.`
        );
        return;
      }
      if (contractor?.complianceStatus === 'warning') {
        const proceed = confirm(
          `WARNING: ${contractor.name} has compliance insurance expiring soon! Proceed with assignment under caution?`
        );
        if (!proceed) return;
      }
    }

    let assigneeName = '';
    if (dispatchTargetType === 'technician') {
      const tech = technicians.find((t) => t.id === dispatchTargetId);
      assigneeName = tech ? tech.name : 'Staff Tech';
    } else {
      const sup = mockSuppliers.find((s) => s.id === dispatchTargetId);
      assigneeName = sup ? sup.name : 'Contractor';
    }

    setWorkOrders(
      workOrders.map((w) =>
        w.id === selectedWOForDispatch.id
          ? {
            ...w,
            status: 'dispatched',
            assigneeType: dispatchTargetType,
            assigneeId: dispatchTargetId,
            assigneeName,
          }
          : w
      )
    );

    setSelectedWOForDispatch(null);
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-6 max-w-7xl mx-auto font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Dispatch Board & Resource Timeline
          </h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            Field workforce allocation, technician day planner, and automated contractor compliance gate
          </p>
        </div>
      </div>

      {/* Main Grid: Unassigned Pool on Left, Timeline on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Unassigned Work Orders Queue */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#71849A]">
              Unassigned Queue ({unassignedWOs.length})
            </h2>
            <span className="text-[10.5px] text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              Awaiting Dispatch
            </span>
          </div>

          <div className="space-y-3">
            {unassignedWOs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#71849A] bg-[#F9FBFE] rounded-xl border border-[#E5EEF5]">
                All work orders currently allocated!
              </div>
            ) : (
              unassignedWOs.map((wo) => (
                <div
                  key={wo.id}
                  className="p-4 bg-white rounded-xl border border-[#E5EEF5] space-y-2 shadow-2xs hover:border-[#00B5A4] transition text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-sans font-bold text-[#102747] text-xs">{wo.number}</span>
                    <PriorityBadge priority={wo.priority} />
                  </div>
                  <h3 className="font-semibold text-[#102747]">{wo.propertyName}</h3>
                  <p className="text-[11px] text-[#71849A] line-clamp-2">{wo.description}</p>

                  <div className="pt-2 flex items-center justify-between border-t border-[#F0F5FA]">
                    <span className="font-sans font-normal text-[11px] text-[#71849A]">Trade: {wo.category}</span>
                    <button
                      onClick={() => setSelectedWOForDispatch(wo)}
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

        {/* Technician Timeline Gantt */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 space-y-5 shadow-2xs">
          <div className="flex items-center justify-between border-b pb-4 border-[#F0F5FA]">
            <h2 className="text-sm font-bold text-[#102747]">
              Technician Day Schedule & Shift Allocation
            </h2>
            <div className="flex items-center gap-3 font-sans font-normal text-[11px] text-[#71849A]">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> On Job
              </span>
            </div>
          </div>

          <div className="space-y-4">
            {technicians.map((tech) => {
              const assignedJob = workOrders.find((w) => w.assigneeId === tech.id || w.id === tech.activeWOId);
              return (
                <div
                  key={tech.id}
                  className="p-4 rounded-xl border border-[#E5EEF5] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs bg-[#F9FBFE]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F8F6] border border-[#A3EADF] flex items-center justify-center font-bold text-[#008F87] text-sm">
                      {tech.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-bold text-[#102747]">{tech.name}</div>
                      <div className="text-[11px] text-[#71849A] font-medium">{tech.trade}</div>
                    </div>
                  </div>

                  <div className="flex-1 sm:px-4">
                    {assignedJob ? (
                      <div className="p-2.5 rounded-lg bg-white border border-[#00B5A4]/40 flex items-center justify-between shadow-2xs">
                        <div>
                          <span className="font-sans font-bold text-[#102747] text-xs">{assignedJob.number}</span>
                          <span className="text-[11px] text-[#334B68] block font-medium">{assignedJob.propertyName} — {assignedJob.category}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${STATUS_STYLES.active.bg} ${STATUS_STYLES.active.text} ${STATUS_STYLES.active.border}`}>
                          IN PROGRESS
                        </span>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-white border border-[#E5EEF5] text-[#71849A] text-center italic font-medium">
                        Available for dispatch
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    <span
                      className={`inline-flex items-center justify-center w-[95px] py-1 rounded-full text-[10.5px] font-bold border text-center ${tech.status === 'busy'
                        ? `${STATUS_STYLES.warning.bg} ${STATUS_STYLES.warning.text} ${STATUS_STYLES.warning.border}`
                        : `${STATUS_STYLES.done.bg} ${STATUS_STYLES.done.text} ${STATUS_STYLES.done.border}`
                        }`}
                    >
                      {tech.status.toUpperCase()}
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
              <span className="font-bold text-[#102747]">{selectedWOForDispatch.propertyName}</span>
              <p className="text-[#71849A] text-[11px] font-medium">{selectedWOForDispatch.description}</p>
            </div>

            {/* Target Type Selector */}
            <div className="flex items-center gap-2 bg-[#F4F8FC] border border-[#E5EEF5] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setDispatchTargetType('technician');
                  setDispatchTargetId(technicians[0]?.id || '');
                }}
                className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition ${dispatchTargetType === 'technician' ? 'bg-white text-[#102747] border border-[#CBD5E1] shadow-2xs' : 'text-[#71849A] hover:text-[#102747]'
                  }`}
              >
                Internal Technician
              </button>
              <button
                type="button"
                onClick={() => {
                  setDispatchTargetType('contractor');
                  setDispatchTargetId(mockSuppliers[0]?.id || '');
                }}
                className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition ${dispatchTargetType === 'contractor' ? 'bg-white text-[#102747] border border-[#CBD5E1] shadow-2xs' : 'text-[#71849A] hover:text-[#102747]'
                  }`}
              >
                External Trade Contractor
              </button>
            </div>

            {/* Select Resource */}
            <div>
              <label className="block text-[11px] font-semibold text-[#334B68] mb-1">
                Select Assignee *
              </label>
              {dispatchTargetType === 'technician' ? (
                <select
                  value={dispatchTargetId}
                  onChange={(e) => setDispatchTargetId(e.target.value)}
                  className="w-full p-2 bg-white border border-[#E5EEF5] rounded-lg text-xs text-[#102747] focus:border-[#00B5A4] focus:outline-none"
                >
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.trade} • {t.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={dispatchTargetId}
                  onChange={(e) => setDispatchTargetId(e.target.value)}
                  className="w-full p-2 bg-white border border-[#E5EEF5] rounded-lg text-xs text-[#102747] focus:border-[#00B5A4] focus:outline-none"
                >
                  {mockSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.trades.join(', ')} • {s.complianceStatus.toUpperCase()})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Contractor Compliance Gate Banner (BR-FM-07) */}
            {dispatchTargetType === 'contractor' && (() => {
              const selectedContractor = mockSuppliers.find((s) => s.id === dispatchTargetId);
              if (selectedContractor?.complianceStatus === 'non_compliant') {
                return (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-rose-600" />
                      <span>SUPPLIER_NON_COMPLIANT — Dispatch Blocked</span>
                    </div>
                    <p className="font-medium">
                      {selectedContractor.name} has expired or unverified compliance records and cannot be assigned.
                    </p>
                  </div>
                );
              }
              if (selectedContractor?.complianceStatus === 'warning') {
                return (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-600" />
                      <span>Compliance Warning (Expiring Soon)</span>
                    </div>
                    <p className="font-medium">Insurance or license expires shortly. Supervisor override required.</p>
                  </div>
                );
              }
              return (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Compliance Gate Passed (Rule BR-FM-07)</span>
                  </div>
                  <p className="font-medium">Public Liability Insurance ($20M) verified. SafeWork licensing active.</p>
                </div>
              );
            })()}

            {complianceError && (
              <div className="p-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold">
                {complianceError}
              </div>
            )}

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
                onClick={handleAssign}
                className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs"
              >
                Confirm Dispatch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
