import React, { useState } from 'react';
import { ShieldCheck, AlertTriangle, CheckCircle2, XCircle, FileText, Plus, Camera, ArrowRight, Building2 } from 'lucide-react';
import { mockProperties } from '../../lib/mockData';

interface InspectionItem {
  id: string;
  category: string;
  title: string;
  result: 'pass' | 'fail' | 'na' | 'pending';
  notes: string;
}

interface StatutoryAudit {
  id: string;
  propertyId: string;
  propertyName: string;
  auditTitle: string;
  standardCode: string;
  dueDate: string;
  inspectorName: string;
  status: 'scheduled' | 'in_progress' | 'passed' | 'rectification_required';
  items: InspectionItem[];
}

export const InspectionsRegister: React.FC = () => {
  const [selectedPropertyId, setSelectedPropertyId] = useState(mockProperties[0]?.id || '');
  const [audits, setAudits] = useState<StatutoryAudit[]>([
    {
      id: 'insp-01',
      propertyId: 'prop-01',
      propertyName: 'The Pacific Heights Complex',
      auditTitle: 'Annual Fire Safety Statement (AFSS) Statutory Audit',
      standardCode: 'AS 1851-2012',
      dueDate: '2026-12-15',
      inspectorName: 'Sydney Fire Audits Pty Ltd (Certifier #8812)',
      status: 'in_progress',
      items: [
        { id: 'i-1', category: 'Alarms', title: 'Smoke & thermal detectors functional test', result: 'pass', notes: 'All 48 detectors tested OK.' },
        { id: 'i-2', category: 'Egress', title: 'Fire exit doors auto-release & self-closing latch', result: 'pass', notes: 'Stairwell A and B latches operational.' },
        { id: 'i-3', category: 'Lighting', title: 'Emergency exit signs 90-minute battery discharge', result: 'fail', notes: 'Level 2 west exit sign battery discharged in 42 mins.' },
        { id: 'i-4', category: 'Hydrants', title: 'Fire hydrant booster assembly static pressure', result: 'pass', notes: 'Hydrostatic pressure verified at 1,400 kPa.' },
        { id: 'i-5', category: 'Extinguishers', title: 'CO2 and Dry Chemical pressure gauges in date', result: 'pass', notes: 'Tagged and inspected.' },
      ],
    },
    {
      id: 'insp-02',
      propertyId: 'prop-01',
      propertyName: 'The Pacific Heights Complex',
      auditTitle: 'Lift Periodic Safety Inspection & Governor Test',
      standardCode: 'AS 1735.1',
      dueDate: '2026-11-28',
      inspectorName: 'KONE Elevators Certifier',
      status: 'scheduled',
      items: [
        { id: 'i-6', category: 'Overspeed', title: 'Car safety gear dynamic drop test', result: 'pending', notes: '' },
        { id: 'i-7', category: 'Interlocks', title: 'Landing door electro-mechanical lock circuits', result: 'pending', notes: '' },
        { id: 'i-8', category: 'Communication', title: 'Emergency intercom to 24/7 rescue monitoring', result: 'pending', notes: '' },
      ],
    },
    {
      id: 'insp-03',
      propertyId: 'prop-03',
      propertyName: 'Harbourview Tower',
      auditTitle: 'Cooling Tower Legionella Water Quality Audit',
      standardCode: 'Public Health Act 2010',
      dueDate: '2026-11-30',
      inspectorName: 'SafeWater Laboratory Services',
      status: 'passed',
      items: [
        { id: 'i-9', category: 'Biocides', title: 'Automatic chlorine dosing system concentration', result: 'pass', notes: 'Residual 2.2 ppm compliant.' },
        { id: 'i-10', category: 'Drift', title: 'Drift eliminators inspection for scale or biofilm', result: 'pass', notes: 'Clean, no biofouling.' },
      ],
    },
  ]);

  const [activeAuditId, setActiveAuditId] = useState(audits[0].id);

  const activeAudit = audits.find((a) => a.id === activeAuditId) || audits[0];

  const handleToggleItemResult = (itemId: string, newResult: 'pass' | 'fail' | 'na') => {
    setAudits((prev) =>
      prev.map((audit) => {
        if (audit.id !== activeAudit.id) return audit;
        const updatedItems = audit.items.map((it) => (it.id === itemId ? { ...it, result: newResult } : it));
        const hasFail = updatedItems.some((it) => it.result === 'fail');
        return {
          ...audit,
          items: updatedItems,
          status: hasFail ? 'rectification_required' : 'passed',
        };
      })
    );
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Statutory Compliance & Inspections Directory
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Mandatory annual fire safety statements (AFSS), lift compliance, cooling towers, and safety audits
          </p>
        </div>

        <button
          onClick={() => alert('New statutory audit schedule dialog')}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Statutory Audit</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Side: Audits List */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#71849A]">
              Scheduled Statutory Audits ({audits.length})
            </h2>
          </div>

          <div className="space-y-3">
            {audits.map((audit) => {
              const isSelected = audit.id === activeAudit.id;
              const hasFailure = audit.items.some((i) => i.result === 'fail');
              return (
                <div
                  key={audit.id}
                  onClick={() => setActiveAuditId(audit.id)}
                  className={`p-4 rounded-xl border transition cursor-pointer flex flex-col justify-between ${isSelected
                    ? 'border-[#00B5A4] bg-[#E6F8F6]/30 shadow-2xs ring-2 ring-[#00B5A4]/30'
                    : 'border-[#E5EEF5] bg-white hover:border-[#CBD5E1] hover:bg-[#F4F8FC]'
                    }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-sans text-xs font-bold text-[#102747] px-2 py-0.5 rounded bg-[#F4F8FC] border border-[#E5EEF5]">
                        {audit.standardCode}
                      </span>
                      <h3 className="text-xs font-bold text-[#102747] mt-1.5 leading-snug">
                        {audit.auditTitle}
                      </h3>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#71849A] mt-1 font-medium">
                        <Building2 className="w-3.5 h-3.5 text-[#00B5A4]" />
                        <span>{audit.propertyName}</span>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${hasFailure
                        ? 'bg-[#FDF0EE] text-[#E65B51] border border-[#FAC7C3]'
                        : audit.status === 'passed'
                          ? 'bg-[#E8FAF2] text-[#00A878] border border-[#B6F0D8]'
                          : 'bg-[#FEF7EC] text-[#D97706] border border-[#FDE68A]'
                        }`}
                    >
                      {hasFailure ? 'RECTIFICATION NEEDED' : audit.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#F0F5FA] flex items-center justify-between text-[11px] text-[#71849A]">
                    <span>Due: <strong className="text-[#102747]">{audit.dueDate}</strong></span>
                    <span className="font-semibold text-[#008F87]">{audit.items.filter((i) => i.result === 'pass').length} / {audit.items.length} Checked</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Inspection Items Checklist */}
        <div className="lg:col-span-7 bg-[#F9FBFE] rounded-xl border border-[#E5EEF5] p-5 space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3 border-[#E5EEF5]">
            <div>
              <span className="text-[10.5px] font-bold text-[#008F87] uppercase tracking-wide">
                Active Audit Execution Checklist
              </span>
              <h2 className="text-sm font-bold text-[#102747] mt-0.5">
                {activeAudit.auditTitle}
              </h2>
              <p className="font-sans font-normal text-[11px] text-[#71849A] mt-0.5">
                Certifier: {activeAudit.inspectorName}
              </p>
            </div>

            {activeAudit.items.some((i) => i.result === 'fail') && (
              <button
                onClick={() => alert(`Created reactive work order to rectify failed items in ${activeAudit.auditTitle}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#E65B51] hover:bg-[#d4483e] text-white rounded-lg text-xs font-bold shadow-2xs transition shrink-0 cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Raise Rectification WO</span>
              </button>
            )}
          </div>

          {/* Checklist Items */}
          <div className="space-y-2.5">
            {activeAudit.items.map((item, idx) => (
              <div
                key={item.id}
                className={`p-3 rounded-lg border transition ${item.result === 'fail'
                  ? 'border-[#FAC7C3] bg-[#FDF0EE]/60'
                  : item.result === 'pass'
                    ? 'border-[#B6F0D8] bg-[#E8FAF2]/50'
                    : 'border-[#E5EEF5] bg-white'
                  }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#F4F8FC] border border-[#E5EEF5] text-[#334B68]">
                        {item.category}
                      </span>
                      <span className="text-xs font-bold text-[#102747]">
                        {idx + 1}. {item.title}
                      </span>
                    </div>
                    {item.notes && (
                      <p className="font-sans font-normal text-[11px] text-[#71849A] pl-1">{item.notes}</p>
                    )}
                  </div>

                  {/* Tri-state buttons: Pass, Fail, N/A */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleItemResult(item.id, 'pass')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${item.result === 'pass'
                        ? 'bg-[#00A878] text-white shadow-2xs'
                        : 'bg-white border border-[#E5EEF5] text-[#334B68] hover:bg-[#E8FAF2] hover:text-[#00A878]'
                        }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Pass</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleItemResult(item.id, 'fail')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${item.result === 'fail'
                        ? 'bg-[#E65B51] text-white shadow-2xs'
                        : 'bg-white border border-[#E5EEF5] text-[#334B68] hover:bg-[#FDF0EE] hover:text-[#E65B51]'
                        }`}
                    >
                      <XCircle className="w-3 h-3" />
                      <span>Fail</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleItemResult(item.id, 'na')}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${item.result === 'na'
                        ? 'bg-[#08294A] text-white shadow-2xs'
                        : 'bg-white border border-[#E5EEF5] text-[#71849A] hover:bg-[#F4F8FC]'
                        }`}
                    >
                      N/A
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-between text-xs">
            <span className="font-sans font-normal text-[11px] text-[#71849A]">
              Status: {activeAudit.items.every((i) => i.result !== 'pending') ? 'Audit Complete' : 'In Progress'}
            </span>
            <button
              onClick={() => alert(`Certifying ${activeAudit.auditTitle} and signing digital statement`)}
              className="px-4 py-2 bg-[#102747] hover:bg-[#08294A] border border-[#102747] text-white rounded-lg text-xs font-bold shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Certify & Sign Audit Statement</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
