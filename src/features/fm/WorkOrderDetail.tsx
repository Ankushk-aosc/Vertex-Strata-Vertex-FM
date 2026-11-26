import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { SLAClock } from '../../components/ui/SLAClock';
import { mockWorkOrders } from '../../lib/mockData';
import { WOStatus } from '../../types/fm';
import { formatCurrency } from '../../lib/utils';
import {
  ArrowLeft,
  CheckSquare,
  ShieldCheck,
  DollarSign,
  AlertTriangle,
  Play,
  Pause,
  CheckCircle2,
  Lock,
  Camera,
  Plus,
} from 'lucide-react';

export const WorkOrderDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const wo = mockWorkOrders.find((w) => w.id === id) || mockWorkOrders[0];

  const [status, setStatus] = useState<WOStatus>(wo.status);
  const [checklist, setChecklist] = useState(
    wo.checklist || [
      { id: 'c1', label: 'Safety lock-out tag-out applied', checked: true },
      { id: 'c2', label: 'Diagnostic run & component isolation', checked: true },
      { id: 'c3', label: 'Verify normal operation under full load', checked: false },
    ]
  );
  const [laborHours, setLaborHours] = useState(3.5);
  const [laborRateDollars] = useState(120); // $120/hr
  const [materialsCostDollars, setMaterialsCostDollars] = useState(480);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdReason, setHoldReason] = useState('Awaiting replacement parts from manufacturer');
  const [variationModalOpen, setVariationModalOpen] = useState(false);
  const [variationAmount, setVariationAmount] = useState('650');

  const totalCostDollars = laborHours * laborRateDollars + materialsCostDollars;
  const nteDollars = wo.nteAmountCents / 100;
  const isOverNTE = totalCostDollars > nteDollars;

  const toggleCheck = (idx: number) => {
    const updated = [...checklist];
    updated[idx].checked = !updated[idx].checked;
    setChecklist(updated);
  };

  const handleStatusChange = (newStatus: WOStatus) => {
    setStatus(newStatus);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans">
      <button
        onClick={() => navigate('/app/fm/work-orders')}
        className="inline-flex items-center gap-1.5 text-xs text-[#008F87] hover:underline font-bold"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Work Orders List
      </button>

      {/* 360 Header */}
      <EntityHeader
        title={`${wo.number}: ${wo.assetName || wo.category}`}
        subtitle={`${wo.propertyName} • Priority ${wo.priority}`}
        status={status}
        keyFacts={[
          {
            label: 'SLA Countdown',
            value: (
              <SLAClock
                dueIsoString={wo.slaDue}
                slaPercentUsed={wo.slaPercentUsed}
                slaState={wo.slaState}
              />
            ),
          },
          { label: 'Not-to-Exceed (NTE)', value: formatCurrency(wo.nteAmountCents) },
          { label: 'Assignee', value: `${wo.assigneeName} (${wo.assigneeType})` },
          { label: 'Created Date', value: wo.createdDate.split('T')[0] },
        ]}
      />

      {/* State Machine Transition Action Bar */}
      <div className="p-4 bg-white rounded-xl border border-[#E5EEF5] shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#334B68]">Lifecycle Action:</span>
          <span className="px-2.5 py-0.5 rounded-full font-mono font-bold bg-[#F4F8FC] border border-[#E5EEF5] text-[#102747] uppercase text-[11px]">
            State: {status}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {status === 'open' && (
            <button
              onClick={() => handleStatusChange('dispatched')}
              className="px-3.5 py-1.5 bg-[#00B5A4] text-white rounded-lg font-bold shadow-2xs hover:bg-[#008F87] transition"
            >
              Dispatch to Assignee
            </button>
          )}

          {status === 'dispatched' && (
            <button
              onClick={() => handleStatusChange('in_progress')}
              className="px-3.5 py-1.5 bg-emerald-600 text-white rounded-lg font-bold shadow-2xs hover:bg-emerald-700 transition flex items-center gap-1"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Check-in & Start Job</span>
            </button>
          )}

          {status === 'in_progress' && (
            <>
              <button
                onClick={() => setHoldModalOpen(true)}
                className="px-3 py-1.5 bg-amber-500 text-white rounded-lg font-bold hover:bg-amber-600 transition flex items-center gap-1 shadow-2xs"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Put On Hold</span>
              </button>
              <button
                onClick={() => setVariationModalOpen(true)}
                className="px-3 py-1.5 border border-[#E5EEF5] bg-white text-[#102747] rounded-lg font-bold hover:bg-[#F4F8FC] transition"
              >
                Request NTE Variation
              </button>
              <button
                onClick={() => handleStatusChange('completed')}
                className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg font-bold shadow-2xs hover:bg-emerald-700 transition flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Complete Job</span>
              </button>
            </>
          )}

          {status === 'on_hold' && (
            <button
              onClick={() => handleStatusChange('in_progress')}
              className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg font-bold shadow-2xs hover:bg-emerald-700 transition"
            >
              Resume SLA & Job
            </button>
          )}

          {status === 'completed' && (
            <button
              onClick={() => handleStatusChange('verified')}
              className="px-4 py-1.5 bg-[#00B5A4] text-white rounded-lg font-bold shadow-2xs hover:bg-[#008F87] transition flex items-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Coordinator Sign-off & Verify</span>
            </button>
          )}

          {status === 'verified' && (
            <button
              onClick={() => handleStatusChange('closed')}
              className="px-4 py-1.5 bg-[#102747] text-white rounded-lg font-bold shadow-2xs hover:bg-[#08294A] transition flex items-center gap-1"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Close Work Order</span>
            </button>
          )}

          {status === 'closed' && (
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#F4F8FC] border border-[#E5EEF5] text-[#334B68]">
              ✔ ARCHIVED & CLOSED
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Scope & Safety Checklist */}
        <div className="lg:col-span-7 space-y-5">
          {/* Scope Card */}
          <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-3 shadow-2xs text-xs">
            <h3 className="text-sm font-bold text-[#102747]">
              Work Description & Fault Scope
            </h3>
            <p className="text-[#334B68] leading-relaxed text-xs font-medium">
              {wo.description}
            </p>
          </div>

          {/* Safety Checklist Card */}
          <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-3 shadow-2xs text-xs">
            <div className="flex items-center justify-between border-b pb-3 border-[#F0F5FA]">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#008F87]" />
                <h3 className="text-sm font-bold text-[#102747]">
                  Mandatory Execution Checklist
                </h3>
              </div>
              <span className="text-[11px] text-[#71849A] font-mono font-medium">
                {checklist.filter((c) => c.checked).length} of {checklist.length} Completed
              </span>
            </div>

            <div className="space-y-2">
              {checklist.map((item, idx) => (
                <label
                  key={item.id}
                  className="flex items-center gap-3 p-3 rounded-xl border border-[#E5EEF5] bg-white hover:bg-[#F4F8FC] cursor-pointer transition"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggleCheck(idx)}
                    className="rounded text-[#00B5A4] focus:ring-[#00B5A4] w-4 h-4 cursor-pointer"
                  />
                  <span
                    className={
                      item.checked
                        ? 'line-through text-[#71849A]'
                        : 'text-[#102747] font-semibold'
                    }
                  >
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Photo Evidence Gallery */}
          <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-3 shadow-2xs text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#102747] flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#008F87]" />
                <span>Photo Evidence & Completion Audit</span>
              </h3>
              <button
                onClick={() => alert('Camera photo capture simulation')}
                className="px-3 py-1.5 bg-[#E6F8F6] text-[#008F87] border border-[#A3EADF] rounded-lg text-xs font-bold hover:bg-[#d0f3ef] transition flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              <div className="h-24 rounded-xl border border-[#E5EEF5] bg-[#F9FBFE] flex flex-col items-center justify-center text-[#71849A] text-[10px] space-y-1">
                <Camera className="w-5 h-5 text-[#71849A]" />
                <span className="font-medium">Pre-work Inspection</span>
              </div>
              <div className="h-24 rounded-xl border border-[#E5EEF5] bg-[#F9FBFE] flex flex-col items-center justify-center text-[#008F87] text-[10px] space-y-1">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span className="font-semibold">Post-rectification</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Costs Accumulation & NTE Tracker */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 space-y-4 shadow-2xs text-xs">
            <div className="flex items-center justify-between border-b pb-3 border-[#F0F5FA]">
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-[#102747]">
                  Cost Accumulation & NTE Cap
                </h3>
              </div>
              <span className="font-mono text-xs text-[#71849A]">
                NTE: <strong className="text-[#102747]">${nteDollars.toLocaleString()}</strong>
              </span>
            </div>

            {/* Cost Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-[#102747]">Incurred Spend: ${totalCostDollars.toLocaleString()}</span>
                <span className={isOverNTE ? 'text-rose-600 font-bold' : 'text-[#71849A]'}>
                  {Math.round((totalCostDollars / nteDollars) * 100)}% of Limit
                </span>
              </div>
              <div className="w-full h-3 bg-[#F0F5FA] rounded-full overflow-hidden border border-[#E5EEF5]">
                <div
                  className={`h-full transition-all duration-300 ${isOverNTE ? 'bg-rose-500' : 'bg-[#00B5A4]'
                    }`}
                  style={{ width: `${Math.min(100, (totalCostDollars / nteDollars) * 100)}%` }}
                />
              </div>
              {isOverNTE && (
                <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Cost exceeds NTE! Client approval required before continuing.</span>
                </div>
              )}
            </div>

            {/* Line Item Inputs */}
            <div className="space-y-3 pt-2">
              <div className="p-3 bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-[#334B68]">
                    Technician Labor Time
                  </span>
                  <span className="font-mono font-bold text-[#102747]">
                    ${(laborHours * laborRateDollars).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={laborHours}
                    onChange={(e) => setLaborHours(parseFloat(e.target.value || '0'))}
                    className="w-20 px-2 py-1 bg-white border border-[#E5EEF5] rounded text-center text-xs font-mono text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                  />
                  <span className="text-[#71849A] font-medium">hours @ ${laborRateDollars}/hr</span>
                </div>
              </div>

              <div className="p-3 bg-[#F9FBFE] border border-[#E5EEF5] rounded-xl space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-[#334B68]">
                    Material & Parts Incurred
                  </span>
                  <span className="font-mono font-bold text-[#102747]">
                    ${materialsCostDollars.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#71849A] font-bold">$</span>
                  <input
                    type="number"
                    step="10"
                    min="0"
                    value={materialsCostDollars}
                    onChange={(e) => setMaterialsCostDollars(parseFloat(e.target.value || '0'))}
                    className="w-24 px-2 py-1 bg-white border border-[#E5EEF5] rounded text-xs font-mono text-[#102747] font-bold focus:border-[#00B5A4] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Put On Hold Modal */}
      {holdModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#102747]/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#E5EEF5] p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#102747]">
              Put Work Order On Hold
            </h3>
            <p className="text-xs text-[#71849A] font-medium">
              SLA countdown will pause automatically until resumed. Select hold justification:
            </p>
            <select
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              className="w-full p-2 bg-white border border-[#E5EEF5] rounded-lg text-xs text-[#102747] focus:border-[#00B5A4] focus:outline-none"
            >
              <option value="Awaiting parts from supplier">Awaiting replacement parts from supplier</option>
              <option value="Awaiting building access window">Awaiting client site access window</option>
              <option value="Awaiting variation client approval">Awaiting client approval for variation</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setHoldModalOpen(false)}
                className="px-3.5 py-1.5 border border-[#E5EEF5] hover:bg-[#F4F8FC] rounded-lg text-xs font-semibold text-[#102747]"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  handleStatusChange('on_hold');
                  setHoldModalOpen(false);
                }}
                className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold shadow-2xs"
              >
                Confirm Hold
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Variation Request Modal */}
      {variationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#102747]/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#E5EEF5] p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#102747]">
              Submit NTE Variation Request
            </h3>
            <p className="text-xs text-[#71849A] font-medium">
              Current NTE: <strong className="text-[#102747]">${nteDollars}</strong>. Enter proposed variation amount:
            </p>
            <div className="relative">
              <span className="absolute left-3 top-2 text-[#71849A] font-bold">$</span>
              <input
                type="number"
                value={variationAmount}
                onChange={(e) => setVariationAmount(e.target.value)}
                className="w-full pl-7 pr-3 py-2 bg-white border border-[#E5EEF5] rounded-lg text-xs font-mono font-bold text-[#102747] focus:border-[#00B5A4] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setVariationModalOpen(false)}
                className="px-3.5 py-1.5 border border-[#E5EEF5] hover:bg-[#F4F8FC] rounded-lg text-xs font-semibold text-[#102747]"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  alert(`Variation request for $${variationAmount} submitted to Client Manager for approval.`);
                  setVariationModalOpen(false);
                }}
                className="px-4 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs"
              >
                Submit Variation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
