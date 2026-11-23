import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { SLAClock } from '../../components/ui/SLAClock';
import { PhotoCapture } from '../../components/ui/PhotoCapture';
import { mockWorkOrders } from '../../lib/mockData';
import { ArrowLeft, CheckSquare, Clock, ShieldCheck, DollarSign } from 'lucide-react';
import { formatCurrency } from '../../lib/utils';

export const WorkOrderDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const wo = mockWorkOrders.find((w) => w.id === id) || mockWorkOrders[0];

  const [checklist, setChecklist] = useState(wo.checklist || []);
  const [timeSpentMinutes, setTimeSpentMinutes] = useState(90);
  const [status, setStatus] = useState(wo.status);

  const toggleCheck = (itemIdx: number) => {
    const updated = [...checklist];
    updated[itemIdx].checked = !updated[itemIdx].checked;
    setChecklist(updated);
  };

  const handleCompleteWO = () => {
    setStatus('completed');
    alert('Work Order completed with photo and time audit evidence!');
  };

  return (
    <div className="space-y-4">
      <button
        onClick={() => navigate('/app/fm/work-orders')}
        className="inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline font-semibold"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Work Orders List
      </button>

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
          { label: 'Created', value: wo.createdDate.split('T')[0] },
        ]}
        primaryActions={
          <button
            onClick={handleCompleteWO}
            className="px-4 py-2 bg-emerald-600 text-white rounded text-xs font-semibold hover:bg-emerald-700 shadow-sm transition"
          >
            Complete & Submit Evidence
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Scope & Mandatory Checklist */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Work Description & Scope
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {wo.description}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-emerald-600" />
              <span>Completion Safety Checklist</span>
            </h3>

            <div className="space-y-2 text-xs">
              {checklist.map((item, idx) => (
                <label
                  key={item.id}
                  className="flex items-center gap-2 p-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggleCheck(idx)}
                    className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                  />
                  <span className={item.checked ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Field Photo Capture & Time Tracking */}
        <div className="space-y-4">
          <PhotoCapture label="Field Proof of Completion Photo" />

          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-600" />
              <span>Time Entries & Cost Tracking</span>
            </h3>

            <div className="text-xs space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Total Minutes Logged:</span>
                <span className="font-mono font-bold">{timeSpentMinutes} mins (1.5 hrs)</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Labor Charge Rate:</span>
                <span className="font-mono">$110.00 / hr</span>
              </div>
              <div className="flex justify-between items-center border-t pt-2 border-slate-100 dark:border-slate-800 font-bold">
                <span>Calculated Labor Cost:</span>
                <span className="font-mono text-emerald-600">$165.00</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
