import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, MapPin } from 'lucide-react';
import type { FmDashboardData } from '../../../lib/fmDashboardApi';

/** FE-06: the properties with the most open work orders, from GET /fm/dashboard. */
export const ManagedProperties: React.FC<{ data: FmDashboardData | null }> = ({ data }) => {
  const navigate = useNavigate();
  const rows = data ? [...data.properties].sort((a, b) => b.openWorkOrders - a.openWorkOrders || a.name.localeCompare(b.name)).slice(0, 3) : [];
  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-4 sm:p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)] flex flex-col h-full">
      <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#102747]">
          <Building2 className="w-4 h-4 text-[#00B5A4]" />
          Managed Properties
        </h2>
        <button type="button" onClick={() => navigate('/app/fm/properties')} className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1">
          View All
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="pt-3 space-y-2.5 flex-1">
        {!data && <p className="text-xs text-[#71849A]">Loading…</p>}
        {data && rows.length === 0 && <p className="text-xs text-[#71849A]">No properties in your portfolio yet.</p>}
        {rows.map((p) => (
          <button key={p.propertyId} type="button" onClick={() => navigate('/app/fm/properties')} className="w-full text-left flex items-center gap-3 rounded-xl border border-[#F0F5FA] px-3 py-2.5 hover:border-[#00B5A4]/40 transition">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC]">
              <Building2 className="w-4.5 h-4.5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-[#102747] truncate">{p.name}</p>
              {p.suburb && (
                <p className="flex items-center gap-1 text-[11px] text-[#71849A] truncate">
                  <MapPin className="w-3 h-3 shrink-0" />
                  {p.suburb}
                </p>
              )}
              <p className="text-[11px] text-[#334B68] mt-0.5">
                <strong className="font-mono text-[#102747]">{p.openWorkOrders}</strong> open work orders
                {p.assets !== null && (
                  <>
                    {' · '}
                    <strong className="font-mono text-[#102747]">{p.assets}</strong> assets
                  </>
                )}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
