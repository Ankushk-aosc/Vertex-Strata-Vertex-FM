import React from 'react';
import { HeroBanner } from './vertex/HeroBanner';
import { KPISection } from './vertex/KPISection';
import { PortfolioHealth } from './vertex/PortfolioHealth';
import { PerformanceChart } from './vertex/PerformanceChart';
import { QuickActions } from './vertex/QuickActions';
import { YourBuildings } from './vertex/YourBuildings';
import { DashboardFooter } from './vertex/DashboardFooter';

export const StrataDashboard: React.FC = () => {
  return (
    <div className="max-w-[1440px] mx-auto space-y-4 font-sans select-none pb-4">
      {/* 1. Hero Banner */}
      <HeroBanner />

      {/* 2. KPI Cards (Row of 4) */}
      <KPISection />

      {/* 3. Half Portfolio Overview + Half Quick Actions (50% / 50% Split) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <div className="h-full">
          <PortfolioHealth />
        </div>
        <div className="h-full">
          <QuickActions />
        </div>
      </div>

      {/* 4. Big Strata & FM Performance Graph (Full Width Canvas) */}
      <div className="w-full">
        <PerformanceChart />
      </div>

      {/* 5. Your Buildings Portfolio Showcase */}
      <div className="w-full">
        <YourBuildings />
      </div>

      {/* 6. Clean Page Footer */}
      <DashboardFooter />
    </div>
  );
};
