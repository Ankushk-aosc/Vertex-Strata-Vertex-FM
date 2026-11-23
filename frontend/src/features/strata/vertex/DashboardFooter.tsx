import React from 'react';

export const DashboardFooter: React.FC = () => {
  return (
    <footer className="mt-8 pt-4 pb-4 border-t border-slate-200/80 flex flex-col items-center gap-2 text-xs text-slate-500 select-none">
      {/* Copyright & Links */}
      <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 text-[11.5px] text-slate-400">
        <span>© 2025 Vertex. All rights reserved.</span>
        <div className="flex items-center gap-4">
          <a href="#privacy" className="hover:text-slate-600 transition">
            Privacy Policy
          </a>
          <span>·</span>
          <a href="#terms" className="hover:text-slate-600 transition">
            Terms of Service
          </a>
          <span>·</span>
          <a href="#support" className="hover:text-slate-600 transition">
            Support
          </a>
        </div>
      </div>
    </footer>
  );
};
