import React, { useState, useEffect } from 'react';
import {
  Building2,
  Users,
  Layers,
  DollarSign,
  BarChart2,
  ArrowRight,
  Zap,
  Send,
  CalendarCheck,
  FileText,
  MapPin,
  Receipt,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  fetchSchemes,
  fetchStrataDashboard,
  apiErrorMessage,
  type ApiDashboardData,
  type ApiSchemeItem,
} from '../../services/api/vertexApi';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useNavigate } from 'react-router-dom';
import { useSignedInUser } from '../../services/auth/useSignedInUser';

const RANGE_MONTHS: Record<'6M' | '1Y' | '2Y', number> = { '6M': 6, '1Y': 12, '2Y': 24 };
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym: string, withYear: boolean) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]}${withYear ? ` '${ym.slice(2, 4)}` : ''}`;
const HEALTH_COLOURS = { healthy: '#008F87', attention: '#27C6B8', critical: '#E5484D' } as const;
const HEALTH_TEXT = { healthy: 'Healthy', attention: 'Attention', critical: 'Critical' } as const;
const HEALTH_BADGE = {
  healthy: 'bg-[#E8FAF2] text-[#00A878] border-[#B6F0D8]',
  attention: 'bg-amber-50 text-amber-800 border-amber-200',
  critical: 'bg-rose-50 text-rose-700 border-rose-200',
} as const;
const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString()}`;
const compactDollars = (cents: number) => {
  const d = cents / 100;
  return Math.abs(d) >= 1_000_000 ? `$${(d / 1_000_000).toFixed(1)}M` : Math.abs(d) >= 1_000 ? `$${(d / 1_000).toFixed(0)}K` : `$${Math.round(d)}`;
};

export const StrataDashboard: React.FC = () => {
  const navigate = useNavigate();
  const me = useSignedInUser();
  const [timeRange, setTimeRange] = useState<'6M' | '1Y' | '2Y'>('6M');
  const [schemes, setSchemes] = useState<ApiSchemeItem[]>([]);
  const [schemeId, setSchemeId] = useState<string>('');
  const [liveData, setLiveData] = useState<ApiDashboardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isLiveBackend = liveData !== null && loadError === null;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [schemeRows, dash] = await Promise.all([
          fetchSchemes(),
          fetchStrataDashboard(schemeId || undefined),
        ]);
        if (!active) return;
        setSchemes(schemeRows);
        setLiveData(dash);
        setLoadError(null);
      } catch (e) {
        if (!active) return;
        setLiveData(null);
        setLoadError(apiErrorMessage(e, 'The dashboard could not be loaded.'));
      }
    })();
    return () => {
      active = false;
    };
  }, [schemeId]);

  // Schemes the user can see (first page of GET /strata/schemes).
  const totalBuildingsDisplay = liveData ? String(liveData.kpis.totalSchemes) : '—';
  const totalOwnersDisplay = liveData ? liveData.kpis.totalOwners.toLocaleString() : '—';
  const health = liveData?.health ?? { healthy: 0, attention: 0, critical: 0 };
  const healthTotal = health.healthy + health.attention + health.critical;
  const healthyPct = healthTotal ? Math.round((health.healthy / healthTotal) * 100) : null;
  const donutData = (['healthy', 'attention', 'critical'] as const).map((k) => ({ name: HEALTH_TEXT[k], value: health[k], color: HEALTH_COLOURS[k] }));
  const chartMonths = liveData ? liveData.monthly.slice(-RANGE_MONTHS[timeRange]) : [];
  const chartData = chartMonths.map((m) => ({ month: monthLabel(m.month, timeRange !== '6M'), collected: m.collectedCents / 100, charged: m.chargedCents / 100 }));
  const buildings = liveData ? [...liveData.schemes].sort((a, b) => b.arrearsCents - a.arrearsCents || a.name.localeCompare(b.name)).slice(0, 3) : [];
  const totalLotsDisplay = liveData ? liveData.kpis.totalLots.toLocaleString() : '—';
  const arrearsDisplay = liveData ? `$${Math.round(liveData.kpis.arrearsTotalCents / 100).toLocaleString()}` : '—';
  const collectionRateDisplay = liveData ? `${liveData.kpis.paidInFullPct.toFixed(0)}% of lots paid in full` : '';

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto select-none">

      {/* 1. Hero Banner */}
      <div className="relative w-full h-[170px] min-h-[170px] rounded-2xl overflow-hidden border border-[#D5E5F2] shadow-[0_2px_8px_rgba(8,41,74,0.04)] flex items-center justify-between bg-white">
        {/* Right Background Image */}
        <img
          src="/assets/user-hero-banner.jpg"
          alt="Building Architecture"
          className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none select-none"
        />

        {/* Smooth white-to-transparent gradient overlay on left for crisp typography */}
        <div className="absolute inset-0 bg-gradient-to-r from-white via-white/85 to-transparent pointer-events-none w-[65%]" />

        {/* Content on Left */}
        <div className="relative z-10 pl-6 sm:pl-8 py-4 flex flex-col justify-start max-w-[70%] sm:max-w-[60%]">
          <div className="flex items-stretch gap-3">
            {/* Vertical Teal Line */}
            <div className="w-[3.5px] bg-[#00B5A4] rounded-full shrink-0 shadow-[0_0_6px_rgba(0,181,164,0.3)]" />

            <div className="flex flex-col">
              <span className="text-[11px] font-bold tracking-[0.14em] text-[#008F87] uppercase font-sans">
                WELCOME BACK{me ? `, ${me.name.split(' ')[0].toUpperCase()}` : ''}!
              </span>

              <h1 className="text-xl sm:text-[23px] font-black text-[#102747] tracking-tight leading-[1.25] mt-1 font-sans">
                Smarter Building Management.
                <br />
                <span className="text-[#102747]">A More Connected Community.</span>
              </h1>
            </div>
          </div>

          <p className="text-xs text-[#5A7184] font-medium mt-2 pl-[16px] font-sans">
            Manage. Maintain. Grow — with Vertex.
          </p>
        </div>

        {/* Backend Status & Scheme Filter */}
        <div className="relative z-10 pr-5 self-start pt-4 hidden sm:flex items-center gap-2">
          {schemes.length > 0 && (
            <select
              aria-label="Filter by scheme"
              value={schemeId}
              onChange={(e) => setSchemeId(e.target.value)}
              className="rounded-lg border border-[#D5E5F2] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#102747] font-sans shadow-sm"
            >
              <option value="">All schemes</option>
              {schemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border shadow-sm font-sans ${
              isLiveBackend
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-white/90 text-[#102747] border-[#D5E5F2]'
            }`}
          >
            {isLiveBackend ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3 text-amber-500" />}
            {isLiveBackend ? 'Live data' : loadError ? 'Not connected' : 'Loading…'}
          </span>
        </div>
      </div>

      {loadError && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError}
        </p>
      )}

      {/* 2. Row of 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: 12 Total Buildings */}
        <div className="bg-white rounded-2xl border border-[#E5EEF5] p-4 shadow-[0_2px_6px_rgba(8,41,74,0.02)] hover:border-[#00B5A4]/40 transition-all flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC]">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">
                  {totalBuildingsDisplay}
                </div>
                <div className="text-xs font-semibold text-[#102747] mt-1 font-sans">
                  Total Buildings
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#F0F5FA] flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-[#102747] leading-tight">
              Schemes you can access
            </span>
          </div>
        </div>

        {/* Card 2: Total Owners (current owners on the strata roll) */}
        <div className="bg-white rounded-2xl border border-[#E5EEF5] p-4 shadow-[0_2px_6px_rgba(8,41,74,0.02)] hover:border-[#00B5A4]/40 transition-all flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC]">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">
                  {totalOwnersDisplay}
                </div>
                <div className="text-xs font-semibold text-[#102747] mt-1 font-sans">
                  Total Owners
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#F0F5FA] flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-[#102747] leading-tight">
              Current owners on the strata roll
            </span>
          </div>
        </div>

        {/* Card 3: 480 Total Lots */}
        <div className="bg-white rounded-2xl border border-[#E5EEF5] p-4 shadow-[0_2px_6px_rgba(8,41,74,0.02)] hover:border-[#00B5A4]/40 transition-all flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC]">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">
                  {totalLotsDisplay}
                </div>
                <div className="text-xs font-semibold text-[#102747] mt-1 font-sans">
                  Total Lots
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#F0F5FA] flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-[#102747] leading-tight">
              Across your schemes
            </span>
          </div>
        </div>

        {/* Card 4: $245K Outstanding Levies */}
        <div className="bg-white rounded-2xl border border-[#E5EEF5] p-4 shadow-[0_2px_6px_rgba(8,41,74,0.02)] hover:border-[#00B5A4]/40 transition-all flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC]">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <div className="text-2xl font-black text-[#102747] tracking-tight leading-none font-sans">
                  {arrearsDisplay}
                </div>
                <div className="text-xs font-semibold text-[#102747] mt-1 font-sans">
                  Outstanding Levies
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#F0F5FA] flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-[#102747] leading-tight">
              {collectionRateDisplay}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Bottom Row: 2 Cards (Portfolio Overview & Strata Performance) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card 1: Portfolio Overview (Left 4 cols) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5EEF5] p-5 shadow-[0_2px_6px_rgba(8,41,74,0.02)] flex flex-col justify-between">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[#F0F5FA]">
            <div className="flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-[#00B5A4]" />
              <h2 className="text-sm font-bold text-[#102747] font-sans">
                Portfolio Overview
              </h2>
            </div>
            <button
              onClick={() => navigate('/app/property/schemes')}
              className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition cursor-pointer"
            >
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Donut Chart with Centered Health % and Legend on Right */}
          <div className="py-4 flex items-center justify-start gap-5">
            {/* Donut Circle */}
            <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={65}
                    startAngle={90}
                    endAngle={-270}
                    dataKey="value"
                    strokeWidth={0}
                  >
                    {donutData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>

              {/* Text inside the Donut */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-black text-[#102747] font-sans leading-none">
                  {healthyPct === null ? '—' : `${healthyPct}%`}
                </span>
                <span className="text-[10px] font-semibold text-[#71849A] mt-1">
                  Portfolio Health
                </span>
              </div>
            </div>

            {/* Legend on Right */}
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-6">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#008F87] shrink-0" />
                  <span className="font-semibold text-[#334B68]">Healthy</span>
                </div>
                <span className="font-bold text-[#102747] font-mono">{health.healthy}</span>
              </div>

              <div className="flex items-center justify-between gap-6">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#27C6B8] shrink-0" />
                  <span className="font-semibold text-[#334B68]">Attention</span>
                </div>
                <span className="font-bold text-[#102747] font-mono">{health.attention}</span>
              </div>

              <div className="flex items-center justify-between gap-6">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E5484D] shrink-0" />
                  <span className="font-semibold text-[#334B68]">Critical</span>
                </div>
                <span className="font-bold text-[#102747] font-mono">{health.critical}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Strata Performance (Right 8 cols) */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E5EEF5] p-5 shadow-[0_2px_6px_rgba(8,41,74,0.02)] flex flex-col justify-between">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
            <div>
              <h2 className="text-sm font-bold text-[#008F87] pb-1 border-b-2 border-[#00B5A4] font-sans">
                Strata Performance
              </h2>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-5 text-xs font-sans">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#008F87] shrink-0" />
                <span className="text-[#334B68] font-semibold text-[11px]">Collected</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#27C6B8] shrink-0" />
                <span className="text-[#334B68] font-semibold text-[11px]">Levies due</span>
              </div>
            </div>

            {/* Time Filter Pills */}
            <div className="flex items-center gap-1 bg-[#F4F8FC] p-0.5 rounded-lg border border-[#E5EEF5]">
              {(['6M', '1Y', '2Y'] as const).map((range) => (
                <button
                  key={range}
                  onClick={() => setTimeRange(range)}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${timeRange === range
                    ? 'bg-white text-[#102747] shadow-2xs border border-[#CBD5E1]'
                    : 'text-[#71849A] hover:text-[#102747]'
                    }`}
                >
                  {range}
                </button>
              ))}
            </div>
          </div>

          {/* Area Chart Canvas */}
          <div className="h-48 w-full pt-3 relative">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                key={timeRange}
                data={chartData}
                margin={{ top: 10, right: 15, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="collectedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#008F87" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#008F87" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="targetGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#27C6B8" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#27C6B8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>

                <CartesianGrid strokeDasharray="0 0" vertical={false} stroke="#F0F5FA" />

                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#71849A', fontSize: 11, fontWeight: 600 }}
                  dy={6}
                />

                <YAxis
                  axisLine={false}
                  width={56}
                  tickLine={false}
                  tick={{ fill: '#71849A', fontSize: 11, fontWeight: 600 }}
                  tickFormatter={(v: number) => compactDollars(v * 100)}
                />

                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '8px',
                    border: '1px solid #D5E5F2',
                    boxShadow: '0 4px 12px rgba(8, 41, 74, 0.08)',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#102747',
                  }}
                  formatter={(value, name) => [dollars(Number(value) * 100), name === 'collected' ? 'Collected' : 'Levies due']}
                />

                <Area
                  type="monotone"
                  dataKey="collected"
                  stroke="#008F87"
                  strokeWidth={2.5}
                  fill="url(#collectedGrad)"
                  dot={{ stroke: '#008F87', strokeWidth: 2, fill: '#FFFFFF', r: 3.5 }}
                  activeDot={{ r: 5, fill: '#008F87', stroke: '#FFFFFF', strokeWidth: 2 }}
                />

                <Area
                  type="monotone"
                  dataKey="charged"
                  stroke="#27C6B8"
                  strokeWidth={2.5}
                  fill="url(#targetGrad)"
                  dot={{ stroke: '#27C6B8', strokeWidth: 2, fill: '#FFFFFF', r: 3.5 }}
                  activeDot={{ r: 5, fill: '#27C6B8', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4. Bottom Row: Your Buildings & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Your Buildings (Left) */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5EEF5] p-5 shadow-[0_2px_6px_rgba(8,41,74,0.02)] flex flex-col justify-between">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[#F0F5FA]">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#00B5A4]" />
              <h2 className="text-sm font-bold text-[#102747] font-sans">
                Your Buildings
              </h2>
            </div>
            <button
              onClick={() => navigate('/app/property/schemes')}
              className="text-xs font-bold text-[#00B5A4] hover:text-[#008F87] flex items-center gap-1 transition cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Schemes, most arrears first (GET /strata/dashboard schemes) */}
          <div className="pt-3 space-y-2.5 flex-1">
            {liveData && buildings.length === 0 && <p className="text-xs text-[#71849A]">No schemes in your portfolio yet.</p>}
            {!liveData && !loadError && <p className="text-xs text-[#71849A]">Loading…</p>}
            {buildings.map((b) => (
              <button
                key={b.schemeId}
                type="button"
                onClick={() => navigate('/app/property/schemes')}
                className="w-full text-left flex items-center gap-3 rounded-xl border border-[#F0F5FA] px-3 py-2.5 hover:border-[#00B5A4]/40 transition group"
              >
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[#E6F8F6] text-[#00B5A4] border border-[#C8F0EC]">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-[#102747] font-sans group-hover:text-[#00B5A4] transition truncate">{b.name}</h3>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${HEALTH_BADGE[b.health]}`}>{HEALTH_TEXT[b.health]}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#71849A] mt-0.5 font-medium truncate">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {b.registrationNo}
                      {b.suburb ? ` · ${b.suburb}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 mt-1.5 text-[11px] text-[#334B68]">
                    <span>
                      <strong className="font-mono text-[#102747]">{b.totalLots}</strong> lots
                    </span>
                    <span>
                      <strong className="font-mono text-[#102747]">{b.lotsInArrears}</strong> in arrears
                    </span>
                    <span>
                      <strong className="font-mono text-[#102747]">{dollars(b.outstandingCents)}</strong> owing
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Quick Actions (Right) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5EEF5] p-5 shadow-[0_2px_6px_rgba(8,41,74,0.02)] flex flex-col justify-between">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[#F0F5FA]">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#00B5A4]" />
              <h2 className="text-sm font-bold text-[#102747] font-sans">
                Quick Actions
              </h2>
            </div>
          </div>

          {/* Quick Action Tiles */}
          <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              {
                title: 'Strata\nRoll',
                icon: Layers,
                to: '/app/property/roll',
              },
              {
                title: 'Issue\nLevies',
                icon: Receipt,
                to: '/app/finance/levies',
              },
              {
                title: 'Broadcast\nNotice',
                icon: Send,
                to: '/app/communication/comms',
              },
              {
                title: 'Schedule\nMeeting',
                icon: CalendarCheck,
                to: '/app/operations/meetings',
              },
              {
                title: 'Insurance &\nCompliance',
                icon: ShieldCheck,
                to: '/app/property/compliance',
              },
              {
                title: 'Strata\nReports',
                icon: FileText,
                to: '/app/reports/statements',
              },
            ].map((action, idx) => {
              const Icon = action.icon;
              return (
                <button
                  key={idx}
                  onClick={() => navigate(action.to)}
                  className="flex flex-col items-center justify-center gap-2.5 px-2.5 py-3.5 rounded-2xl bg-[#F8FAFD] hover:bg-white border border-[#E5EEF5] hover:border-[#00B5A4]/60 active:border-[#008F87] shadow-[0_1px_2px_rgba(8,41,74,0.02)] hover:shadow-[0_6px_16px_rgba(0,181,164,0.12)] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer group text-center min-h-[108px]"
                  title={`Navigate to ${action.title.replace('\n', ' ')}`}
                >
                  <div className="w-9 h-9 rounded-xl bg-[#E6F8F6] border border-[#C8F0EC] text-[#00B5A4] group-hover:bg-[#00B5A4] group-hover:text-white group-hover:border-[#00B5A4] flex items-center justify-center transition-colors shrink-0">
                    <Icon className="w-4.5 h-4.5 transition-transform group-hover:scale-105" />
                  </div>
                  <span className="text-[11.5px] font-bold text-[#102747] group-hover:text-[#008F87] transition-colors leading-snug whitespace-pre-line font-sans">
                    {action.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

