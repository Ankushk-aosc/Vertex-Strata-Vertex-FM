import React from 'react';
import { PhotoCapture } from '../../components/ui/PhotoCapture';
import { QrCode, Building, Plus } from 'lucide-react';

export const FieldAssetCapture: React.FC = () => {
  return (
    <div className="space-y-4 text-xs font-sans">
      <div>
        <h2 className="text-sm font-bold text-[#102747]">Field Asset Capture & Tagging</h2>
        <p className="text-[#71849A] text-[11px] mt-0.5">
          Scan QR barcode or take camera photo with GPS timestamp to register asset
        </p>
      </div>

      <PhotoCapture label="Take High-Resolution Asset Nameplate Photo" />

      <div className="bg-white p-4 rounded-xl border border-[#E5EEF5] shadow-[0_2px_8px_rgba(8,41,74,0.04)] space-y-3">
        <h3 className="font-bold text-[#102747]">Asset Details</h3>

        <div>
          <label className="block text-[#334B68] font-semibold mb-1">Asset Code *</label>
          <input
            type="text"
            placeholder="e.g. AST-PMP-005"
            className="w-full p-2.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] text-[#102747] font-mono focus:outline-hidden focus:ring-1 focus:ring-[#00B5A4]"
          />
        </div>

        <div>
          <label className="block text-[#334B68] font-semibold mb-1">Asset Type *</label>
          <select className="w-full p-2.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] text-[#102747] font-medium focus:outline-hidden focus:ring-1 focus:ring-[#00B5A4] cursor-pointer">
            <option>HVAC</option>
            <option>Lifts</option>
            <option>Plumbing</option>
            <option>Electrical</option>
            <option>Fire Safety</option>
          </select>
        </div>

        <button
          onClick={() => alert('Asset registered in FM register with photo and GPS stamp.')}
          className="w-full py-2.5 bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold rounded-lg transition shadow-xs cursor-pointer"
        >
          Save Asset to Register
        </button>
      </div>
    </div>
  );
};
