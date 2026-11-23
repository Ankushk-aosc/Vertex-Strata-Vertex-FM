import React from 'react';
import { ArrowRight } from 'lucide-react';

export const HeroBanner: React.FC = () => {
  return (
    <div className="relative w-full h-[150px] min-h-[150px] rounded-2xl overflow-hidden bg-gradient-to-r from-[#dcedf9] via-[#e6f1fa] to-[#ebf5fb] border border-slate-200/90 shadow-sm flex items-center justify-between">
      {/* Thin Teal Accent Line on the far left */}
      <div className="absolute left-0 top-0 bottom-0 w-1 bg-teal-500 rounded-l-2xl z-20" />

      {/* Left Content Area with Proper Padding and Spacing */}
      <div className="relative z-10 pl-8 sm:pl-10 md:pl-12 py-5 flex flex-col justify-center max-w-[62%] sm:max-w-[58%]">
        <span className="text-[10.5px] sm:text-[11px] font-bold tracking-[0.14em] text-slate-500 uppercase font-sans">
          WELCOME BACK, ISHIKA!
        </span>

        <h1 className="text-xl sm:text-2xl font-black text-[#0c1833] tracking-tight leading-snug mt-1.5 font-sans">
          Smarter Building Management.
          <br />
          <span className="text-[#0c1833]">A More Connected Community.</span>
        </h1>

        <p className="text-xs sm:text-[12.5px] text-slate-600 font-medium mt-1.5 truncate font-sans">
          Manage. Maintain. Grow — with Vertex.
        </p>

        <div className="mt-3">
          <button
            type="button"
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#0b1428] hover:bg-[#152549] text-white text-xs font-semibold transition-all shadow-sm group"
          >
            <span>View Insights</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>

      {/* Right Side: Building Image (Clean with no date/time/day overlay) */}
      <div className="relative h-full flex-1 flex items-center justify-end overflow-hidden">
        <div className="relative h-full w-full max-w-[580px] flex justify-end">
          {/* Smooth Gradient Overlay to blend building into banner background */}
          <div className="absolute inset-y-0 left-0 w-28 bg-gradient-to-r from-[#e6f1fa] via-[#e6f1fa]/50 to-transparent z-10 pointer-events-none" />

          <img
            src="/assets/hero-building.png"
            alt="Vertex Modern Architecture"
            className="h-full w-auto object-cover object-right select-none pointer-events-none"
            style={{
              maskImage: 'linear-gradient(to right, transparent 0%, black 20%)',
              WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 20%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
