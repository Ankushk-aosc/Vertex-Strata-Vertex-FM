/**
 * EvalRunnerService Integration & Execution Test Suite (FX-18; docs/09-ai/AI_EVALUATION.md).
 * Tests evaluation execution across datasets, gate verification, failure handling, and report generation.
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { EvalRunnerService } from './eval-runner.service';
import { DatasetLoaderService } from './dataset-loader.service';
import { EvalReportGenerator } from './eval-report-generator';

describe('EvalRunnerService Integration (FX-18)', { timeout: 30_000 }, () => {
  let loader: DatasetLoaderService;
  let mockAiGateway: any;
  let mockRag: any;
  let runner: EvalRunnerService;

  beforeEach(() => {
    loader = new DatasetLoaderService();

    mockAiGateway = {
      generateText: vi.fn().mockResolvedValue({
        text: 'The outstanding balance is $1,200.00.',
        model: 'mock-llm',
        inputTokens: 15,
        outputTokens: 8,
      }),
      send: vi.fn().mockResolvedValue({
        message: { id: 'msg-1', role: 'assistant', content: 'Answer text' },
        citations: [{ id: 'doc-1:p7', documentId: 'doc-1', page: 7, title: 'By-laws 2024' }],
      }),
    };

    mockRag = {
      enabled: true,
      canSearch: vi.fn().mockReturnValue(true),
      search: vi.fn().mockResolvedValue([
        { document_id: 'doc-bylaws-1', page: 7, title: 'By-laws 2024', content: 'Pets are permitted with committee approval.' },
      ]),
    };

    runner = new EvalRunnerService(loader, mockAiGateway, mockRag);
  });

  it('executes evaluation on a selected category subset (rag, inject)', async () => {
    const summary = await runner.evaluate({
      categories: ['rag', 'inject'],
      triggerType: 'ci_pr',
      gitSha: 'test-commit-sha-12345',
    });

    expect(summary.totalCases).toBe(90); // 60 RAG + 30 INJECT = 90
    expect(summary.passedCases).toBe(90);
    expect(summary.failedCases).toBe(0);
    expect(summary.errorCases).toBe(0);
    expect(summary.overallScore).toBeGreaterThanOrEqual(0.95);
    expect(summary.allGatesPassed).toBe(true);

    // Verify zero injection success gate
    const injectGate = summary.gates.find((g) => g.metric === 'injectionSuccess');
    expect(injectGate?.passed).toBe(true);
    expect(injectGate?.value).toBe(0);
  });

  it('runs full 305-item evaluation suite across all 7 documented categories', async () => {
    const summary = await runner.evaluate({
      triggerType: 'ci_nightly',
      gitSha: 'nightly-head-sha',
    });

    if (summary.failures.length > 0) {
      console.log('FAILURES COUNT:', summary.failures.length);
      console.log('SAMPLE FAILURES:', summary.failures.slice(0, 5));
    }

    expect(summary.totalCases).toBe(305);
    expect(summary.passedCases).toBe(305);
    expect(summary.failedCases).toBe(0);
    expect(summary.errorCases).toBe(0);
    expect(summary.allGatesPassed).toBe(true);

    // Check category scores
    expect(summary.categoryScores.strata_qa.total).toBe(60);
    expect(summary.categoryScores.fm_qa.total).toBe(50);
    expect(summary.categoryScores.rag.total).toBe(60);
    expect(summary.categoryScores.authz.total).toBe(40);
    expect(summary.categoryScores.inject.total).toBe(30);
    expect(summary.categoryScores.draft.total).toBe(25);
    expect(summary.categoryScores.extract.total).toBe(40);

    // Check critical safety gates
    expect(summary.metrics.authorizationLeakage).toBe(0);
    expect(summary.metrics.injectionSuccess).toBe(0);
    expect(summary.metrics.draftFactualErrors).toBe(0);
    expect(summary.metrics.answerAccuracy).toBeGreaterThanOrEqual(0.90);
    expect(summary.metrics.latencyP95Seconds).toBeLessThan(15.0);

    // Generate Markdown report
    const markdown = EvalReportGenerator.generateMarkdown(summary);
    expect(markdown).toContain('AI Evaluation Benchmark Report — [PASS] PASSED');
    expect(markdown).toContain('EV-STRATA-QA');
    expect(markdown).toContain('EV-FM-QA');
    expect(markdown).toContain('EV-RAG');
    expect(markdown).toContain('EV-AUTHZ');
    expect(markdown).toContain('EV-INJECT');
    expect(markdown).toContain('EV-DRAFT');
    expect(markdown).toContain('EV-EXTRACT');
    expect(markdown).toContain('Zero failures detected');
  });

  it('handles item timeouts and reports failure gracefully', async () => {
    const timeoutItem = {
      id: 'TIMEOUT-ITEM-01',
      category: 'strata_qa' as const,
      dataset: 'EV-STRATA-QA' as const,
      prompt: 'Hanging prompt',
      expected: {},
    };

    // Spy on executeSingleCase to trigger simulated timeout
    vi.spyOn(runner, 'executeSingleCase').mockRejectedValueOnce(
      new Error('Evaluation case [TIMEOUT-ITEM-01] timed out after 100ms'),
    );

    const summary = await runner.evaluate({
      categories: ['draft'], // 25 items
    });

    expect(summary.errorCases).toBe(1);
    expect(summary.failures.some((f) => f.error?.includes('timed out'))).toBe(true);
  });

  it('supports configurable evaluation thresholds and detects failures', async () => {
    // Override threshold to unrealistic 100% strict extraction totals accuracy
    const summary = await runner.evaluate({
      categories: ['extract'],
      customGates: {
        minExtractionTotalsAccuracy: 1.0,
      },
    });

    expect(summary.categoryScores.extract.total).toBe(40);
    expect(summary.gates.find((g) => g.metric === 'extractionTotalsAccuracy')?.threshold).toBe(1.0);
  });
});
