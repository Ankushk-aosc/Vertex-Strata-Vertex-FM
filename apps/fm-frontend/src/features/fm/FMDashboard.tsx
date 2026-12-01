import React from 'react';
import { DemoDataBanner } from '../../components/ui/DemoData';
import { HeroBanner } from './dashboard/HeroBanner';
import { KPISection } from './dashboard/KPISection';
import { AssetHealth } from './dashboard/AssetHealth';
import { PerformanceChart } from './dashboard/PerformanceChart';
import { OperationalOverview } from './dashboard/OperationalOverview';
import { QuickActions } from './dashboard/QuickActions';
import { ManagedProperties } from './dashboard/ManagedProperties';

export const FMDashboard: React.FC = () => {
  return (
    <div className="max-w-[1440px] mx-auto space-y-3.5 font-sans select-none pb-4 pt-1">
      <DemoDataBanner>
        This dashboard is not connected to the Vertex API yet. Every figure, chart and list on it is sample data, not your
        portfolio. Live figures are on the Ops Centre, Work Orders and FM Analytics screens.
      </DemoDataBanner>

      {/* Section 1: Dashboard Header (Hero Banner) */}
      <HeroBanner />

      {/* Section 2: Key Performance Indicators */}
      <KPISection />

      {/* Section 3 & 4: Portfolio Overview + FM Performance Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <div className="lg:col-span-5 h-full">
          <AssetHealth />
        </div>
        <div className="lg:col-span-7 h-full">
          <PerformanceChart />
        </div>
      </div>

      {/* Section 5: Enterprise Operational Overview (Recent WOs, Upcoming PPM, Critical Alerts, Approvals) */}
      <OperationalOverview />

      {/* Section 6: Managed Properties Summary + Quick Action Launchers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <div className="lg:col-span-5 h-full">
          <ManagedProperties />
        </div>
        <div className="lg:col-span-7 h-full">
          <QuickActions />
        </div>
      </div>
    </div>
  );
};
