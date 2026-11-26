import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PhotoCapture } from '../../components/ui/PhotoCapture';
import { mockWorkOrders } from '../../lib/mockData';
import { CheckCircle2, ArrowLeft, Clock, ShieldCheck } from 'lucide-react';

export const FieldJobExecution: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const wo = mockWorkOrders.find((w) => w.id === id) || mockWorkOrders[0];

  const [checkedItems, setCheckedItems] = useState([true, false]);
  const [complete, setComplete] = useState(false);

  const handleFinish = () => {
    setComplete(true);
    alert('Job completed and saved to offline queue. Syncing to server.');
  };

  return (
    <div className="space-y-4 font-sans">
      <button
        onClick={() => navigate('/field')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1493B8] hover:text-[#0D4775] transition cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Today's List
      </button>

      <div className="bg-white p-4 rounded-xl border border-[#E5EEF5] shadow-[0_2px_8px_rgba(8,41,74,0.04)] space-y-2 text-xs">
        <div className="flex justify-between items-center">
          <span className="font-bold text-[#102747] text-base">{wo.number}</span>
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
            {wo.priority}
          </span>
        </div>
        <div className="text-[#334B68] font-semibold">{wo.description}</div>
        <div className="text-[#71849A] text-[11px] font-medium">{wo.propertyName}</div>
      </div>

      {/* Safety Checklist */}
      <div className="bg-white p-4 rounded-xl border border-[#E5EEF5] shadow-[0_2px_8px_rgba(8,41,74,0.04)] space-y-3 text-xs">
        <h3 className="font-bold text-[#102747]">Technician Checklist</h3>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={checkedItems[0]}
            onChange={(e) => setCheckedItems([e.target.checked, checkedItems[1]])}
            className="rounded accent-[#00B5A4] w-4 h-4 cursor-pointer"
          />
          <span className="text-[#334B68] font-medium">Safety lock-out applied</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={checkedItems[1]}
            onChange={(e) => setCheckedItems([checkedItems[0], e.target.checked])}
            className="rounded accent-[#00B5A4] w-4 h-4 cursor-pointer"
          />
          <span className="text-[#334B68] font-medium">Diagnostic run completed & logged</span>
        </label>
      </div>

      {/* Photo Capture with GPS */}
      <PhotoCapture label="Snap Completion Proof Photo" />

      <button
        onClick={handleFinish}
        className="w-full py-3 bg-[#00B5A4] hover:bg-[#008F87] active:bg-[#006B65] text-white font-bold rounded-xl text-xs shadow-md hover:shadow-lg transition cursor-pointer"
      >
        {complete ? 'Job Completed ✔' : 'Complete Job & Submit Evidence'}
      </button>
    </div>
  );
};
