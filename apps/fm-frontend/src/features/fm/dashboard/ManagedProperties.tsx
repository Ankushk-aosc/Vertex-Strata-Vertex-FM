import React from 'react';
import { Building2, ArrowRight, MapPin } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTenant } from '../../../contexts/TenantContext';

export const ManagedProperties: React.FC = () => {
  const navigate = useNavigate();
  const { properties, tenantMetrics } = useTenant();
  const primary = properties[0];

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col justify-between h-full min-h-[220px]">
      {/* Header: Your Buildings + View All */}
      <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA] mb-3">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#00B5A4]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight font-sans">
            Your Buildings
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/fm/properties')}
          className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Property Item */}
      <div className="flex items-center gap-4 bg-transparent p-1 my-auto">
        {/* Building Thumbnail */}
        <div className="w-20 h-20 sm:w-24 sm:h-20 rounded-lg overflow-hidden shrink-0 border border-[#E5EEF5] shadow-2xs bg-slate-50">
          <img
            src="/assets/building-thumb.png"
            alt="Riverside Residences"
            className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
          />
        </div>

        {/* Property Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[#102747] truncate font-sans">
              {primary?.name || 'Riverside Residences'}
            </h3>
            <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-[#E8FAF2] text-[#00A878] border border-[#B6F0D8]">
              Healthy
            </span>
          </div>

          <div className="flex items-center gap-1 text-[#71849A] text-xs mt-1">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-[#71849A]" />
            <span className="truncate">{primary?.address || '125 Riverside Drive, Sydney NSW'}</span>
          </div>

          {/* Stats with Vertical Dividers */}
          <div className="flex items-center gap-5 mt-2.5 pt-2 border-t border-[#F0F5FA]">
            <div>
              <div className="text-sm sm:text-base font-black text-[#102747] leading-none font-sans">
                {primary?.totalAssets ?? 24}
              </div>
              <div className="text-[10.5px] font-semibold text-[#71849A] mt-1 font-sans">
                Assets
              </div>
            </div>

            <div className="h-5 w-px bg-[#E5EEF5]" />

            <div>
              <div className="text-sm sm:text-base font-black text-[#102747] leading-none font-sans">
                {tenantMetrics.featuredOccupancy}
              </div>
              <div className="text-[10.5px] font-semibold text-[#71849A] mt-1 font-sans">
                Occupancy
              </div>
            </div>

            <div className="h-5 w-px bg-[#E5EEF5]" />

            <div>
              <div className="text-sm sm:text-base font-black text-[#102747] leading-none font-sans">
                {primary?.activeWOs ?? 3}
              </div>
              <div className="text-[10.5px] font-semibold text-[#71849A] mt-1 font-sans">
                Active WOs
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
