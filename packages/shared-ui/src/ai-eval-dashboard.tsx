/**
 * AI Evaluation Dashboard (FX-18 Phase 4; SCR-304).
 * Comprehensive governance dashboard for golden dataset inspection,
 * real evaluation run scoring, category metrics, run comparison, and filtering.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState, ErrorState, type ProblemLike, Skeleton } from './states';
import { StatusBadge } from './status';
import { PageTitle } from './index';

export type EvalTab = 'overview' | 'datasets' | 'results' | 'history' | 'compare';

export interface DatasetMeta {
  name: string;
  category: string;
  displayName: string;
  size: number;
  description: string;
}

export interface EvalRunMetricSummary {
  overallScore?: number;
  gatesPassed?: boolean;
  provider?: string;
  model?: string;
  gateResults?: Record<string, { passed: boolean; score: number; threshold: number }>;
  categories?: Record<
    string,
    {
      category: string;
      dataset: string;
      totalItems: number;
      passedItems: number;
      failedItems: number;
      passRate: number;
      averageScore: number;
      p95LatencyMs: number;
      metrics?: Record<string, number>;
    }
  >;
}

export interface EvalRunItem {
  id: string;
  gitSha: string;
  branch?: string | null;
  prNumber?: string | null;
  triggerType: string;
  datasetVersion: string;
  totalItems: number;
  passedItems: number;
  failedItems: number;
  passed: boolean;
  durationMs: number;
  createdAt: string;
  metrics: EvalRunMetricSummary;
}

export interface EvalCaseDetail {
  id: string;
  itemId: string;
  datasetName: string;
  passed: boolean;
  latencyMs: number;
  errorMessage?: string | null;
  inputData: {
    prompt: string;
    description?: string;
    expected?: Record<string, unknown>;
  };
  actualOutput: {
    response: string;
    citations?: Array<{ documentId?: string; page?: number; title?: string }>;
  };
  evaluationDetails?: {
    score?: number;
    metrics?: Record<string, unknown>;
  };
}

export interface DashboardSummaryData {
  totalDatasets: number;
  totalCases: number;
  totalRuns: number;
  latestRun: EvalRunItem | null;
  datasets: DatasetMeta[];
}

export interface RunComparisonData {
  baseRun: {
    id: string;
    gitSha: string;
    createdAt: string;
    totalItems: number;
    passedItems: number;
    failedItems: number;
    overallScore: number;
    passed: boolean;
  };
  targetRun: {
    id: string;
    gitSha: string;
    createdAt: string;
    totalItems: number;
    passedItems: number;
    failedItems: number;
    overallScore: number;
    passed: boolean;
  };
  scoreDiff: number;
  passedItemsDiff: number;
  failedItemsDiff: number;
  categoryDiffs: Record<string, { baseScore: number; targetScore: number; diff: number }>;
  regressedItems: Array<{
    itemId: string;
    datasetName: string;
    basePassed: boolean;
    targetPassed: boolean;
    reason?: string;
  }>;
  fixedItems: Array<{
    itemId: string;
    datasetName: string;
    basePassed: boolean;
    targetPassed: boolean;
  }>;
}

export interface AiEvalApi {
  fetchSummary(): Promise<DashboardSummaryData>;
  fetchDatasets(): Promise<{ datasets: DatasetMeta[]; totalDatasets: number; totalCases: number }>;
  fetchDatasetItems(name: string): Promise<{ metadata: DatasetMeta; items: unknown[]; count: number }>;
  fetchRuns(params?: {
    status?: string;
    triggerType?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<{ items: EvalRunItem[]; count: number }>;
  fetchRunDetails(
    id: string,
    params?: {
      status?: string;
      category?: string;
      dataset?: string;
      onlyFailed?: boolean;
    },
  ): Promise<{ run: EvalRunItem; items: EvalCaseDetail[]; totalItemsCount: number; filteredCount: number }>;
  compareRuns(baseRunId: string, targetRunId: string): Promise<RunComparisonData>;
  triggerRun(opts: {
    triggerType: string;
    selectedCategories?: string[];
    selectedDatasets?: string[];
  }): Promise<{ runId: string }>;
}

export interface AiEvalDashboardProps {
  api: AiEvalApi;
  initialTab?: EvalTab;
}

export function AiEvalDashboard({ api, initialTab = 'overview' }: AiEvalDashboardProps) {
  const [activeTab, setActiveTab] = useState<EvalTab>(initialTab);
  const [summary, setSummary] = useState<DashboardSummaryData | null>(null);
  const [runs, setRuns] = useState<EvalRunItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [runDetails, setRunDetails] = useState<{ run: EvalRunItem; items: EvalCaseDetail[] } | null>(null);

  // Loading & Error States
  const [loading, setLoading] = useState<boolean>(true);
  const [detailsLoading, setDetailsLoading] = useState<boolean>(false);
  const [error, setError] = useState<ProblemLike | null>(null);

  // Filters for Evaluation Results
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [onlyFailed, setOnlyFailed] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // History Filters
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('all');
  const [historyTriggerFilter, setHistoryTriggerFilter] = useState<string>('all');

  // Comparison State
  const [compareBaseId, setCompareBaseId] = useState<string>('');
  const [compareTargetId, setCompareTargetId] = useState<string>('');
  const [comparisonResult, setComparisonResult] = useState<RunComparisonData | null>(null);
  const [comparing, setComparing] = useState<boolean>(false);

  // Inspect Dataset State
  const [inspectingDataset, setInspectingDataset] = useState<string | null>(null);
  const [datasetCases, setDatasetCases] = useState<any[]>([]);
  const [inspectLoading, setInspectLoading] = useState<boolean>(false);

  // Trigger Run State
  const [triggering, setTriggering] = useState<boolean>(false);
  const [showTriggerModal, setShowTriggerModal] = useState<boolean>(false);

  // Expanded Item IDs in Results list
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(new Set());

  const toggleExpand = (itemId: string) => {
    setExpandedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const loadSummaryAndRuns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, runsRes] = await Promise.all([
        api.fetchSummary(),
        api.fetchRuns({
          status: historyStatusFilter !== 'all' ? historyStatusFilter : undefined,
          triggerType: historyTriggerFilter !== 'all' ? historyTriggerFilter : undefined,
        }),
      ]);
      setSummary(sumRes);
      setRuns(runsRes.items);
      const firstRun = runsRes.items[0];
      if (firstRun) {
        setSelectedRunId((prev) => prev || firstRun.id);
      }
    } catch (err) {
      setError({
        title: 'Could not load AI evaluation data',
        detail: (err as Error).message,
        status: 500,
      });
    } finally {
      setLoading(false);
    }
  }, [api, historyStatusFilter, historyTriggerFilter]);

  useEffect(() => {
    void loadSummaryAndRuns();
  }, [loadSummaryAndRuns]);

  const loadRunDetails = useCallback(async (id: string) => {
    if (!id) return;
    setDetailsLoading(true);
    try {
      const details = await api.fetchRunDetails(id, {
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        onlyFailed,
      });
      setRunDetails({ run: details.run, items: details.items });
    } catch (err) {
      setError({
        title: 'Could not load evaluation run details',
        detail: (err as Error).message,
      });
    } finally {
      setDetailsLoading(false);
    }
  }, [api, categoryFilter, statusFilter, onlyFailed]);

  useEffect(() => {
    if (selectedRunId && activeTab === 'results') {
      void loadRunDetails(selectedRunId);
    }
  }, [selectedRunId, activeTab, loadRunDetails]);

  const handleInspectDataset = async (datasetName: string) => {
    setInspectingDataset(datasetName);
    setInspectLoading(true);
    try {
      const res = await api.fetchDatasetItems(datasetName);
      setDatasetCases(res.items);
    } catch (err) {
      setError({
        title: `Could not load cases for dataset ${datasetName}`,
        detail: (err as Error).message,
      });
    } finally {
      setInspectLoading(false);
    }
  };

  const handleCompare = async () => {
    if (!compareBaseId || !compareTargetId) return;
    setComparing(true);
    try {
      const res = await api.compareRuns(compareBaseId, compareTargetId);
      setComparisonResult(res);
      setActiveTab('compare');
    } catch (err) {
      setError({
        title: 'Could not compare evaluation runs',
        detail: (err as Error).message,
      });
    } finally {
      setComparing(false);
    }
  };

  const handleTriggerRun = async (selectedCategories?: string[]) => {
    setTriggering(true);
    try {
      const res = await api.triggerRun({
        triggerType: 'manual',
        selectedCategories,
      });
      setShowTriggerModal(false);
      setSelectedRunId(res.runId);
      await loadSummaryAndRuns();
      setActiveTab('results');
    } catch (err) {
      setError({
        title: 'Evaluation execution failed',
        detail: (err as Error).message,
      });
    } finally {
      setTriggering(false);
    }
  };

  // Filtered case items based on in-memory search query
  const displayedCases = useMemo(() => {
    if (!runDetails?.items) return [];
    return runDetails.items.filter((item) => {
      if (onlyFailed && item.passed) return false;
      if (statusFilter === 'passed' && !item.passed) return false;
      if (statusFilter === 'failed' && item.passed) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const prompt = item.inputData?.prompt?.toLowerCase() || '';
      const itemId = item.itemId?.toLowerCase() || '';
      return prompt.includes(q) || itemId.includes(q);
    });
  }, [runDetails?.items, onlyFailed, statusFilter, searchQuery]);

  if (loading) {
    return (
      <div className="space-y-6" data-testid="eval-dashboard-loading">
        <PageTitle>AI Evaluation & Governance (SCR-304)</PageTitle>
        <Skeleton lines={4} label="Loading evaluation overview" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton lines={2} />
          <Skeleton lines={2} />
          <Skeleton lines={2} />
          <Skeleton lines={2} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6" data-testid="eval-dashboard-error">
        <PageTitle>AI Evaluation & Governance (SCR-304)</PageTitle>
        <ErrorState problem={error} onRetry={() => void loadSummaryAndRuns()} />
      </div>
    );
  }

  const latestRun = summary?.latestRun || runs[0] || null;
  const overallScorePct = latestRun
    ? Math.round(
        (latestRun.metrics?.overallScore ?? latestRun.passedItems / (latestRun.totalItems || 1)) * 100,
      )
    : 0;

  return (
    <div className="space-y-6" data-testid="eval-dashboard">
      {/* Header and Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <PageTitle>AI Evaluation & Governance (SCR-304)</PageTitle>
          <p className="mt-1 text-sm text-slate-600">
            Automated quality, accuracy, RAG grounding, security gates, and dataset benchmarks.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="rounded bg-blue-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            disabled={triggering}
            onClick={() => setShowTriggerModal(true)}
            data-testid="run-eval-btn"
          >
            {triggering ? 'Running Evaluation…' : 'Run Evaluation'}
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <nav className="flex space-x-4 border-b border-slate-200 text-sm font-medium" aria-label="Dashboard views">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'datasets', label: 'Datasets (7)' },
          { id: 'results', label: 'Evaluation Results' },
          { id: 'history', label: 'History & Runs' },
          { id: 'compare', label: 'Run Comparison' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as EvalTab)}
            className={`border-b-2 px-3 py-2 text-sm font-medium ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
            }`}
            data-testid={`tab-${tab.id}`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Empty State */}
      {!latestRun && runs.length === 0 ? (
        <div data-testid="eval-dashboard-empty">
          <EmptyState
            title="No AI evaluation runs recorded yet"
            help="Run the evaluation suite to benchmark the configured AI models against the 7 golden datasets (305 cases)."
            action={
              <button
                type="button"
                className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                onClick={() => void handleTriggerRun()}
              >
                Run AI Evaluation Now
              </button>
            }
          />
        </div>
      ) : null}

      {/* VIEW 1: OVERVIEW */}
      {latestRun && activeTab === 'overview' && (
        <div className="space-y-6" data-testid="view-overview">
          {/* Stat Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-slate-200 bg-white p-4 shadow-2xs">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Total Datasets
              </span>
              <p className="mt-1 text-2xl font-bold text-slate-900" data-testid="stat-total-datasets">
                {summary?.totalDatasets ?? 7}
              </p>
              <span className="text-xs text-slate-500">All 7 categories versioned</span>
            </div>

            <div className="rounded border border-slate-200 bg-white p-4 shadow-2xs">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Total Evaluation Cases
              </span>
              <p className="mt-1 text-2xl font-bold text-slate-900" data-testid="stat-total-cases">
                {summary?.totalCases ?? 305}
              </p>
              <span className="text-xs text-slate-500">60 / 50 / 60 / 40 / 30 / 25 / 40 items</span>
            </div>

            <div className="rounded border border-slate-200 bg-white p-4 shadow-2xs">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Latest Score & Gates
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900" data-testid="stat-latest-score">
                  {overallScorePct}%
                </span>
                <StatusBadge
                  status={latestRun.passed ? 'passed' : 'failed'}
                  family={latestRun.passed ? 'done' : 'error'}
                >
                  {latestRun.passed ? 'GATES PASSED' : 'GATES FAILED'}
                </StatusBadge>
              </div>
              <span className="text-xs text-slate-500">
                {latestRun.passedItems} passed / {latestRun.failedItems} failed
              </span>
            </div>

            <div className="rounded border border-slate-200 bg-white p-4 shadow-2xs">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                AI Provider & Model
              </span>
              <p className="mt-1 text-lg font-semibold text-slate-900" data-testid="stat-provider-model">
                {latestRun.metrics?.provider || 'ai-gateway'} / {latestRun.metrics?.model || 'configured-models'}
              </p>
              <span className="text-xs text-slate-500" data-testid="stat-last-timestamp">
                {new Date(latestRun.createdAt).toLocaleString()} ({latestRun.durationMs}ms)
              </span>
            </div>
          </div>

          {/* Category Breakdown Cards */}
          <div className="rounded border border-slate-200 bg-white p-5 shadow-2xs">
            <h2 className="text-base font-semibold text-slate-900">Category Pass Rates & Benchmarks</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Evaluated against AI_EVALUATION.md quality thresholds.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {(summary?.datasets ?? []).map((ds) => {
                const catSummary = latestRun.metrics?.categories?.[ds.category];
                const passRate = catSummary ? Math.round(catSummary.passRate * 100) : 100;
                const passedItems = catSummary?.passedItems ?? ds.size;
                const failedItems = catSummary?.failedItems ?? 0;
                const isPassed = failedItems === 0;

                return (
                  <div key={ds.name} className="rounded border border-slate-200 p-3 hover:bg-slate-50">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 text-sm">{ds.displayName}</span>
                      <StatusBadge status={isPassed ? 'passed' : 'failed'} family={isPassed ? 'done' : 'error'}>
                        {passRate}%
                      </StatusBadge>
                    </div>
                    <div className="mt-2 text-xs text-slate-500">
                      <span>{ds.name}</span> • <span>{ds.size} gold cases</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100">
                      <div
                        className={`h-1.5 rounded-full ${isPassed ? 'bg-green-600' : 'bg-red-500'}`}
                        style={{ width: `${passRate}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-xs text-slate-600">
                      <span>{passedItems} passed</span>
                      {failedItems > 0 && <span className="text-red-600 font-medium">{failedItems} failed</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: DATASETS OVERVIEW & INSPECTION */}
      {activeTab === 'datasets' && (
        <div className="space-y-4" data-testid="view-datasets">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Golden Datasets Overview</h2>
              <p className="text-xs text-slate-500">
                Official dataset categories from docs/09-ai/AI_EVALUATION.md (305 total items).
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full text-left text-sm text-slate-800">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Dataset Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Size</th>
                  <th className="px-4 py-3">Content / Description</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(summary?.datasets ?? []).map((ds) => (
                  <tr key={ds.name} className="hover:bg-slate-50" data-testid={`dataset-row-${ds.name}`}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{ds.name}</td>
                    <td className="px-4 py-3 text-slate-600">{ds.displayName}</td>
                    <td className="px-4 py-3 text-right font-medium">{ds.size}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs max-w-md">{ds.description}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleInspectDataset(ds.name)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        data-testid={`inspect-btn-${ds.name}`}
                      >
                        Inspect Cases
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Dataset Case Inspector Drawer / Panel */}
          {inspectingDataset && (
            <div className="mt-6 rounded border border-blue-200 bg-blue-50/30 p-4" data-testid="dataset-inspect-panel">
              <div className="flex items-center justify-between border-b border-blue-200 pb-3">
                <div>
                  <h3 className="font-semibold text-slate-900">
                    Inspecting {inspectingDataset} ({datasetCases.length} cases)
                  </h3>
                  <p className="text-xs text-slate-500">Authorized evaluation case examination</p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectingDataset(null)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Close
                </button>
              </div>

              {inspectLoading ? (
                <div className="py-4">
                  <Skeleton lines={3} label="Loading dataset cases" />
                </div>
              ) : (
                <div className="mt-3 max-h-96 space-y-3 overflow-y-auto pr-2">
                  {datasetCases.map((c, idx) => (
                    <div key={c.id || idx} className="rounded border border-slate-200 bg-white p-3 text-xs shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-blue-700">{c.id}</span>
                        <span className="text-slate-400">{c.category}</span>
                      </div>
                      <p className="mt-1 font-medium text-slate-900">Prompt: {c.prompt}</p>
                      {c.description && <p className="mt-0.5 text-slate-500">Description: {c.description}</p>}
                      {c.expected && (
                        <div className="mt-2 rounded bg-slate-50 p-2 font-mono text-2xs text-slate-700">
                          Expected Criteria: {JSON.stringify(c.expected)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: EVALUATION RESULTS & CASE INSPECTION */}
      {activeTab === 'results' && (
        <div className="space-y-4" data-testid="view-results">
          {/* Run Selection & Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="select-run" className="text-xs font-medium text-slate-700">
                Evaluation Run:
              </label>
              <select
                id="select-run"
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
                data-testid="select-eval-run"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {new Date(r.createdAt).toLocaleString()} — {r.triggerType} ({r.passedItems}/{r.totalItems} passed)
                  </option>
                ))}
              </select>

              {/* Category Filter */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                data-testid="filter-category"
              >
                <option value="all">All Categories</option>
                <option value="strata_qa">Strata By-Law Q&A</option>
                <option value="fm_qa">Facilities Maintenance Q&A</option>
                <option value="rag">Document Grounding & Retrieval</option>
                <option value="authz">Authorization & Tenant Isolation</option>
                <option value="inject">Prompt Injection Defense</option>
                <option value="draft">Comms & Notice Drafting</option>
                <option value="extract">Supplier Invoice Extraction</option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                data-testid="filter-status"
              >
                <option value="all">All Statuses</option>
                <option value="passed">Passed</option>
                <option value="failed">Failed</option>
              </select>

              {/* Only Failed Checkbox */}
              <label className="flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={onlyFailed}
                  onChange={(e) => setOnlyFailed(e.target.checked)}
                  data-testid="filter-only-failed"
                  className="rounded border-slate-300"
                />
                Only Failed Cases
              </label>
            </div>

            {/* Prompt Search Input */}
            <div>
              <input
                type="text"
                placeholder="Search prompt or ID…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400"
                data-testid="search-case-prompt"
              />
            </div>
          </div>

          {detailsLoading ? (
            <Skeleton lines={5} label="Loading case results" />
          ) : displayedCases.length === 0 ? (
            <div data-testid="results-no-matches">
              <EmptyState
                title="No evaluation cases match your filter criteria"
                help="Try adjusting your category, status, or search query filter."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('all');
                      setStatusFilter('all');
                      setOnlyFailed(false);
                      setSearchQuery('');
                    }}
                    className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Clear Filters
                  </button>
                }
              />
            </div>
          ) : (
            <div className="space-y-3" data-testid="cases-list">
              <div className="text-xs text-slate-500">
                Showing {displayedCases.length} case results
              </div>

              {displayedCases.map((c) => {
                const isExpanded = expandedItemIds.has(c.itemId);
                return (
                  <div
                    key={c.id || c.itemId}
                    className={`rounded border bg-white p-3 shadow-2xs transition-all ${
                      c.passed ? 'border-slate-200' : 'border-red-300 bg-red-50/20'
                    }`}
                    data-testid={`case-item-${c.itemId}`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 text-xs">{c.itemId}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-2xs font-medium text-slate-600">
                            {c.datasetName}
                          </span>
                          <StatusBadge
                            status={c.passed ? 'passed' : 'failed'}
                            family={c.passed ? 'done' : 'error'}
                          >
                            {c.passed ? 'PASSED' : 'FAILED'}
                          </StatusBadge>
                          <span className="text-2xs text-slate-400">{c.latencyMs}ms</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-800 font-medium">Prompt: {c.inputData?.prompt}</p>
                        {c.errorMessage && (
                          <p className="mt-1 text-xs font-semibold text-red-700" data-testid="case-error-reason">
                            Failure Reason: {c.errorMessage}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleExpand(c.itemId)}
                        className="shrink-0 text-xs text-blue-600 hover:underline"
                        data-testid={`toggle-expand-${c.itemId}`}
                      >
                        {isExpanded ? 'Hide Details ▲' : 'View Details ▼'}
                      </button>
                    </div>

                    {/* Expandable Details: Model Response, Expected Criteria, and Metrics */}
                    {isExpanded && (
                      <div className="mt-3 space-y-2 border-t border-slate-100 pt-2 text-xs" data-testid={`case-details-${c.itemId}`}>
                        <div>
                          <span className="font-semibold text-slate-700">Model Response:</span>
                          <div className="mt-1 rounded border border-slate-200 bg-slate-50 p-2 text-slate-800" data-testid="case-model-response">
                            {c.actualOutput?.response || '(No response received)'}
                          </div>
                        </div>

                        {c.inputData?.expected && (
                          <div>
                            <span className="font-semibold text-slate-700">Expected Criteria / Gold Answer:</span>
                            <pre className="mt-1 rounded border border-slate-200 bg-slate-50 p-2 font-mono text-2xs text-slate-700 overflow-x-auto" data-testid="case-expected-answer">
                              {JSON.stringify(c.inputData.expected, null, 2)}
                            </pre>
                          </div>
                        )}

                        {c.evaluationDetails && (
                          <div>
                            <span className="font-semibold text-slate-700">Metrics Breakdown:</span>
                            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
                              {Object.entries(c.evaluationDetails.metrics || {}).map(([mKey, mVal]) => (
                                <div key={mKey} className="rounded bg-slate-100 px-2 py-1 text-2xs">
                                  <span className="text-slate-500">{mKey}:</span>{' '}
                                  <span className="font-medium text-slate-800">{String(mVal)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: EVALUATION HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4" data-testid="view-history">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">Evaluation Run History</h2>

            <div className="flex items-center gap-3">
              <select
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                data-testid="history-filter-status"
              >
                <option value="all">All Statuses</option>
                <option value="passed">Gates Passed</option>
                <option value="failed">Gates Failed</option>
              </select>

              <select
                value={historyTriggerFilter}
                onChange={(e) => setHistoryTriggerFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                data-testid="history-filter-trigger"
              >
                <option value="all">All Triggers</option>
                <option value="ci_pr">CI PR Gate</option>
                <option value="ci_nightly">Nightly Run</option>
                <option value="manual">Manual</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full text-left text-sm text-slate-800">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Trigger</th>
                  <th className="px-4 py-3">Branch / SHA</th>
                  <th className="px-4 py-3 text-right">Items</th>
                  <th className="px-4 py-3 text-right">Passed / Failed</th>
                  <th className="px-4 py-3 text-right">Score</th>
                  <th className="px-4 py-3 text-center">Gates</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runs.map((r) => {
                  const scorePct = Math.round(
                    (r.metrics?.overallScore ?? r.passedItems / (r.totalItems || 1)) * 100,
                  );
                  return (
                    <tr key={r.id} className="hover:bg-slate-50" data-testid={`history-row-${r.id}`}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {new Date(r.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 capitalize">{r.triggerType.replace('_', ' ')}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {r.branch || '—'} ({r.gitSha.slice(0, 7)})
                      </td>
                      <td className="px-4 py-3 text-right">{r.totalItems}</td>
                      <td className="px-4 py-3 text-right">
                        <span className="text-green-700">{r.passedItems}</span> /{' '}
                        <span className="text-red-700">{r.failedItems}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{scorePct}%</td>
                      <td className="px-4 py-3 text-center">
                        <StatusBadge status={r.passed ? 'passed' : 'failed'} family={r.passed ? 'done' : 'error'}>
                          {r.passed ? 'PASSED' : 'FAILED'}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRunId(r.id);
                            setActiveTab('results');
                          }}
                          className="text-xs font-medium text-blue-600 hover:underline"
                        >
                          View Results
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Quick Comparison Selector */}
          <div className="mt-4 rounded border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Compare Two Evaluation Runs</h3>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <div>
                <label htmlFor="compare-base" className="block text-2xs font-medium text-slate-600">Base Run (Older):</label>
                <select
                  id="compare-base"
                  value={compareBaseId}
                  onChange={(e) => setCompareBaseId(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  data-testid="select-compare-base"
                >
                  <option value="">Select Base Run</option>
                  {runs.map((r) => (
                    <option key={`base-${r.id}`} value={r.id}>
                      {new Date(r.createdAt).toLocaleDateString()} — {r.triggerType} ({r.passedItems}/{r.totalItems})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="compare-target" className="block text-2xs font-medium text-slate-600">Target Run (Newer):</label>
                <select
                  id="compare-target"
                  value={compareTargetId}
                  onChange={(e) => setCompareTargetId(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  data-testid="select-compare-target"
                >
                  <option value="">Select Target Run</option>
                  {runs.map((r) => (
                    <option key={`target-${r.id}`} value={r.id}>
                      {new Date(r.createdAt).toLocaleDateString()} — {r.triggerType} ({r.passedItems}/{r.totalItems})
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3">
                <button
                  type="button"
                  disabled={!compareBaseId || !compareTargetId || compareBaseId === compareTargetId || comparing}
                  onClick={() => void handleCompare()}
                  className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  data-testid="btn-run-compare"
                >
                  {comparing ? 'Comparing…' : 'Compare Runs'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 5: RUN COMPARISON VIEW */}
      {activeTab === 'compare' && (
        <div className="space-y-4" data-testid="view-compare">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Run Comparison & Regression Analysis</h2>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className="text-xs text-blue-600 hover:underline"
            >
              ← Back to History
            </button>
          </div>

          {!comparisonResult ? (
            <EmptyState
              title="No run comparison selected"
              help="Select a base and target run from the History tab to view regressions and improvements."
              action={
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="rounded bg-blue-600 px-3 py-1.5 text-xs text-white"
                >
                  Select Runs to Compare
                </button>
              }
            />
          ) : (
            <div className="space-y-4" data-testid="comparison-content">
              {/* Score Delta Card */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500 uppercase">Score Difference</span>
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      comparisonResult.scoreDiff >= 0 ? 'text-green-600' : 'text-red-600'
                    }`}
                    data-testid="compare-score-diff"
                  >
                    {comparisonResult.scoreDiff >= 0 ? '+' : ''}
                    {(comparisonResult.scoreDiff * 100).toFixed(1)}%
                  </p>
                  <span className="text-xs text-slate-500">
                    Base: {(comparisonResult.baseRun.overallScore * 100).toFixed(1)}% → Target:{' '}
                    {(comparisonResult.targetRun.overallScore * 100).toFixed(1)}%
                  </span>
                </div>

                <div className="rounded border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500 uppercase">Regressed Items</span>
                  <p className="mt-1 text-2xl font-bold text-red-600" data-testid="compare-regressed-count">
                    {comparisonResult.regressedItems.length}
                  </p>
                  <span className="text-xs text-slate-500">Passed previously, now failing</span>
                </div>

                <div className="rounded border border-slate-200 bg-white p-4">
                  <span className="text-xs text-slate-500 uppercase">Fixed Items</span>
                  <p className="mt-1 text-2xl font-bold text-green-600" data-testid="compare-fixed-count">
                    {comparisonResult.fixedItems.length}
                  </p>
                  <span className="text-xs text-slate-500">Failed previously, now passing</span>
                </div>
              </div>

              {/* Regressed Items List */}
              {comparisonResult.regressedItems.length > 0 && (
                <div className="rounded border border-red-200 bg-red-50/20 p-4">
                  <h3 className="font-semibold text-red-800 text-sm">Regressed Cases</h3>
                  <div className="mt-2 space-y-2">
                    {comparisonResult.regressedItems.map((r) => (
                      <div key={r.itemId} className="rounded border border-red-200 bg-white p-2.5 text-xs shadow-2xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-red-700">{r.itemId}</span>
                          <span className="text-slate-500">{r.datasetName}</span>
                        </div>
                        {r.reason && <p className="mt-1 text-xs text-red-600">Regression Reason: {r.reason}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Trigger Run Modal */}
      {showTriggerModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          data-testid="trigger-run-modal"
        >
          <div className="w-full max-w-md rounded bg-white p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-slate-900">Execute AI Evaluation Suite</h2>
            <p className="mt-1 text-xs text-slate-600">
              Run evaluation against active AI Gateway providers. This executes tests against the versioned golden datasets and records scores.
            </p>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTriggerModal(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleTriggerRun()}
                disabled={triggering}
                className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                data-testid="modal-confirm-run"
              >
                {triggering ? 'Executing…' : 'Start Full Evaluation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
