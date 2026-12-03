import React, { useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { CreateAssetModal } from '../fm/modals/CreateAssetModal';
import { type ApiAsset } from '../../lib/fmRegistersApi';
import { useCan } from '../../lib/myPermissions';

/**
 * Field asset capture: registers an asset in the FM register (POST /fm/assets, fm.asset.manage). Nameplate photos are
 * not offered: the field app has no document upload yet.
 */
export const FieldAssetCapture: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('fm.asset.manage');
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<ApiAsset[]>([]);

  return (
    <div className="space-y-4 text-xs font-sans">
      <div>
        <h2 className="text-sm font-bold text-[#102747]">Field Asset Capture</h2>
        <p className="text-[#71849A] text-[11px] mt-0.5">Register plant you find on site in the asset register</p>
      </div>

      {loaded && !allowed && (
        <p role="status" className="p-4 rounded-xl bg-white border border-[#E5EEF5] text-[#4A6585]">
          You do not have permission to register assets (fm.asset.manage). Ask your FM coordinator to add it.
        </p>
      )}

      {allowed && (
        <button type="button" onClick={() => setOpen(true)} className="w-full py-2.5 bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold rounded-lg transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5">
          <Plus className="w-4 h-4" /> Register an asset
        </button>
      )}

      {created.length > 0 && (
        <div className="bg-white p-4 rounded-xl border border-[#E5EEF5] space-y-2">
          <h3 className="font-bold text-[#102747]">Registered this session</h3>
          {created.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-[#334B68]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span className="font-mono font-bold">{a.code}</span> {a.name}
            </div>
          ))}
        </div>
      )}

      <CreateAssetModal isOpen={open} onClose={() => setOpen(false)} onSubmit={(a) => setCreated((prev) => [a, ...prev])} />
    </div>
  );
};
