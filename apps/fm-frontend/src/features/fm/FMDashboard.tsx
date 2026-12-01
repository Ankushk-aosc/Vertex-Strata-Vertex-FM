import React, { useEffect, useState } from 'react';
import { HeroBanner } from './dashboard/HeroBanner';
import { KPISection } from './dashboard/KPISection';
import { AssetHealth } from './dashboard/AssetHealth';
import { PerformanceChart } from './dashboard/PerformanceChart';
import { OperationalOverview } from './dashboard/OperationalOverview';
import { QuickActions } from './dashboard/QuickActions';
import { ManagedProperties } from './dashboard/ManagedProperties';
import { fetchFmDashboard, type FmDashboardData } from '../../lib/fmDashboardApi';
import { fetchOpsCentre, type OpsCentreData } from '../../lib/fmApi';
import { problemText } from '../../lib/apiClient';

/** FM Dashboard (FE-06): every figure comes from GET /fm/dashboard and GET /fm/ops-centre. No sample data. */
export const FMDashboard: React.FC = () => {
  const [data, setData] = useState<FmDashboardData | null>(null);
  const [ops, setOps] = useState<OpsCentreData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchFmDashboard()
      .then((d) => active && setData(d))
      .catch((e) => active && setError(problemText(e, 'The dashboard could not be loaded.')));
    fetchOpsCentre()
      .then((o) => active && setOps(o))
      .catch((e) => active && setError(problemText(e, 'The dashboard could not be loaded.')));
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto space-y-3.5 font-sans select-none pb-4 pt-1">
      <HeroBanner />
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}
      <KPISection data={data} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <div className="lg:col-span-5 h-full">
          <AssetHealth data={data} />
        </div>
        <div className="lg:col-span-7 h-full">
          <PerformanceChart data={data} />
        </div>
      </div>
      <OperationalOverview data={data} ops={ops} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <div className="lg:col-span-5 h-full">
          <ManagedProperties data={data} />
        </div>
        <div className="lg:col-span-7 h-full">
          <QuickActions />
        </div>
      </div>
    </div>
  );
};
