import React, { useState } from 'react';
import { Table, BarChart2 } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  accessibleTable?: {
    headers: string[];
    rows: (string | number)[][];
  };
  actions?: React.ReactNode;
  className?: string;
}

export const ChartCard: React.FC<ChartCardProps> = ({
  title,
  subtitle,
  children,
  accessibleTable,
  actions,
  className,
}) => {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');

  return (
    <div className={cn('bg-white rounded-xl border border-[#E5EEF5] shadow-[0_1px_3px_rgba(8,41,74,0.03)] p-5 flex flex-col', className)}>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-bold text-[#102747]">{title}</h3>
          {subtitle && <p className="text-xs text-[#71849A] mt-0.5 font-medium">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2">
          {actions}
          {accessibleTable && (
            <button
              onClick={() => setViewMode(viewMode === 'chart' ? 'table' : 'chart')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#102747] bg-[#F4F8FC] border border-[#E5EEF5] rounded-lg hover:bg-white transition"
              title="Toggle accessible data table"
            >
              {viewMode === 'chart' ? <Table className="w-3.5 h-3.5 text-[#008F87]" /> : <BarChart2 className="w-3.5 h-3.5 text-[#008F87]" />}
              <span>{viewMode === 'chart' ? 'Table view' : 'Chart view'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-[260px]">
        {viewMode === 'chart' ? (
          children
        ) : accessibleTable ? (
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EEF5] bg-[#F8FAFC]">
                  {accessibleTable.headers.map((h, i) => (
                    <th key={i} className="p-2.5 font-bold uppercase text-xs text-[#102747] tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {accessibleTable.rows.map((row, i) => (
                  <tr key={i} className="hover:bg-[#F4F8FC]">
                    {row.map((cell, j) => (
                      <td key={j} className="p-2.5 text-[#102747]">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
};
