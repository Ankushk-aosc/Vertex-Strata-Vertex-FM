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
        'group relative flex flex-col justify-between p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-soft transition-card hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-soft-md',
        drillDownLink && 'cursor-pointer',
        className
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {title}
        </span>
        {tabularFallback && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowTable(!showTable);
            }}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded transition"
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
              <tr className="border-b border-slate-200 dark:border-slate-700 font-semibold">
                {tabularFallback.headers.map((h, i) => (
                  <th key={i} className="py-1">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tabularFallback.rows.map((row, i) => (
                <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                  {row.map((cell, j) => (
                    <td key={j} className="py-1">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="my-2.5">
          <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 font-sans">
            {value}
          </div>
          {subtitle && (
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
        {trend ? (
          <div
            className={cn(
              'inline-flex items-center gap-1 font-semibold px-1.5 py-0.5 rounded-full text-[10px]',
              trend.direction === 'up'
                ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'text-rose-700 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-300'
            )}
          >
            {trend.direction === 'up' ? (
              <ArrowUpRight className="w-3 h-3" />
            ) : (
              <ArrowDownRight className="w-3 h-3" />
            )}
            <span>{trend.percentage}%</span>
            {trend.label && <span className="opacity-75 font-normal ml-0.5">{trend.label}</span>}
          </div>
        ) : (
          <span className="text-slate-400 text-[10px]">Active</span>
        )}
        {asAtTimestamp && <span className="text-slate-400 text-[10px]">{asAtTimestamp}</span>}
      </div>
    </div>
  );
};
