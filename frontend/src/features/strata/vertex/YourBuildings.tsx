import React from 'react';
import { Building2, ArrowRight, ChevronRight, MapPin } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface BuildingItem {
  id: string;
  name: string;
  address: string;
  lots: number;
  occupancy: number;
  levy: string;
  status: 'Healthy' | 'Attention' | 'Critical';
  image: string;
  route: string;
}

const buildingsList: BuildingItem[] = [
  {
    id: 'bld-1',
    name: 'Riverside Residences',
    address: '123 Riverside Drive, Sydney NSW',
    lots: 24,
    occupancy: 98,
    levy: '$85K',
    status: 'Healthy',
    image: '/assets/building-thumb.png',
    route: '/app/strata/schemes',
  },
  {
    id: 'bld-2',
    name: 'The Pacific Heights',
    address: '142 Ocean Parade, Manly NSW',
    lots: 48,
    occupancy: 96,
    levy: '$142K',
    status: 'Healthy',
    image: '/assets/building-thumb.png',
    route: '/app/strata/schemes/sp-10492',
  },
  {
    id: 'bld-3',
    name: 'Aria Victoria Towers',
    address: '55 Victoria St, Melbourne VIC',
    lots: 32,
    occupancy: 94,
    levy: '$98K',
    status: 'Healthy',
    image: '/assets/building-thumb.png',
    route: '/app/strata/schemes/sp-55421',
  },
];

export const YourBuildings: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const navigate = useNavigate();
  const displayBuildings = compact ? [buildingsList[0]] : buildingsList;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between h-full">
      {/* Header matching Picture 3 */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-teal-600" />
          <h2 className="text-sm font-bold text-slate-900 tracking-tight">
            Your Buildings
          </h2>
        </div>
        <button
          onClick={() => navigate('/app/strata/schemes')}
          className="text-[11.5px] font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1 transition"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Buildings Grid matching Picture 3 card structure */}
      <div
        className={`grid gap-3.5 ${
          compact
            ? 'grid-cols-1'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {displayBuildings.map((bld) => (
          <div
            key={bld.id}
            className="flex items-center gap-3.5 bg-slate-50/70 p-3 rounded-xl border border-slate-100 hover:border-slate-200 hover:bg-slate-50 transition group"
          >
            {/* Thumbnail Image */}
            <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-xl overflow-hidden shrink-0 border border-slate-200/80 shadow-xs bg-slate-100">
              <img
                src={bld.image}
                alt={bld.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>

            {/* Building Details */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {bld.name}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    bld.status === 'Healthy'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/60'
                      : 'bg-amber-50 text-amber-700 border-amber-200/60'
                  }`}
                >
                  {bld.status}
                </span>
              </div>

              <div className="flex items-center gap-1 text-slate-500 text-[11px] mt-0.5">
                <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                <span className="truncate">{bld.address}</span>
              </div>

              {/* Stats Row */}
              <div className="grid grid-cols-3 gap-2 mt-3 pt-2 border-t border-slate-200/60">
                <div>
                  <div className="text-sm font-extrabold text-slate-900 leading-none">
                    {bld.lots}
                  </div>
                  <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                    Lots
                  </div>
                </div>
                <div>
                  <div className="text-sm font-extrabold text-slate-900 leading-none">
                    {bld.occupancy}%
                  </div>
                  <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                    Occupancy
                  </div>
                </div>
                <div>
                  <div className="text-sm font-extrabold text-slate-900 leading-none">
                    {bld.levy}
                  </div>
                  <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                    Levies
                  </div>
                </div>
              </div>
            </div>

            {/* Action Button */}
            <button
              onClick={() => navigate(bld.route)}
              className="w-8 h-8 rounded-full bg-white hover:bg-teal-50 border border-slate-200 flex items-center justify-center text-slate-500 hover:text-teal-600 shadow-xs transition shrink-0"
              title={`View ${bld.name}`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
