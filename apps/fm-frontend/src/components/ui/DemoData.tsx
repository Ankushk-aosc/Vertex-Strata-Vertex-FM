import React from 'react';
import { AlertTriangle } from 'lucide-react';

/** Marks a panel whose figures are sample data, not from the Vertex API (FIX-10). */
export const DemoDataTag: React.FC = () => (
  <span
    className="ml-1 inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-300 px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-amber-950"
    title="Sample figures for the demo. Not your portfolio's data."
  >
    <AlertTriangle className="h-3 w-3" aria-hidden />
    Demo data
  </span>
);

/** Page-level notice that some or all of a screen shows sample data (FIX-10). */
export const DemoDataBanner: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div role="note" className="flex items-start gap-2.5 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
    <div>
      <strong className="font-black uppercase tracking-wide">Demo data. </strong>
      {children}
    </div>
  </div>
);
