import React from 'react';
import { Plus, Wrench } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSignedInUser } from '../../../lib/useSignedInUser';

/** Dashboard header: greets the signed-in user (GET /me) with their organisation; buttons are navigation only. */
export const HeroBanner: React.FC = () => {
  const navigate = useNavigate();
  const me = useSignedInUser();
  const firstName = me?.name?.split(/\s+/)[0];

  return (
    <div className="relative w-full h-[155px] min-h-[155px] rounded-xl overflow-hidden border border-[#D5E5F2] shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex items-center justify-between bg-[#F4F8FC]">
      <img src="/assets/user-hero-banner.jpg" alt="" className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none select-none" />
      <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/45 to-transparent pointer-events-none" />
      <div className="relative z-10 pl-5 sm:pl-7 py-3 flex flex-col justify-center max-w-[68%] sm:max-w-[60%]">
        <div className="flex items-stretch gap-2.5">
          <div className="w-[3px] bg-[#00B5A4] rounded-full shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.3)]" />
          <div className="flex flex-col">
            <span className="text-[10.5px] font-bold tracking-[0.12em] text-[#08294A] uppercase font-sans">
              {firstName ? `Welcome back, ${firstName}!` : 'Welcome back!'}
              {me?.tenantName ? ` • ${me.tenantName}` : ''}
            </span>
            <h1 className="text-lg sm:text-[21px] font-black text-[#08294A] tracking-tight leading-[1.2] mt-0.5 font-sans">
              Smarter Building Management.
              <br />
              <span className="text-[#08294A]">A More Connected Community.</span>
            </h1>
          </div>
        </div>
        <p className="text-xs text-[#334B68] font-medium mt-1.5 pl-[14px] truncate font-sans">Manage. Maintain. Grow — with Vertex.</p>
        <div className="flex items-center gap-2 mt-2 pl-[14px]">
          <button onClick={() => navigate('/app/fm/work-orders')} className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#00B5A4] hover:bg-[#008F87] text-white text-[11px] font-bold rounded-lg shadow-2xs transition">
            <Plus className="w-3.5 h-3.5" />
            <span>New Work Order</span>
          </button>
          <button onClick={() => navigate('/app/fm/ops-centre')} className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/90 hover:bg-white text-[#102747] border border-[#CBD5E1] text-[11px] font-bold rounded-lg shadow-2xs transition">
            <Wrench className="w-3 h-3 text-[#00B5A4]" />
            <span>Ops Centre</span>
          </button>
        </div>
      </div>
    </div>
  );
};
