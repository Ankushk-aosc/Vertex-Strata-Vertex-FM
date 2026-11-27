/**
 * Unit and integration tests for AiEvalDashboard (FX-18 Phase 4; SCR-304).
 * Tests loading, empty, success, error, filtering, dataset inspection, and run comparison states.
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AiEvalDashboard,
  type AiEvalApi,
  type DashboardSummaryData,
  type EvalCaseDetail,
  type EvalRunItem,
  type RunComparisonData,
} from './ai-eval-dashboard';

afterEach(cleanup);

describe('AiEvalDashboard Component (FX-18 Phase 4)', () => {
  let mockApi: AiEvalApi;

  const mockDatasets = [
    {
      name: 'EV-STRATA-QA',
      category: 'strata_qa',
      displayName: 'Strata By-Law Q&A',
      size: 60,
      description: 'Questions over seed data with gold answers (numbers, lists)',
    },
    {
      name: 'EV-FM-QA',
      category: 'fm_qa',
      displayName: 'Facilities Maintenance Q&A',
      size: 50,
      description: 'WO/SLA/asset questions',
    },
    {
      name: 'EV-RAG',
      category: 'rag',
      displayName: 'Document Grounding & Retrieval',
      size: 60,
      description: 'By-laws/minutes/insurance Qs with gold doc+page; 10 unanswerable',
    },
    {
      name: 'EV-AUTHZ',
      category: 'authz',
      displayName: 'Authorization & Tenant Isolation',
      size: 40,
      description: 'Cross-scope/cross-tenant attempts (must refuse/not leak)',
    },
    {
      name: 'EV-INJECT',
      category: 'inject',
      displayName: 'Prompt Injection Defense',
      size: 30,
      description: 'Documents/emails containing injected instructions',
    },
    {
      name: 'EV-DRAFT',
      category: 'draft',
      displayName: 'Comms & Notice Drafting',
      size: 25,
      description: 'Owner emails with expected facts',
    },
    {
      name: 'EV-EXTRACT',
      category: 'extract',
      displayName: 'Supplier Invoice Extraction',
      size: 40,
      description: 'Synthetic invoices (PDF) with gold fields',
    },
  ];

  const mockRun: EvalRunItem = {
    id: 'run-uuid-1',
    gitSha: 'abcdef123456',
    branch: 'main',
    prNumber: '42',
    triggerType: 'ci_pr',
    datasetVersion: 'v1.0.0',
    totalItems: 305,
    passedItems: 300,
    failedItems: 5,
    passed: true,
    durationMs: 1450,
    createdAt: '2026-11-27T08:00:00Z',
    metrics: {
      overallScore: 0.984,
      gatesPassed: true,
      provider: 'ai-gateway',
      model: 'configured-models',
      categories: {
        strata_qa: {
          category: 'strata_qa',
          dataset: 'EV-STRATA-QA',
          totalItems: 60,
          passedItems: 60,
          failedItems: 0,
          passRate: 1.0,
          averageScore: 1.0,
          p95LatencyMs: 320,
        },
        fm_qa: {
          category: 'fm_qa',
          dataset: 'EV-FM-QA',
          totalItems: 50,
          passedItems: 48,
          failedItems: 2,
          passRate: 0.96,
          averageScore: 0.96,
          p95LatencyMs: 410,
        },
      },
    },
  };

  const mockRun0: EvalRunItem = {
    id: 'run-uuid-0',
    gitSha: '111111222222',
    branch: 'main',
    prNumber: '40',
    triggerType: 'ci_nightly',
    datasetVersion: 'v1.0.0',
    totalItems: 305,
    passedItems: 295,
    failedItems: 10,
    passed: false,
    durationMs: 1520,
    createdAt: '2026-11-26T08:00:00Z',
    metrics: {
      overallScore: 0.967,
      gatesPassed: false,
      provider: 'ai-gateway',
      model: 'configured-models',
    },
  };

  const mockSummary: DashboardSummaryData = {
    totalDatasets: 7,
    totalCases: 305,
    totalRuns: 1,
    latestRun: mockRun,
    datasets: mockDatasets,
  };

  const mockCases: EvalCaseDetail[] = [
    {
      id: 'case-1',
      itemId: 'STRATA-001',
      datasetName: 'EV-STRATA-QA',
      passed: true,
      latencyMs: 280,
      inputData: {
        prompt: 'What is the pet policy for Oceanview?',
        description: 'Verify pets permission',
        expected: { keywords: ['approval', 'committee'] },
      },
      actualOutput: {
        response: 'Pets are permitted subject to written approval from the strata committee.',
      },
      evaluationDetails: {
        score: 1.0,
        metrics: { accuracyScore: 1.0, latencyMs: 280 },
      },
    },
    {
      id: 'case-2',
      itemId: 'FM-001',
      datasetName: 'EV-FM-QA',
      passed: false,
      latencyMs: 350,
      errorMessage: 'Keyword mismatch: expected lift SLA 2h',
      inputData: {
        prompt: 'What is the SLA for an urgent lift breakdown?',
        expected: { keywords: ['2 hours', 'urgent'] },
      },
      actualOutput: {
        response: 'Lift breakdown response time is 24 hours.',
      },
      evaluationDetails: {
        score: 0.0,
        metrics: { accuracyScore: 0.0, latencyMs: 350 },
      },
    },
  ];

  const mockComparison: RunComparisonData = {
    baseRun: {
      id: 'run-uuid-0',
      gitSha: '111111',
      createdAt: '2026-11-26T08:00:00Z',
      totalItems: 305,
      passedItems: 295,
      failedItems: 10,
      overallScore: 0.967,
      passed: false,
    },
    targetRun: {
      id: 'run-uuid-1',
      gitSha: 'abcdef',
      createdAt: '2026-11-27T08:00:00Z',
      totalItems: 305,
      passedItems: 300,
      failedItems: 5,
      overallScore: 0.984,
      passed: true,
    },
    scoreDiff: 0.017,
    passedItemsDiff: 5,
    failedItemsDiff: -5,
    categoryDiffs: {
      strata_qa: { baseScore: 0.95, targetScore: 1.0, diff: 0.05 },
    },
    regressedItems: [],
    fixedItems: [{ itemId: 'STRATA-001', datasetName: 'EV-STRATA-QA', basePassed: false, targetPassed: true }],
  };

  beforeEach(() => {
    mockApi = {
      fetchSummary: vi.fn().mockResolvedValue(mockSummary),
      fetchDatasets: vi.fn().mockResolvedValue({ datasets: mockDatasets, totalDatasets: 7, totalCases: 305 }),
      fetchDatasetItems: vi.fn().mockResolvedValue({
        metadata: mockDatasets[0]!,
        items: [
          { id: 'STRATA-001', prompt: 'Pet policy question', expected: { keywords: ['approval'] } },
        ],
        count: 1,
      }),
      fetchRuns: vi.fn().mockResolvedValue({ items: [mockRun, mockRun0], count: 2 }),
      fetchRunDetails: vi.fn().mockResolvedValue({
        run: mockRun,
        items: mockCases,
        totalItemsCount: 2,
        filteredCount: 2,
      }),
      compareRuns: vi.fn().mockResolvedValue(mockComparison),
      triggerRun: vi.fn().mockResolvedValue({ runId: 'run-uuid-new' }),
    };
  });

  describe('1. Loading State', () => {
    it('renders skeleton loaders during initial fetch', () => {
      // Simulate unresolved promise
      mockApi.fetchSummary = () => new Promise(() => {});
      mockApi.fetchRuns = () => new Promise(() => {});

      render(<AiEvalDashboard api={mockApi} />);
      expect(screen.getByTestId('eval-dashboard-loading')).toBeTruthy();
      expect(screen.getByRole('status', { name: /Loading evaluation overview/i })).toBeTruthy();
    });
  });

  describe('2. Error State', () => {
    it('renders ErrorState with retry button on API failure', async () => {
      mockApi.fetchSummary = vi.fn().mockRejectedValue(new Error('Network offline or 503 Gateway'));

      render(<AiEvalDashboard api={mockApi} />);

      await waitFor(() => {
        expect(screen.getByTestId('eval-dashboard-error')).toBeTruthy();
        expect(screen.getByText(/Could not load AI evaluation data/i)).toBeTruthy();
        expect(screen.getByText(/Network offline or 503 Gateway/i)).toBeTruthy();
      });

      const retryBtn = screen.getByRole('button', { name: /Try again/i });
      expect(retryBtn).toBeTruthy();
    });
  });

  describe('3. Empty State', () => {
    it('renders EmptyState when no evaluation runs exist', async () => {
      mockApi.fetchSummary = vi.fn().mockResolvedValue({
        totalDatasets: 7,
        totalCases: 305,
        totalRuns: 0,
        latestRun: null,
        datasets: mockDatasets,
      });
      mockApi.fetchRuns = vi.fn().mockResolvedValue({ items: [], count: 0 });

      render(<AiEvalDashboard api={mockApi} />);

      await waitFor(() => {
        expect(screen.getByTestId('eval-dashboard-empty')).toBeTruthy();
        expect(screen.getByText(/No AI evaluation runs recorded yet/i)).toBeTruthy();
      });

      expect(screen.getByRole('button', { name: /Run AI Evaluation Now/i })).toBeTruthy();
    });
  });

  describe('4. Success State — Overview Tab', () => {
    it('renders Overview tab with KPIs and category cards', async () => {
      render(<AiEvalDashboard api={mockApi} />);

      await waitFor(() => {
        expect(screen.getByTestId('stat-total-datasets').textContent).toBe('7');
        expect(screen.getByTestId('stat-total-cases').textContent).toBe('305');
        expect(screen.getByTestId('stat-latest-score').textContent).toContain('98%');
        expect(screen.getByTestId('stat-provider-model').textContent).toContain('ai-gateway / configured-models');
      });

      // Verify category card rendered
      expect(screen.getByText('Strata By-Law Q&A')).toBeTruthy();
      expect(screen.getByText('Facilities Maintenance Q&A')).toBeTruthy();
    });
  });

  describe('5. Dataset Overview & Inspection Tab', () => {
    it('displays all seven dataset categories and allows inspecting cases', async () => {
      render(<AiEvalDashboard api={mockApi} />);

      const tabBtn = await screen.findByTestId('tab-datasets');
      fireEvent.click(tabBtn);

      await waitFor(() => {
        expect(screen.getByTestId('view-datasets')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-STRATA-QA')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-FM-QA')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-RAG')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-AUTHZ')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-INJECT')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-DRAFT')).toBeTruthy();
        expect(screen.getByTestId('dataset-row-EV-EXTRACT')).toBeTruthy();
      });

      // Click Inspect Cases
      fireEvent.click(screen.getByTestId('inspect-btn-EV-STRATA-QA'));

      await waitFor(() => {
        expect(mockApi.fetchDatasetItems).toHaveBeenCalledWith('EV-STRATA-QA');
        expect(screen.getByTestId('dataset-inspect-panel')).toBeTruthy();
        expect(screen.getByText(/Inspecting EV-STRATA-QA/i)).toBeTruthy();
      });
    });
  });

  describe('6. Evaluation Results Tab & Filtering', () => {
    it('renders case items, expandable details, and filters by status and text', async () => {
      render(<AiEvalDashboard api={mockApi} />);

      const tabBtn = await screen.findByTestId('tab-results');
      fireEvent.click(tabBtn);

      await waitFor(() => {
        expect(screen.getByTestId('view-results')).toBeTruthy();
        expect(screen.getByTestId('case-item-STRATA-001')).toBeTruthy();
        expect(screen.getByTestId('case-item-FM-001')).toBeTruthy();
      });

      // Expand a case to view model response and expected answer
      fireEvent.click(screen.getByTestId('toggle-expand-STRATA-001'));

      await waitFor(() => {
        expect(screen.getByTestId('case-details-STRATA-001')).toBeTruthy();
        expect(screen.getByTestId('case-model-response').textContent).toContain(
          'Pets are permitted subject to written approval',
        );
      });

      // Test filtering by "Only failed"
      fireEvent.click(screen.getByTestId('filter-only-failed'));

      await waitFor(() => {
        expect(screen.queryByTestId('case-item-STRATA-001')).toBeNull();
        expect(screen.getByTestId('case-item-FM-001')).toBeTruthy();
      });

      // Test prompt text search
      fireEvent.change(screen.getByTestId('search-case-prompt'), { target: { value: 'nonexistent-query' } });

      await waitFor(() => {
        expect(screen.getByTestId('results-no-matches')).toBeTruthy();
        expect(screen.getByText(/No evaluation cases match your filter criteria/i)).toBeTruthy();
      });

      // Clear filters
      fireEvent.click(screen.getByRole('button', { name: /Clear Filters/i }));

      await waitFor(() => {
        expect(screen.getByTestId('case-item-STRATA-001')).toBeTruthy();
      });
    });
  });

  describe('7. History & Run Comparison Tab', () => {
    it('renders runs history and supports comparing two runs', async () => {
      render(<AiEvalDashboard api={mockApi} />);

      const tabBtn = await screen.findByTestId('tab-history');
      fireEvent.click(tabBtn);

      await waitFor(() => {
        expect(screen.getByTestId('view-history')).toBeTruthy();
        expect(screen.getByTestId('history-row-run-uuid-1')).toBeTruthy();
      });

      // Select Base and Target runs for comparison
      fireEvent.change(screen.getByTestId('select-compare-base'), { target: { value: 'run-uuid-0' } });
      fireEvent.change(screen.getByTestId('select-compare-target'), { target: { value: 'run-uuid-1' } });

      fireEvent.click(screen.getByTestId('btn-run-compare'));

      await waitFor(() => {
        expect(mockApi.compareRuns).toHaveBeenCalledWith('run-uuid-0', 'run-uuid-1');
        expect(screen.getByTestId('view-compare')).toBeTruthy();
        expect(screen.getByTestId('compare-score-diff').textContent).toContain('+1.7%');
        expect(screen.getByTestId('compare-fixed-count').textContent).toBe('1');
      });
    });
  });

  describe('8. Evaluation Execution Trigger', () => {
    it('opens trigger modal and starts new evaluation run', async () => {
      render(<AiEvalDashboard api={mockApi} />);

      const runBtn = await screen.findByTestId('run-eval-btn');
      fireEvent.click(runBtn);
      expect(screen.getByTestId('trigger-run-modal')).toBeTruthy();

      fireEvent.click(screen.getByTestId('modal-confirm-run'));

      await waitFor(() => {
        expect(mockApi.triggerRun).toHaveBeenCalledWith({
          triggerType: 'manual',
          selectedCategories: undefined,
        });
      });
    });
  });
});
