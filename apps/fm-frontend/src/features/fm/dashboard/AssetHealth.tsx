import React from 'react';
import { BarChart2, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { goodConditionPct, type FmDashboardData } from '../../../lib/fmDashboardApi';

const SEGMENTS = [
  { key: 'good', label: 'Good (1-2)', colour: '#008F87' },
  { key: 'fair', label: 'Fair (3)', colour: '#68E0D6' },
  { key: 'poor', label: 'Poor (4-5)', colour: '#E65B51' },
] as const;

/** FE-06: asset condition split from GET /fm/dashboard (condition ratings on the asset register). */
export const AssetHealth: React.FC<{ data: FmDashboardData | null }> = ({ data }) => {
  const navigate = useNavigate();
  const c = data?.assetCondition ?? null;
  const rated = c ? c.good + c.fair + c.poor : 0;
  const pct = goodConditionPct(c);
  const circumference = 2 * Math.PI * 40;
  let offset = 0;

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col justify-between h-full min-h-[250px]">
      <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-[#00B5A4]" />
          <h2 className="text-sm font-bold text-[#102747] tracking-tight font-sans">Asset Condition</h2>
        </div>
        <button onClick={() => navigate('/app/fm/assets')} className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition">
          <span>View Assets</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {!data && <p className="my-auto text-xs text-[#71849A]">Loading…</p>}
      {data && !c && <p className="my-auto text-xs text-[#71849A]">Asset condition is not available to your role.</p>}
      {c && (
        <div className="my-auto py-3 flex items-center justify-around gap-6">
          <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="40" fill="transparent" stroke="#F4F8FC" strokeWidth="11" />
              {rated > 0 &&
                SEGMENTS.map((s) => {
                  const len = (c[s.key] / rated) * circumference;
                  const el = <circle key={s.key} cx="50" cy="50" r="40" fill="transparent" stroke={s.colour} strokeWidth="11" strokeDasharray={`${len} ${circumference}`} strokeDashoffset={-offset} />;
                  offset += len;
                  return el;
                })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-black text-[#102747] leading-none">{pct === null ? '—' : `${pct}%`}</span>
              <span className="text-[10px] font-semibold text-[#71849A] mt-1">in good condition</span>
            </div>
          </div>
          <ul className="space-y-3 text-xs">
            {SEGMENTS.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-6">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.colour }} />
                  <span className="font-semibold text-[#334B68]">{s.label}</span>
                </span>
                <span className="font-bold text-[#102747] font-mono">{c[s.key]}</span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-6 text-[#71849A]">
              <span className="font-semibold">Not rated</span>
              <span className="font-bold font-mono">{c.unrated}</span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
};
