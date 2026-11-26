import React, { useState } from 'react';
import {
  Wrench,
  Clock,
  AlertTriangle,
  FileCheck,
  ArrowRight,
  ShieldAlert,
  ChevronRight,
  Building,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { mockWorkOrders } from '../../../lib/mockData';
import { StatusBadge, PriorityBadge, PRIORITY_STYLES } from '../../../components/ui/StatusBadge';

type OverviewTab = 'recent_wo' | 'upcoming_ppm' | 'critical_issues' | 'approvals';

export const OperationalOverview: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<OverviewTab>('recent_wo');
  const [showFullTitles, setShowFullTitles] = useState<boolean>(false);

  const recentWOs = mockWorkOrders.slice(0, 5);

  const upcomingMaintenance = [
    {
      id: 'PPM-001',
      title: 'Quarterly Chiller Inspection & Fluid Test',
      property: 'Riverside Residences',
      due: 'Tomorrow, 09:00 AM',
      trade: 'HVAC',
      status: 'scheduled',
    },
    {
      id: 'PPM-002',
      title: '6-Month Lift Safety Sensor Calibration',
      property: 'Tower 4 - Commercial',
      due: 'Wed, 26 Nov',
      trade: 'Lifts & Escalators',
      status: 'scheduled',
    },
    {
      id: 'PPM-003',
      title: 'Annual Fire Damper Airflow Validation',
      property: 'Southgate Complex',
      due: 'Fri, 28 Nov',
      trade: 'Fire Safety',
      status: 'pending_contractor',
    },
  ];

  const criticalIssues = [
    {
      id: 'ISS-881',
      title: 'Chiller 02 Low Refrigerant Pressure Alert',
      property: 'Riverside Residences - Plant Room B',
      severity: 'Critical (P1)',
      impact: 'Core cooling degraded 40%',
      time: '24 mins ago',
    },
    {
      id: 'ISS-879',
      title: 'Elevator B Main Hoist Safety Circuit Trip',
      property: 'Tower 4 - Commercial',
      severity: 'P1 Emergency',
      impact: 'Cab stopped at Floor 14 (No occupants)',
      time: '1 hour ago',
    },
  ];

  const pendingApprovals = [
    {
      id: 'APP-102',
      woNumber: 'WO-2024-0012',
      title: 'Emergency Chiller Compressor Coil Replacement',
      vendor: 'Apex Air & Mechanical',
      amount: '$8,450.00',
      nteLimit: '$5,000.00',
      reason: 'Exceeds standard NTE threshold by $3,450',
    },
    {
      id: 'APP-098',
      woNumber: 'WO-2024-0008',
      title: 'Main Ingress Gate Hydraulic Ram Overhaul',
      vendor: 'Sydney Gate Automation',
      amount: '$6,200.00',
      nteLimit: '$4,500.00',
      reason: 'Overhaul exceeds preventative quote',
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] shadow-[0_1px_3px_rgba(8,41,74,0.03)] overflow-hidden">
      {/* Header with Segmented Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 sm:px-5 py-3 border-b border-[#F0F5FA] gap-3">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-4 bg-[#00B5A4] rounded-full inline-block shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.4)]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight font-sans">
            Operational Overview
          </h2>
        </div>

        {/* Segmented Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
          <button
            onClick={() => setActiveTab('recent_wo')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer border ${activeTab === 'recent_wo'
              ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] shadow-2xs'
              : 'bg-transparent text-[#4A6585] border-transparent hover:text-[#008F87] hover:bg-[#F4F8FC]'
              }`}
          >
            Recent Work Orders ({recentWOs.length})
          </button>

          <button
            onClick={() => setActiveTab('upcoming_ppm')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer border ${activeTab === 'upcoming_ppm'
              ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] shadow-2xs'
              : 'bg-transparent text-[#4A6585] border-transparent hover:text-[#008F87] hover:bg-[#F4F8FC]'
              }`}
          >
            Upcoming Maintenance ({upcomingMaintenance.length})
          </button>

          <button
            onClick={() => setActiveTab('critical_issues')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${activeTab === 'critical_issues'
              ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] shadow-2xs'
              : 'bg-transparent text-[#4A6585] border-transparent hover:text-[#008F87] hover:bg-[#F4F8FC]'
              }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#E65B51]" />
            <span>Critical Issues ({criticalIssues.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('approvals')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 cursor-pointer border ${activeTab === 'approvals'
              ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] shadow-2xs'
              : 'bg-transparent text-[#4A6585] border-transparent hover:text-[#008F87] hover:bg-[#F4F8FC]'
              }`}
          >
            Pending Approvals ({pendingApprovals.length})
          </button>
        </div>
      </div>

      {/* Content Body Based on Selected Operational Tab */}
      <div className="p-4 sm:p-5">
        {/* TAB 1: RECENT WORK ORDERS */}
        {activeTab === 'recent_wo' && (
          <div className="space-y-2.5">
            {/* Table Toolbar & Title View Options */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
              <div className="flex items-center gap-2 text-xs text-[#71849A]">
                <span className="font-semibold text-[#102747]">Recent Dispatches</span>
              </div>

              {/* Title View Mode Toggle Option */}
              <button
                type="button"
                onClick={() => setShowFullTitles((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-lg border transition shadow-2xs self-start sm:self-auto ${showFullTitles
                  ? 'bg-[#E6F8F6] border-[#00B5A4] text-[#008F87]'
                  : 'bg-[#F4F8FC] border-[#D8E8F5] text-[#102747] hover:bg-white hover:border-[#CBD5E1]'
                  }`}
                title={showFullTitles ? 'Switch to compact 1-line view' : 'Show complete unwrapped titles for all rows'}
              >
                {showFullTitles ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-[#00B5A4]" />
                    <span>Compact Titles</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#00B5A4]" />
                    <span>Show Full Titles</span>
                  </>
                )}
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#F0F5FA] border-t-2 border-t-[#CBD5E1]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E5EEF5] text-sm uppercase font-bold text-[#102747] tracking-wider bg-[#F8FAFC]">
                    <th className="py-2.5 pl-3 pr-4 font-bold text-[#102747] whitespace-nowrap">WO Number</th>
                    <th className="py-2.5 px-4 font-bold text-[#102747] min-w-[280px]">Title / Work Description</th>
                    <th className="py-2.5 px-4 font-bold text-[#102747] min-w-[190px]">Property Site</th>
                    <th className="py-2.5 px-4 font-bold text-[#102747] whitespace-nowrap">Priority</th>
                    <th className="py-2.5 px-4 font-bold text-[#102747] whitespace-nowrap">Trade</th>
                    <th className="py-2.5 px-4 font-bold text-[#102747] whitespace-nowrap">Status</th>
                    <th className="py-2.5 pl-4 pr-3 font-bold text-[#102747] text-left whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F5FA]">
                  {recentWOs.map((wo, idx) => (
                    <tr
                      key={wo.id}
                      onClick={() => navigate(`/app/fm/work-orders/${wo.id}`)}
                      className="hover:bg-[#F4F8FC] cursor-pointer transition-colors group"
                    >
                      {/* WO # */}
                      <td className="py-3 pl-3 pr-4 font-sans font-bold text-[#102747] text-xs whitespace-nowrap">
                        {wo.number}
                      </td>

                      {/* Title: with Custom Hover Tooltip + Option to Show Full Title */}
                      <td className="py-3 px-4">
                        <div className="relative group/title inline-block w-full max-w-[340px] xl:max-w-[440px]">
                          <span
                            className={`block font-bold text-[#102747] text-xs group-hover/title:text-[#008F87] transition-colors cursor-default ${showFullTitles
                              ? 'whitespace-normal leading-relaxed'
                              : 'truncate'
                              }`}
                          >
                            {wo.description}
                          </span>

                          {/* Hover Tooltip Card (custom styled, no native title duplicate) */}
                          {!showFullTitles && (
                            <div
                              className={`absolute left-0 ${idx >= 3 ? 'bottom-full mb-2.5' : 'top-full mt-2.5'
                                } hidden group-hover/title:flex flex-col z-50 min-w-[280px] max-w-[420px] p-3 bg-[#08294A] text-white rounded-lg shadow-xl border border-[#0D3866] pointer-events-none transition-all duration-150`}
                            >
                              <div className="flex items-center justify-between text-[10.5px] font-mono text-[#27C6B8] mb-1 pb-1 border-b border-[#1A456F]">
                                <span className="font-bold">{wo.number}</span>
                                <span className="text-[#8EB0D0]">{wo.category}</span>
                              </div>
                              <p className="text-xs text-white leading-relaxed font-normal whitespace-normal">
                                {wo.description}
                              </p>
                              {/* Directional arrow */}
                              <div
                                className={`absolute left-6 w-0 h-0 border-x-4 border-x-transparent ${idx >= 3
                                  ? 'top-full border-t-4 border-t-[#08294A]'
                                  : 'bottom-full border-b-4 border-b-[#08294A]'
                                  }`}
                              />
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Property: Distinct Site Pill Badge */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5 w-[220px] px-3 py-1 rounded-md bg-[#F4F8FC] border border-[#E5EEF5] font-sans font-bold text-[#102747] text-xs shadow-2xs group-hover:bg-white group-hover:border-[#CBD5E1] transition text-center">
                          <Building className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
                          <span className="truncate" title={wo.propertyName}>{wo.propertyName}</span>
                        </div>
                      </td>

                      {/* Priority */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PriorityBadge priority={wo.priority} />
                      </td>

                      {/* Trade */}
                      <td className="py-3 px-4 text-xs font-bold text-[#102747] whitespace-nowrap">
                        {wo.category}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={wo.status} />
                      </td>

                      {/* Action */}
                      <td className="py-3 pl-4 pr-3 text-left whitespace-nowrap">
                        <button className="text-xs font-bold text-[#00B5A4] group-hover:text-[#008F87] inline-flex items-center gap-1 transition">
                          <span>View</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => navigate('/app/fm/work-orders')}
                className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
              >
                <span>View All Work Orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: UPCOMING MAINTENANCE */}
        {activeTab === 'upcoming_ppm' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {upcomingMaintenance.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-[#E5EEF5] bg-[#F4F8FC] flex flex-col justify-between hover:border-[#00B5A4]/50 transition"
                >
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#71849A] mb-1">
                      <span className="font-sans font-bold text-[#102747] text-xs">{item.id}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#334B68]">
                        {item.trade}
                      </span>
                    </div>
                    <h3 className="text-xs font-bold text-[#102747] leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-[11px] text-[#4A6585] mt-1 flex items-center gap-1.5 font-medium">
                      <Building className="w-3.5 h-3.5 text-[#00B5A4] shrink-0" />
                      <span>{item.property}</span>
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-[#E5EEF5] flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1 text-[#0D4775] font-semibold">
                      <Clock className="w-3.5 h-3.5 text-[#00B5A4]" />
                      <span>{item.due}</span>
                    </span>
                    <span className="text-[#00A878] font-bold">Confirmed</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => navigate('/app/fm/planner')}
                className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
              >
                <span>Open 52-Week PPM Schedule</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: CRITICAL ISSUES */}
        {activeTab === 'critical_issues' && (
          <div className="space-y-3">
            {criticalIssues.map((issue) => (
              <div
                key={issue.id}
                className="p-3.5 rounded-lg border border-[#FAC7C3] bg-[#FDF0EE]/50 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-white rounded-lg border border-[#FAC7C3] text-[#E65B51] shrink-0 mt-0.5">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-[#E65B51]">
                        {issue.id}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${PRIORITY_STYLES.high.bg} ${PRIORITY_STYLES.high.text} ${PRIORITY_STYLES.high.border}`}>
                        {issue.severity}
                      </span>
                      <span className="text-[11px] text-[#71849A]">
                        {issue.time}
                      </span>
                    </div>
                    <h3 className="text-xs font-bold text-[#102747] mt-1">
                      {issue.title}
                    </h3>
                    <p className="text-[11px] text-[#334B68] mt-0.5">
                      <span className="font-semibold">Site:</span> {issue.property} ·{' '}
                      <span className="font-semibold text-[#E65B51]">Impact:</span> {issue.impact}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => navigate('/app/fm/work-orders')}
                  className="px-3 py-1.5 bg-white border border-[#CBD5E1] hover:border-[#E65B51] text-[#102747] text-xs font-bold rounded-lg shrink-0 shadow-2xs transition"
                >
                  Dispatch Tech
                </button>
              </div>
            ))}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => navigate('/app/fm/requests')}
                className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
              >
                <span>View Triage Emergency Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: PENDING APPROVALS */}
        {activeTab === 'approvals' && (
          <div className="space-y-3">
            {pendingApprovals.map((app) => (
              <div
                key={app.id}
                className="p-3.5 rounded-lg border border-[#FDE68A] bg-[#FEF7EC]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-white rounded-lg border border-[#FDE68A] text-[#D97706] shrink-0 mt-0.5">
                    <FileCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-sans font-bold text-xs text-[#102747]">
                        {app.woNumber}
                      </span>
                      <span className="text-[11px] text-[#71849A]">
                        Contractor: <span className="font-semibold text-[#102747]">{app.vendor}</span>
                      </span>
                    </div>
                    <h3 className="text-xs font-bold text-[#102747] mt-0.5">
                      {app.title}
                    </h3>
                    <p className="text-[11px] text-[#D97706] font-medium mt-0.5">
                      {app.reason} (Limit: {app.nteLimit})
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                  <div className="text-right">
                    <div className="text-sm font-black text-[#102747] font-mono">
                      {app.amount}
                    </div>
                    <div className="text-[10px] text-[#71849A]">Quote Value</div>
                  </div>

                  <button
                    onClick={() => navigate('/app/common/approvals')}
                    className="px-3 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white text-xs font-bold rounded-lg shadow-2xs transition"
                  >
                    Review & Authorize
                  </button>
                </div>
              </div>
            ))}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => navigate('/app/common/approvals')}
                className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
              >
                <span>Open Approvals & NTE Register</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
