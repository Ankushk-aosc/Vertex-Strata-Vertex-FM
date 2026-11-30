import React from 'react';
import { Plus, Wrench } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTenant } from '../../../contexts/TenantContext';

interface HeroBannerProps {
  onOpenCreateWO?: () => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({ onOpenCreateWO: _onOpenCreateWO }) => {
  const navigate = useNavigate();
  const { tenant } = useTenant();

  return (
    <div className="relative w-full h-[155px] min-h-[155px] rounded-xl overflow-hidden border border-[#D5E5F2] shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex items-center justify-between bg-[#F4F8FC]">
      {/* Background Image: User provided clear banner image */}
      <img
        src="/assets/user-hero-banner.jpg"
        alt="Vertex Architecture"
        className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none select-none"
      />

      {/* Subtle white-to-transparent gradient fade on left to ensure crisp typography */}
      <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/45 to-transparent pointer-events-none" />

      {/* Left Content Area: Welcome message with vertical teal accent line */}
      <div className="relative z-10 pl-5 sm:pl-7 py-3 flex flex-col justify-center max-w-[68%] sm:max-w-[60%]">
        <div className="flex items-stretch gap-2.5">
          {/* Vertical Teal Line */}
          <div className="w-[3px] bg-[#00B5A4] rounded-full shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.3)]" />

          {/* Title and Welcome */}
          <div className="flex flex-col">
            <span className="text-[10.5px] font-bold tracking-[0.12em] text-[#08294A] uppercase font-sans">
              WELCOME BACK, ISHIKA! • {tenant.name}
            </span>

            <h1 className="text-lg sm:text-[21px] font-black text-[#08294A] tracking-tight leading-[1.2] mt-0.5 font-sans">
              Smarter Building Management.
              <br />
              <span className="text-[#08294A]">A More Connected Community.</span>
            </h1>
          </div>
        </div>

        {/* Subtitle Aligned with Text */}
        <p className="text-xs text-[#334B68] font-medium mt-1.5 pl-[14px] truncate font-sans">
          Manage. Maintain. Grow — with Vertex.
        </p>

        {/* Relevant Dashboard Actions inside Header */}
        <div className="flex items-center gap-2 mt-2 pl-[14px]">
          <button
            onClick={() => navigate('/app/fm/work-orders')}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#00B5A4] hover:bg-[#008F87] text-white text-[11px] font-bold rounded-lg shadow-2xs transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Work Order</span>
          </button>

          <button
            onClick={() => navigate('/app/fm/requests')}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/90 hover:bg-white text-[#102747] border border-[#CBD5E1] text-[11px] font-bold rounded-lg shadow-2xs transition"
          >
            <Wrench className="w-3 h-3 text-[#00B5A4]" />
            <span>Triage Queue</span>
          </button>
        </div>
      </div>
    </div>
  );
};
