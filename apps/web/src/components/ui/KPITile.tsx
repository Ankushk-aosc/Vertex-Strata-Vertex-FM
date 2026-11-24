import React, { useState } from 'react';
import { ArrowUpRight, ArrowDownRight, Table } from 'lucide-react';
import { cn } from '../../lib/utils';

interface KPITileProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  trend?: {
    percentage: number;
    direction: 'up' | 'down';
    label?: string;
  };
  asAtTimestamp?: string;
  drillDownLink?: () => void;
  tabularFallback?: {
    headers: string[];
    rows: (string | number)[][];
  };
  className?: string;
}

export const KPITile: React.FC<KPITileProps> = ({
  title,
  value,
  subtitle,
  trend,
  asAtTimestamp,
  drillDownLink,
  tabularFallback,
  className,
}) => {
  const [showTable, setShowTable] = useState(false);

  return (
    <div
      onClick={drillDownLink}
      className={cn(
        'group relative flex flex-col justify-between p-4 bg-white rounded-xl border border-[#E2E8F0] shadow-soft-sm transition-card hover:border-[#00B5A4]/40 hover:shadow-soft',
        drillDownLink && 'cursor-pointer',
        className
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71849A]">
          {title}
        </span>
        {tabularFallback && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowTable(!showTable);
            }}
            className="text-[#71849A] hover:text-[#102747] p-0.5 rounded transition"
            title="Toggle accessible tabular view"
          >
            <Table className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showTable && tabularFallback ? (
        <div className="mt-3 overflow-x-auto text-[11px]">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E2E8F0] font-semibold text-[#102747]">
                {tabularFallback.headers.map((h, i) => (
                  <th key={i} className="py-1">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tabularFallback.rows.map((row, i) => (
                <tr key={i} className="border-b border-[#EAF3F8] text-[#334B68]">
                  {row.map((cell, j) => (
                    <td key={j} className="py-1">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-2 flex items-baseline justify-between">
          <div>
            <div className="text-2xl font-black tracking-tight text-[#102747] font-sans">
              {value}
            </div>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#71849A] font-medium">{subtitle}</p>
            )}
          </div>

          {trend && (
            <div
              className={cn(
                'flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full border',
                trend.direction === 'up'
                  ? 'text-[#00A878] bg-[#e6f7f2] border-[#a3e8d2]'
                  : 'text-[#E665B1] bg-[#fdeff7] border-[#f8c2e1]'
              )}
            >
              {trend.direction === 'up' ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              <span>{Math.abs(trend.percentage)}%</span>
            </div>
          )}
        </div>
      )}

      {asAtTimestamp && (
        <div className="mt-3 pt-2 border-t border-[#EAF3F8] text-[10px] text-[#71849A]">
          Updated {asAtTimestamp}
        </div>
      )}
    </div>
  );
};
