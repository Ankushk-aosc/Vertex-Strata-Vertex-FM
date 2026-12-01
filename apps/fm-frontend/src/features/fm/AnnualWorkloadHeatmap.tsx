import React, { useCallback, useState, useMemo, useRef } from 'react';
import { Toast } from '../../components/ui/Toast';
import { CalendarDays, RotateCcw, Clock, CheckCircle2, Calendar, AlertTriangle, BarChart3, Layers, ShieldCheck, X, Wrench, Flame } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { cn } from '../../lib/utils';
import { type Planner52, plannerCells, plannerMonths, tradeNamesOf } from '../../lib/fmPpmApi';

interface AnnualWorkloadHeatmapProps {
  /** GET /fm/planner/52-week, or null while it loads or when it failed. */
  planner: Planner52 | null;
}

export interface HeatmapCellData {
  trade: string;
  tIdx: number;
  week: number;
  monthName: string;
  monthShort: string;
  quarter: string;
  hours: number;
  /** upcoming = planned, in_progress = work order generated, delayed = skipped (an earlier job still open). */
  status: 'completed' | 'upcoming' | 'delayed' | 'in_progress' | 'none';
  planName: string;
  contractor: string;
  statutory: boolean;
  priority: string;
}

const STATUS_TEXT: Record<HeatmapCellData['status'], string> = {
  completed: 'Completed',
  upcoming: 'Planned',
  in_progress: 'Work order generated',
  delayed: 'Skipped (earlier job open)',
  none: 'Nothing planned',
};

/** The planner window starts today, so its first week is the current week. */
const CURRENT_WEEK = 1;

export const AnnualWorkloadHeatmap: React.FC<AnnualWorkloadHeatmapProps> = ({ planner }) => {
  // Filters State
  // Months, trades and cells of the API's 52-week window (weeks 1..52 = weekIndex 0..51).
  const MONTH_DATA = useMemo(() => plannerMonths(planner), [planner]);
  const ALL_TRADES = useMemo(() => tradeNamesOf(planner), [planner]);
  const [selectedTrade, setSelectedTrade] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedQuarter, setSelectedQuarter] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [zoomLevel, setZoomLevel] = useState<'compact' | 'standard' | 'wide'>('standard');
  const [highlightedWeek, setHighlightedWeek] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Interactive Hover & Modal State
  const [hoveredCell, setHoveredCell] = useState<{
    cell: HeatmapCellData;
    x: number;
    y: number;
  } | null>(null);
  const [selectedCell, setSelectedCell] = useState<HeatmapCellData | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Month lookup helper
  const getMonthForWeek = useCallback(
    (w: number) => MONTH_DATA.find((m) => m.weeks.includes(w)) ?? MONTH_DATA[0] ?? { id: 0, name: '', short: '', span: 0, weeks: [], quarter: '' },
    [MONTH_DATA],
  );

  // The 52-week x trade matrix from the planner's occurrences.
  const fullWorkloadMatrix = useMemo(() => plannerCells(planner, MONTH_DATA, ALL_TRADES), [planner, MONTH_DATA, ALL_TRADES]);

  // Filtered Trades & Weeks
  const displayedTrades = useMemo(() => {
    if (selectedTrade === 'all') return ALL_TRADES;
    return ALL_TRADES.filter((t) => t === selectedTrade);
  }, [selectedTrade, ALL_TRADES]);

  const displayedWeeks = useMemo(() => {
    let list = Array.from({ length: 52 }, (_, i) => i + 1);

    if (zoomLevel === 'compact') {
      // In compact mode, show the next 26 weeks.
      list = list.slice(0, 26);
    }

    if (selectedQuarter !== 'all') {
      const qMonths = MONTH_DATA.filter((m) => m.quarter === selectedQuarter);
      const qWeeks = qMonths.flatMap((m) => m.weeks);
      list = Array.from({ length: 52 }, (_, i) => i + 1).filter((w) => qWeeks.includes(w));
    }

    if (selectedMonth !== 'all') {
      const targetM = MONTH_DATA.find((m) => m.name.toLowerCase() === selectedMonth.toLowerCase());
      if (targetM) {
        list = Array.from({ length: 52 }, (_, i) => i + 1).filter((w) => targetM.weeks.includes(w));
      }
    }

    return list;
  }, [selectedQuarter, selectedMonth, zoomLevel, MONTH_DATA]);

  // Dynamic KPI Calculations based on active dataset
  const kpis = useMemo(() => {
    let totalPlansCount = 0;
    let completedCount = 0;
    let upcomingCount = 0;
    let delayedCount = 0;
    const weeklyTotals: Record<number, number> = {};

    displayedTrades.forEach((trade) => {
      displayedWeeks.forEach((w) => {
        const cell = fullWorkloadMatrix[trade]?.[w];
        if (!cell || cell.hours === 0) return;

        if (selectedStatus !== 'all' && cell.status !== selectedStatus) {
          return;
        }

        totalPlansCount++;
        weeklyTotals[w] = (weeklyTotals[w] || 0) + cell.hours;

        if (cell.status === 'in_progress') completedCount++;
        if (cell.status === 'upcoming') upcomingCount++;
        if (cell.status === 'delayed') delayedCount++;
      });
    });

    // High workload weeks: aggregate hours > 18 hrs in a single week
    const highWorkloadWeeksCount = Object.values(weeklyTotals).filter((h) => h >= 18).length;

    return {
      totalTrades: displayedTrades.length,
      totalPlans: totalPlansCount,
      completedPlans: completedCount,
      upcomingPlans: upcomingCount,
      delayedPlans: delayedCount,
      highWorkloadWeeks: highWorkloadWeeksCount,
    };
  }, [fullWorkloadMatrix, displayedTrades, displayedWeeks, selectedStatus]);

  // Analytics: Monthly Distribution Data
  const monthlyChartData = useMemo(() => {
    return MONTH_DATA.map((m) => {
      let totalHours = 0;
      displayedTrades.forEach((trade) => {
        m.weeks.forEach((w) => {
          const cell = fullWorkloadMatrix[trade]?.[w];
          if (cell) totalHours += cell.hours;
        });
      });
      return {
        month: m.short,
        fullName: m.name,
        hours: Math.round(totalHours),
      };
    });
  }, [fullWorkloadMatrix, displayedTrades, MONTH_DATA]);

  // Analytics: Trade Comparison Data
  const tradeComparisonData = useMemo(() => {
    return ALL_TRADES.map((trade) => {
      let totalHours = 0;
      let scheduledCount = 0;
      displayedWeeks.forEach((w) => {
        const cell = fullWorkloadMatrix[trade]?.[w];
        if (cell && cell.hours > 0) {
          totalHours += cell.hours;
          scheduledCount++;
        }
      });
      return {
        trade,
        hours: Math.round(totalHours),
        occurrences: scheduledCount,
      };
    }).sort((a, b) => b.hours - a.hours);
  }, [fullWorkloadMatrix, displayedWeeks, ALL_TRADES]);

  // Analytics: Weekly Workload Trend Line Data (52 weeks)
  const weeklyTrendData = useMemo(() => {
    return Array.from({ length: 52 }, (_, i) => i + 1).map((w) => {
      let hours = 0;
      displayedTrades.forEach((trade) => {
        const cell = fullWorkloadMatrix[trade]?.[w];
        if (cell) hours += cell.hours;
      });
      return {
        week: `W${w}`,
        weekNum: w,
        hours: Math.round(hours),
        capacity: 28, // reference line only: 28 h/week (default used, not signed off)
      };
    });
  }, [fullWorkloadMatrix, displayedTrades]);

  // Analytics: Top 5 Busiest Weeks
  const top5BusiestWeeks = useMemo(() => {
    return Array.from({ length: 52 }, (_, i) => i + 1)
      .map((w) => {
        let totalHours = 0;
        const activeTrades: string[] = [];
        let hasStatutory = false;

        ALL_TRADES.forEach((trade) => {
          const cell = fullWorkloadMatrix[trade]?.[w];
          if (cell && cell.hours > 0) {
            totalHours += cell.hours;
            activeTrades.push(trade);
            if (cell.statutory) hasStatutory = true;
          }
        });

        const m = getMonthForWeek(w);
        return {
          week: w,
          monthName: m.name,
          hours: totalHours,
          tradeCount: activeTrades.length,
          trades: activeTrades,
          statutory: hasStatutory,
        };
      })
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 5);
  }, [fullWorkloadMatrix, ALL_TRADES, getMonthForWeek]);

  // Reset Filters Handler
  const handleResetFilters = () => {
    setSelectedTrade('all');
    setSelectedMonth('all');
    setSelectedQuarter('all');
    setSelectedStatus('all');
  };

  // Set Zoom Level with dynamic feedback
  const handleSetZoomLevel = (level: 'compact' | 'standard' | 'wide') => {
    setZoomLevel(level);
    if (level === 'compact') {
      setToastMessage('Switched to Compact View: Showing condensed 26-week operating schedule.');
    } else if (level === 'wide') {
      setToastMessage('Switched to Expanded View: 52-week comprehensive grid.');
    } else {
      setToastMessage('Switched to Standard View: 52-week balanced grid.');
    }
  };

  // Jump to Current Week
  const handleJumpToCurrentWeek = () => {
    // If current week is excluded by active quarter/month filter, reset them
    if (selectedQuarter !== 'all' || selectedMonth !== 'all') {
      setSelectedQuarter('all');
      setSelectedMonth('all');
    }

    setTimeout(() => {
      const container = scrollContainerRef.current;
      const targetEl = document.getElementById(`heatmap-col-${CURRENT_WEEK}`);
      if (container && targetEl) {
        const targetLeft = targetEl.offsetLeft;
        const containerWidth = container.clientWidth;
        const targetWidth = targetEl.clientWidth;
        const scrollGoal = targetLeft - containerWidth / 2 + targetWidth / 2;
        container.scrollTo({ left: Math.max(0, scrollGoal), behavior: 'smooth' });
      } else if (container) {
        const scrollPosition = (CURRENT_WEEK / 52) * container.scrollWidth - 300;
        container.scrollTo({ left: Math.max(0, scrollPosition), behavior: 'smooth' });
      }
      setHighlightedWeek(CURRENT_WEEK);
      setToastMessage(`Navigated to the current week (W${CURRENT_WEEK}, from ${planner?.from ?? 'today'})`);
      setTimeout(() => setHighlightedWeek(null), 3000);
    }, 60);
  };

  // Cell Color Determination based on Teal & Blue Accent Palette:
  // 0h: Clean White #FFFFFF (border #CBD5E1)
  // 1–4h: Soft Blue #B8E9F2 (border #8CD6E6)
  // 4–8h: Light Teal #68E0D6 (border #38D4C7)
  // 8–12h: Accent Blue #1493B8 (border #0E7796)
  // 12+ (Peak): Dark Teal #008F87 (border #006B65, with White Star ★)
  const getCellStyles = (hours: number) => {
    if (hours === 0) {
      return {
        bg: 'bg-white',
        border: 'border-[#CBD5E1]',
        text: 'text-transparent',
        hover: 'hover:bg-[#F0FAF9]',
        label: 'No planned workload',
      };
    }
    if (hours <= 4) {
      return {
        bg: 'bg-[#B8E9F2]',
        border: 'border-[#8CD6E6]',
        text: 'text-[#006B65] font-bold text-[8px]',
        hover: 'hover:brightness-95 cursor-pointer',
        label: 'Low workload (1–4 hrs)',
      };
    }
    if (hours <= 8) {
      return {
        bg: 'bg-[#68E0D6]',
        border: 'border-[#38D4C7]',
        text: 'text-[#044B45] font-extrabold text-[8.5px]',
        hover: 'hover:brightness-105 cursor-pointer',
        label: 'Moderate workload (4–8 hrs)',
      };
    }
    if (hours <= 12) {
      return {
        bg: 'bg-[#1493B8]',
        border: 'border-[#0E7796]',
        text: 'text-white font-extrabold text-[8.5px]',
        hover: 'hover:brightness-110 cursor-pointer',
        label: 'High workload (8–12 hrs)',
      };
    }
    return {
      bg: 'bg-[#008F87]',
      border: 'border-[#006B65]',
      text: 'text-white font-black text-xs',
      hover: 'hover:brightness-125 cursor-pointer',
      label: 'Peak workload (12+ hrs)',
    };
  };

  // Zoom Column Width Classes
  const cellWidthClass =
    zoomLevel === 'compact'
      ? 'min-w-[16px] max-w-[18px] h-6'
      : zoomLevel === 'wide'
        ? 'min-w-[26px] max-w-[30px] h-8'
        : 'min-w-[20px] max-w-[24px] h-7';

  return (
    <div className="space-y-4 select-none">
      {/* 1. Dashboard Header & Filter Controls */}
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="w-1.5 h-4 bg-[#00B5A4] rounded-full inline-block shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.4)]" />
              <h1 className="text-lg sm:text-xl font-black text-[#102747] tracking-tight font-sans flex items-center gap-2">
                Annual Trade Discipline Workload Overview
              </h1>
              <span className="ml-2 px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/30">
                {planner ? `${planner.from} to ${planner.to}` : '52 weeks'}
              </span>
            </div>
            <p className="text-xs text-[#71849A] font-medium mt-1 pl-4">
              52-Week Project Planning & Resource Distribution across multi-site facilities regimes
            </p>
          </div>

          {/* Quick Actions & Controls */}
          <div className="flex items-center gap-2.5 self-start lg:self-center shrink-0">
            {/* Zoom Controls */}
            <div className="flex items-center bg-[#F4F8FC] border border-[#CBD5E1] rounded-lg p-0.5 text-xs">
              <button
                onClick={() => handleSetZoomLevel('compact')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer',
                  zoomLevel === 'compact' ? 'bg-[#00B5A4] text-white shadow-2xs' : 'text-[#334B68] hover:text-[#102747]'
                )}
                title="The next 26 weeks"
              >
                Compact
              </button>
              <button
                onClick={() => handleSetZoomLevel('standard')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer',
                  zoomLevel === 'standard' ? 'bg-[#00B5A4] text-white shadow-2xs' : 'text-[#334B68] hover:text-[#102747]'
                )}
                title="Standard Balanced Grid"
              >
                Standard
              </button>
              <button
                onClick={() => handleSetZoomLevel('wide')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer',
                  zoomLevel === 'wide' ? 'bg-[#00B5A4] text-white shadow-2xs' : 'text-[#334B68] hover:text-[#102747]'
                )}
                title="Expanded Detail View"
              >
                Expanded
              </button>
            </div>

            {/* Jump to Current Week Button */}
            <button
              onClick={handleJumpToCurrentWeek}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Current Week (W{CURRENT_WEEK})</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 pt-1 text-xs">
          {/* Trade Discipline Filter */}
          <div>
            <label className="block text-[11px] font-bold text-[#334B68] mb-1">
              Trade Discipline
            </label>
            <select
              value={selectedTrade}
              onChange={(e) => setSelectedTrade(e.target.value)}
              className="w-full bg-[#F4F8FC] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs text-[#102747] font-semibold focus:outline-hidden focus:ring-1 focus:ring-[#00B5A4] cursor-pointer"
            >
              <option value="all">All Trade Disciplines ({ALL_TRADES.length})</option>
              {ALL_TRADES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Quarter Filter */}
          <div>
            <label className="block text-[11px] font-bold text-[#334B68] mb-1">Quarter</label>
            <select
              value={selectedQuarter}
              onChange={(e) => setSelectedQuarter(e.target.value)}
              className="w-full bg-[#F4F8FC] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs text-[#102747] font-semibold focus:outline-hidden focus:ring-1 focus:ring-[#00B5A4] cursor-pointer"
            >
              <option value="all">All Quarters</option>
              {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => (
                <option key={q} value={q}>
                  {q} ({MONTH_DATA.filter((m) => m.quarter === q).map((m) => m.short).join(', ') || 'no weeks'})
                </option>
              ))}
            </select>
          </div>

          {/* Month Filter */}
          <div>
            <label className="block text-[11px] font-bold text-[#334B68] mb-1">Month</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full bg-[#F4F8FC] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs text-[#102747] font-semibold focus:outline-hidden focus:ring-1 focus:ring-[#00B5A4] cursor-pointer"
            >
              <option value="all">All Months</option>
              {MONTH_DATA.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} ({m.span} Weeks)
                </option>
              ))}
            </select>
          </div>

          {/* Plan Status Filter */}
          <div>
            <label className="block text-[11px] font-bold text-[#334B68] mb-1">Plan Status</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full bg-[#F4F8FC] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs text-[#102747] font-semibold focus:outline-hidden focus:ring-1 focus:ring-[#00B5A4] cursor-pointer"
            >
              <option value="all">All Plan Statuses</option>
              <option value="upcoming">Planned</option>
              <option value="in_progress">Work order generated</option>
              <option value="delayed">Skipped (earlier job open)</option>
            </select>
          </div>

          {/* Reset Filters */}
          <div className="flex items-end">
            <button
              onClick={handleResetFilters}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#F4F8FC] hover:bg-[#E2E8F0] border border-[#CBD5E1] text-[#334B68] font-bold rounded-lg transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#71849A]" />
              <span>Reset Filters</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. KPI Summary Cards (Dynamically Connected) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Trade Disciplines */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_2px_8px_rgba(8,41,74,0.03)] hover:shadow-md transition">
          <div className="flex items-center justify-between text-[#008F87] mb-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wider">Trades</span>
            <Layers className="w-4 h-4 text-[#008F87]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#102747]">{kpis.totalTrades}</div>
          <div className="text-[10px] text-[#71849A] font-medium mt-1">Trades with planned work</div>
        </div>

        {/* Card 2: Total Plans */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_2px_8px_rgba(8,41,74,0.03)] hover:shadow-md transition">
          <div className="flex items-center justify-between text-[#008F87] mb-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wider">Total Plans</span>
            <CalendarDays className="w-4 h-4 text-[#008F87]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#102747]">{kpis.totalPlans}</div>
          <div className="text-[10px] text-[#71849A] font-medium mt-1">Scheduled occurrences</div>
        </div>

        {/* Card 3: Completed Plans */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_2px_8px_rgba(8,41,74,0.03)] hover:shadow-md transition">
          <div className="flex items-center justify-between text-[#008F87] mb-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wider">Generated</span>
            <CheckCircle2 className="w-4 h-4 text-[#008F87]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#102747]">{kpis.completedPlans}</div>
          <div className="text-[10px] text-[#71849A] font-medium mt-1">Work orders created</div>
        </div>

        {/* Card 4: Upcoming Plans */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_2px_8px_rgba(8,41,74,0.03)] hover:shadow-md transition">
          <div className="flex items-center justify-between text-[#008F87] mb-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wider">Upcoming</span>
            <Clock className="w-4 h-4 text-[#008F87]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#102747]">{kpis.upcomingPlans}</div>
          <div className="text-[10px] text-[#71849A] font-medium mt-1">Planned, not yet generated</div>
        </div>

        {/* Card 5: Delayed Plans */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_2px_8px_rgba(8,41,74,0.03)] hover:shadow-md transition">
          <div className="flex items-center justify-between text-[#008F87] mb-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wider">Skipped</span>
            <AlertTriangle className="w-4 h-4 text-[#008F87]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#102747]">{kpis.delayedPlans}</div>
          <div className="text-[10px] text-[#71849A] font-medium mt-1">Earlier job still open</div>
        </div>

        {/* Card 6: High Workload Weeks */}
        <div className="bg-white rounded-xl border border-[#E5EEF5] p-3.5 shadow-[0_2px_8px_rgba(8,41,74,0.03)] hover:shadow-md transition">
          <div className="flex items-center justify-between text-[#008F87] mb-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wider">Peak Weeks</span>
            <Flame className="w-4 h-4 text-[#008F87]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#102747]">{kpis.highWorkloadWeeks}</div>
          <div className="text-[10px] text-[#71849A] font-medium mt-1">&ge;18h total load weeks</div>
        </div>
      </div>

      {/* 3. Main Workload Heatmap Card */}
      <div className="bg-white rounded-xl border border-[#CBD5E1] p-4 sm:p-5 shadow-[0_4px_16px_rgba(25,59,112,0.05)] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#F0F5FA]">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#102747] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#008F87]" />
              <span>52-Week Workload Heatmap Grid Matrix</span>
            </h2>
            <p className="text-[11px] text-[#71849A] mt-0.5">
              Click any active cell to open the Detailed Plan Information Panel. Hover to inspect work order hours.
            </p>
          </div>

          {/* Color Intensity Legend (Teal & Blue Accent Palette) */}
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[#334B68] font-medium bg-[#F4F8FC] border border-[#CBD5E1] px-3 py-1.5 rounded-lg select-none">
            <span className="text-[10px] font-bold uppercase text-[#71849A] mr-1">Intensity:</span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs bg-white border border-[#CBD5E1]" />
              <span className="text-slate-600 font-semibold">0h (None)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs bg-[#B8E9F2] border border-[#8CD6E6]" />
              <span className="text-[#006B65] font-semibold">1–4h (Low)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs bg-[#68E0D6] border border-[#38D4C7]" />
              <span className="text-[#044B45] font-bold">4–8h (Med)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs bg-[#1493B8] border border-[#0E7796]" />
              <span className="text-[#1493B8] font-bold">8–12h (High)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs bg-[#008F87] border border-[#006B65] flex items-center justify-center text-[8px] text-white font-black">
                ★
              </span>
              <span className="text-[#008F87] font-black">12+</span>
            </span>
          </div>
        </div>

        {/* Scrollable Heatmap Table Container */}
        <div
          ref={scrollContainerRef}
          className="border border-[#CBD5E1] rounded-xl overflow-x-auto text-[10px] bg-white shadow-2xs relative"
        >
          <table className="w-full min-w-[1140px] border-collapse border border-[#CBD5E1]">
            <thead>
              {/* Row 1: Month Group Headers */}
              <tr className="bg-[#EDF4FA] border-b border-[#CBD5E1]">
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 bg-[#F4F8FC] border border-[#CBD5E1] px-3.5 py-2 text-left font-extrabold text-[#102747] text-xs w-[180px] min-w-[180px] shadow-[2px_0_4px_rgba(25,59,112,0.04)]"
                >
                  <span>Trade Discipline</span>
                </th>
                {MONTH_DATA.map((m) => {
                  // Only show months that have weeks in displayedWeeks
                  const visibleWeeksInMonth = m.weeks.filter((w) => displayedWeeks.includes(w));
                  if (visibleWeeksInMonth.length === 0) return null;

                  return (
                    <th
                      key={m.name}
                      colSpan={visibleWeeksInMonth.length}
                      className="border border-[#CBD5E1] py-1.5 text-center font-extrabold text-[10px] text-[#102747] tracking-wider border-r-2 border-r-[#94A3B8] bg-gradient-to-b from-[#F0F5FB] to-[#E5EFF8]"
                    >
                      {m.name.toUpperCase()} ({m.quarter})
                    </th>
                  );
                })}
              </tr>

              {/* Row 2: Week Numbers (W1–W52) */}
              <tr className="bg-[#F8FAFC] border-b-2 border-[#94A3B8]">
                {displayedWeeks.map((w) => {
                  const m = getMonthForWeek(w);
                  const isMonthEnd = m.weeks[m.weeks.length - 1] === w;
                  const isCurrent = w === CURRENT_WEEK;
                  const isHighlighted = highlightedWeek === w;

                  return (
                    <th
                      key={w}
                      id={`heatmap-col-${w}`}
                      className={cn(
                        'border border-[#CBD5E1] py-1 text-center font-mono text-[8.5px] select-none transition-all relative',
                        cellWidthClass,
                        isMonthEnd && 'border-r-2 border-r-[#94A3B8]',
                        isHighlighted && 'ring-4 ring-[#00B5A4] ring-offset-1 z-30 animate-pulse bg-[#008F87] text-white',
                        !isHighlighted && isCurrent
                          ? 'bg-[#00B5A4] text-white font-black ring-1 ring-[#008F87]'
                          : !isHighlighted && w % 4 === 1
                            ? 'font-black text-[#102747] bg-[#E9F0F8]'
                            : !isHighlighted && 'font-medium text-[#71849A]'
                      )}
                      title={`Week ${w} (${m.name})`}
                    >
                      {isCurrent ? (
                        <div className="flex flex-col items-center">
                          <span className="text-[6.5px] tracking-tighter text-[#27C6B8] leading-none">NOW</span>
                          <span>W{w}</span>
                        </div>
                      ) : (
                        `W${w}`
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {displayedTrades.map((trade) => {
                return (
                  <tr key={trade} className="hover:bg-slate-50/70 transition-colors">
                    {/* Sticky Trade Discipline Label */}
                    <td className="sticky left-0 z-10 bg-white border border-[#CBD5E1] px-3.5 py-2 font-bold text-[#102747] text-xs shadow-[2px_0_4px_rgba(25,59,112,0.04)]">
                      <span className="truncate block">{trade}</span>
                    </td>

                    {/* 52 Week Heatmap Cells */}
                    {displayedWeeks.map((w) => {
                      const cell = fullWorkloadMatrix[trade]?.[w];
                      const hours = cell?.hours || 0;
                      const m = getMonthForWeek(w);
                      const isMonthEnd = m.weeks[m.weeks.length - 1] === w;
                      const isCurrent = w === CURRENT_WEEK;
                      const styles = getCellStyles(hours);

                      return (
                        <td
                          key={w}
                          onMouseEnter={(e) => {
                            if (cell && cell.hours > 0) {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoveredCell({
                                cell,
                                x: rect.left + rect.width / 2,
                                y: rect.top,
                              });
                            }
                          }}
                          onMouseLeave={() => setHoveredCell(null)}
                          onClick={() => {
                            if (cell && cell.hours > 0) {
                              setSelectedCell(cell);
                            }
                          }}
                          className={cn(
                            'border border-[#CBD5E1] p-0 text-center transition-all select-none relative',
                            cellWidthClass,
                            isMonthEnd && 'border-r-2 border-r-[#94A3B8]',
                            isCurrent && 'ring-1.5 ring-[#00B5A4] z-5',
                            styles.bg,
                            styles.border,
                            styles.hover
                          )}
                        >
                          {hours > 0 && (
                            <span className={cn('block leading-none', styles.text)}>
                              {hours >= 12 ? (
                                <span className="text-white text-xs font-black leading-none drop-shadow-2xs">★</span>
                              ) : (
                                `${hours}h`
                              )}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Hover Tooltip (Section 4 Requirements) */}
        {hoveredCell && (
          <div
            className="fixed z-50 pointer-events-none transform -translate-x-1/2 -translate-y-full mb-2 bg-[#08294A] text-white p-3 rounded-xl shadow-2xl border border-[#00B5A4] text-xs min-w-[240px] animate-in fade-in zoom-in-95 duration-100"
            style={{ left: `${hoveredCell.x}px`, top: `${hoveredCell.y - 8}px` }}
          >
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10">
              <span className="font-extrabold text-[#27C6B8]">{hoveredCell.cell.trade}</span>
              <span className="font-mono text-[10px] text-white/70">
                W{hoveredCell.cell.week} • {hoveredCell.cell.monthShort}
              </span>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-white text-[11px] leading-tight">
                {hoveredCell.cell.planName}
              </p>
              <div className="flex items-center justify-between text-[10px] text-white/80 pt-1">
                <span>Planned Workload:</span>
                <span className="font-black text-[#27C6B8]">
                  {hoveredCell.cell.hours >= 12 ? `★ ${hoveredCell.cell.hours} hrs (Peak Load)` : `${hoveredCell.cell.hours} hrs`}
                </span>
              </div>
              {hoveredCell.cell.hours >= 12 && (
                <div className="bg-[#008F87] border border-[#00B5A4]/40 rounded px-1.5 py-0.5 text-[9.5px] text-white font-bold flex items-center gap-1">
                  <span className="text-white">★</span>
                  <span>Peak Period: Statutory Major Overhaul (12+ hrs)</span>
                </div>
              )}
              <div className="flex items-center justify-between text-[10px] text-white/80">
                <span>Contractor:</span>
                <span className="font-medium text-white/90 truncate max-w-[140px]">
                  {hoveredCell.cell.contractor}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-white/80">
                <span>Status:</span>
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-full font-bold text-[9px] uppercase',
                    hoveredCell.cell.status === 'completed' && 'bg-emerald-500/20 text-emerald-300',
                    hoveredCell.cell.status === 'in_progress' && 'bg-[#00B5A4]/30 text-[#00E5D0]',
                    hoveredCell.cell.status === 'upcoming' && 'bg-sky-500/20 text-sky-300',
                    hoveredCell.cell.status === 'delayed' && 'bg-rose-500/20 text-rose-300'
                  )}
                >
                  {STATUS_TEXT[hoveredCell.cell.status]}
                </span>
              </div>
            </div>

            {/* Bottom arrow */}
            <div className="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-[#08294A]" />
          </div>
        )}
      </div>

      {/* 4. Detailed Plan Information Panel / Drawer (Modal) */}
      {selectedCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] p-6 space-y-4 animate-in zoom-in-95">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3 border-b border-[#F0F5FA]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E6F8F6] text-[#008F87] flex items-center justify-center font-bold text-sm shrink-0 border border-[#00B5A4]/30">
                  W{selectedCell.week}
                </div>
                <div>
                  <h3 className="text-base font-black text-[#102747]">
                    {selectedCell.trade} — Week {selectedCell.week} Plan
                  </h3>
                  <span className="text-xs text-[#71849A] font-medium">
                    {selectedCell.monthName} ({selectedCell.quarter})
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedCell(null)}
                className="text-[#71849A] hover:text-[#102747] p-1.5 rounded-lg hover:bg-[#F4F8FC] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Plan Details Body */}
            <div className="space-y-3.5 text-xs">
              <div className="bg-[#F8FAFC] border border-[#E5EEF5] rounded-xl p-4 space-y-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#71849A] tracking-wider block">
                    Maintenance Regime
                  </span>
                  <span className="text-sm font-extrabold text-[#102747] mt-0.5 block">
                    {selectedCell.planName}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E5EEF5]">
                  <div>
                    <span className="text-[10px] text-[#71849A] block">Planned Workload:</span>
                    <span className="font-extrabold text-sm text-[#008F87]">
                      {selectedCell.hours} Hours
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#71849A] block">Statutory Compliance:</span>
                    <span
                      className={cn(
                        'font-bold inline-flex items-center gap-1',
                        selectedCell.statutory ? 'text-emerald-700' : 'text-slate-600'
                      )}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {selectedCell.statutory ? 'Statutory Mandated' : 'Discretionary PPM'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#71849A] block">Assigned Contractor:</span>
                    <span className="font-bold text-[#102747] truncate block">
                      {selectedCell.contractor}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#71849A] block">Execution Status:</span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full font-bold text-[10px] uppercase inline-block',
                        selectedCell.status === 'completed' && 'bg-emerald-100 text-emerald-800',
                        selectedCell.status === 'in_progress' && 'bg-[#E6F8F6] text-[#008F87]',
                        selectedCell.status === 'upcoming' && 'bg-sky-100 text-sky-800',
                        selectedCell.status === 'delayed' && 'bg-rose-100 text-rose-800'
                      )}
                    >
                      {STATUS_TEXT[selectedCell.status]}
                    </span>
                  </div>
                </div>
              </div>

              {/* Resource Distribution & Action Links */}
              <div className="p-3 bg-amber-50/70 border border-amber-200/60 rounded-xl text-[11px] text-amber-900 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Lead-Time Notice Trigger:</span>
                  <p className="mt-0.5 text-[#334B68]">
                    Work orders for Week {selectedCell.week} dispatch automatically 7 business days in advance to notify vendor technicians and reserve property access.
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#F0F5FA]">
              <button
                onClick={() => setSelectedCell(null)}
                className="px-4 py-2 text-xs font-bold text-[#71849A] hover:text-[#102747] hover:bg-[#F4F8FC] rounded-lg transition cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => {
                  alert(`Dispatched work order for ${selectedCell.trade} Week ${selectedCell.week}`);
                  setSelectedCell(null);
                }}
                className="px-4 py-2 text-xs font-bold bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg shadow-2xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Instant Dispatch Work Order</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Workload Analytics (Below Heatmap) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Monthly Workload Distribution Chart */}
        <div className="bg-white rounded-xl border border-[#CBD5E1] p-4 sm:p-5 shadow-[0_2px_8px_rgba(25,59,112,0.04)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
            <div>
              <h3 className="text-sm font-extrabold text-[#102747]">
                Monthly Workload Distribution (Jan–Dec)
              </h3>
              <p className="text-[11px] text-[#71849A]">
                Total aggregated technician hours per calendar month
              </p>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/30">
              Annual Totals
            </span>
          </div>

          <div className="h-56 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#71849A' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#71849A' }} axisLine={false} tickLine={false} />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-[#08294A] text-white px-2.5 py-1.5 rounded-lg text-xs shadow-md border border-[#00B5A4]">
                          <span className="font-bold">{payload[0].payload.fullName}:</span>{' '}
                          <span className="font-extrabold text-[#27C6B8]">{payload[0].value} hrs</span>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="hours" fill="#00B5A4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Weekly Workload Trend Line (52 Weeks) */}
        <div className="bg-white rounded-xl border border-[#CBD5E1] p-4 sm:p-5 shadow-[0_2px_8px_rgba(25,59,112,0.04)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
            <div>
              <h3 className="text-sm font-extrabold text-[#102747]">
                Weekly Workload Trend Line (W1–W52)
              </h3>
              <p className="text-[11px] text-[#71849A]">
                52-week planned hours against a 28 h reference line
              </p>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              Capacity Tracked
            </span>
          </div>

          <div className="h-56 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorHours" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#008F87" stopOpacity={0.85} />
                    <stop offset="95%" stopColor="#68E0D6" stopOpacity={0.15} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="week" tick={{ fontSize: 9, fill: '#71849A' }} interval={3} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#71849A' }} axisLine={false} tickLine={false} />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-[#08294A] text-white px-2.5 py-1.5 rounded-lg text-xs shadow-md border border-[#27C6B8]">
                          <span className="font-bold">{payload[0].payload.week}:</span>{' '}
                          <span className="font-extrabold text-[#27C6B8]">{payload[0].value} hrs</span>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area type="monotone" dataKey="hours" stroke="#008F87" strokeWidth={2} fillOpacity={1} fill="url(#colorHours)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 6. Trade-wise Workload Comparison & Top 5 Busiest Weeks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Trade-wise Workload Breakdown */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-[#CBD5E1] p-4 sm:p-5 shadow-[0_2px_8px_rgba(25,59,112,0.04)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
            <div>
              <h3 className="text-sm font-extrabold text-[#102747]">
                Trade-Wise Workload Comparison
              </h3>
              <p className="text-[11px] text-[#71849A]">
                Total annual hours distribution across the 6 trade disciplines
              </p>
            </div>
            <span className="text-xs font-mono text-[#71849A]">6 Disciplines</span>
          </div>

          <div className="space-y-3 pt-1">
            {tradeComparisonData.map((item, idx) => {
              const maxHours = tradeComparisonData[0]?.hours || 1;
              const percent = Math.round((item.hours / maxHours) * 100);

              return (
                <div key={item.trade} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#102747]">
                    <span className="flex items-center gap-2">
                      <span className="w-5 text-center text-[#71849A] font-mono text-[11px]">
                        #{idx + 1}
                      </span>
                      <span>{item.trade}</span>
                    </span>
                    <span className="text-[#008F87] font-black">
                      {item.hours} hrs <span className="text-[10px] text-[#71849A] font-normal font-mono">({item.occurrences} jobs)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        idx === 0 && 'bg-[#008F87]',
                        idx === 1 && 'bg-[#1493B8]',
                        idx === 2 && 'bg-[#27C6B8]',
                        idx >= 3 && 'bg-[#68E0D6]'
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top 5 Busiest Weeks Card */}
        <div className="bg-white rounded-xl border border-[#CBD5E1] p-4 sm:p-5 shadow-[0_2px_8px_rgba(25,59,112,0.04)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
            <div>
              <h3 className="text-sm font-extrabold text-[#102747]">Top 5 Busiest Weeks</h3>
              <p className="text-[11px] text-[#71849A]">Annual peak maintenance load</p>
            </div>
            <Flame className="w-4 h-4 text-[#008F87]" />
          </div>

          <div className="space-y-2 pt-1">
            {top5BusiestWeeks.map((item, _idx) => (
              <div
                key={item.week}
                className="flex items-center justify-between p-2.5 rounded-lg border border-[#E5EEF5] bg-[#F8FAFC] hover:bg-[#F1F5F9] transition"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 min-w-[36px] h-7 rounded-lg bg-[#008F87] text-white text-xs font-black flex items-center justify-center shrink-0 shadow-2xs tracking-wide">
                    W{item.week}
                  </span>
                  <div>
                    <div className="text-xs font-bold text-[#102747]">
                      Week {item.week} • {item.monthName}
                    </div>
                    <div className="text-[10px] text-[#71849A]">
                      {item.tradeCount} trades active {item.statutory && '• Statutory audit'}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-black text-[#008F87]">{item.hours} hrs</span>
                  <span className="block text-[9px] text-[#1493B8] font-bold">PEAK LOAD</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {toastMessage && (
        <Toast
          message={toastMessage}
          type="info"
          onClose={() => setToastMessage(null)}
        />
      )}
    </div>
  );
};
