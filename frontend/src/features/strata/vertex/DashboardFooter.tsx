import React from 'react';

export const DashboardFooter: React.FC = () => {
  return (
    <footer className="pt-4 pb-2 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between text-[11.5px] text-[#71849A] gap-2">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-[#102747]">VERTEX Strata + FM</span>
        <span>• Enterprise Property Management Platform</span>
      </div>
      <div className="flex items-center gap-4">
        <span className="hover:text-[#00B5A4] cursor-pointer transition">NSW Strata Schemes Management Act 2015</span>
        <span className="hover:text-[#00B5A4] cursor-pointer transition">System Status: <span className="text-[#00A878] font-medium">All Systems Operational</span></span>
      </div>
    </footer>
  );
};
