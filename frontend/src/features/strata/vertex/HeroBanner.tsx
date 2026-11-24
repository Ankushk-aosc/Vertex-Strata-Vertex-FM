import React from 'react';
import { ArrowRight, CalendarDays } from 'lucide-react';

export const HeroBanner: React.FC = () => {
  return (
    <div className="relative w-full h-[148px] min-h-[148px] rounded-xl overflow-hidden bg-gradient-to-r from-[#EAF3F8] via-[#F4F8FC] to-[#FFFFFF] border border-[#E2E8F0] shadow-soft-sm flex items-center justify-between">
      {/* Thin Teal Accent Line on the far left */}
      <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#00B5A4] rounded-l-xl z-20" />

      {/* Left Content Area with Proper Padding and Spacing */}
      <div className="relative z-10 pl-6 sm:pl-8 md:pl-10 py-4 flex flex-col justify-center max-w-[62%] sm:max-w-[58%]">
        <span className="text-[11px] font-bold tracking-[0.14em] text-[#71849A] uppercase font-sans">
          WELCOME BACK, ISHIKA!
        </span>

        <h1 className="text-xl sm:text-[22px] font-extrabold text-[#102747] tracking-tight leading-snug mt-1 font-sans">
          Smarter Building Management.
          <br />
          <span className="text-[#0D4775]">A More Connected Community.</span>
        </h1>

        <p className="text-xs sm:text-[12.5px] text-[#334B68] font-medium mt-1 truncate font-sans">
          Manage. Maintain. Grow — with Vertex.
        </p>

        <div className="mt-2.5">
          <button
            type="button"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[#08294A] hover:bg-[#0D4775] text-white text-xs font-semibold transition-all shadow-soft-sm group"
          >
            <span>View Insights</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform text-[#00B5A4]" />
          </button>
        </div>
      </div>

      {/* Right Side: Building Image + Date Indicator */}
      <div className="relative h-full flex-1 flex items-center justify-end overflow-hidden">
        {/* Date Selector Badge */}
        <div className="absolute top-3.5 right-4 z-20 hidden sm:flex items-center gap-1.5 px-3 py-1 bg-white/95 backdrop-blur-sm border border-[#E2E8F0] rounded-md shadow-soft-sm text-[11px] font-medium text-[#102747]">
          <CalendarDays className="w-3.5 h-3.5 text-[#00B5A4]" />
          <span>Mon, 24 Nov 2025</span>
        </div>

        <div className="relative h-full w-full max-w-[540px] flex justify-end">
          {/* Smooth Gradient Overlay to blend building into banner background */}
          <div className="absolute inset-y-0 left-0 w-28 bg-gradient-to-r from-[#F4F8FC] via-[#F4F8FC]/60 to-transparent z-10 pointer-events-none" />

          <img
            src="/assets/hero-building.png"
            alt="Vertex Modern Architecture"
            className="h-full w-auto object-cover object-right select-none pointer-events-none"
            style={{
              maskImage: 'linear-gradient(to right, transparent 0%, black 18%)',
              WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 18%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
