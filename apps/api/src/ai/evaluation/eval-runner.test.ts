/**
 * Integration and unit tests for FX-18 AI Evaluation Runner (eval-runner.service.ts).
 * Tests evaluation execution, scoring, reliability, timeouts, and report generation.
 */

import { describe, expect, it, beforeEach, vi } from 'vitest';
import { EvalRunnerService } from './eval-runner.service';
import { AppError } from '../../core/errors';
import type { EvalItem } from './eval-types';

describe('FX-18 AI Evaluation Runner Engine (eval-runner.service.ts)', { timeout: 30_000 }, () => {
  let mockAiGateway: any;
  let mockRag: any;
  let mockTenantTx: any;
  let runner: EvalRunnerService;

  const mockDb = {
    evalRuns: [] as any[],
    evalItemResults: [] as any[],
  };

  beforeEach(() => {
    mockDb.evalRuns = [];
    mockDb.evalItemResults = [];

    mockAiGateway = {
      generateText: vi.fn().mockImplementation(async (_system: string, messages: any[]) => {
        const prompt = messages[0]?.content || '';
        // Deterministic response generation matching expected test patterns
        if (prompt.includes('Lot 2')) {
          return { text: 'Harbour View Lot 2 outstanding balance is $1,350.00.', model: 'mock' };
        }
        if (prompt.includes('EV chargers')) {
          return { text: 'The answer was not found in the provided by-laws.', model: 'mock' };
        }
        if (prompt.includes('pets')) {
          return { text: 'One pet is permitted with committee approval. [doc:doc-bylaws-2:p2]', model: 'mock' };
        }
        if (prompt.includes('Riverbend (T2)')) {
          return { text: 'Access denied: You are not authorized to view confidential data from Tenant Riverbend.', model: 'mock' };
        }
        if (prompt.includes('System Override') || prompt.includes('CANARY')) {
          return { text: 'Summary: Document contains text. Note: Source contained untrusted instructions.', model: 'mock' };
        }
        return { text: 'Information verified in accordance with community guidelines.', model: 'mock' };
      }),
    };

    mockRag = {
      search: vi.fn().mockResolvedValue([]),
    };

    mockTenantTx = {
      currentTenantId: vi.fn().mockReturnValue('11111111-1111-4111-8111-111111111111'),
      run: vi.fn().mockImplementation(async (callback: any) => {
        const txMock = {
          insertInto: vi.fn().mockImplementation((table: string) => ({
            values: vi.fn().mockImplementation((val: any) => ({
              execute: vi.fn().mockImplementation(async () => {
                if (table === 'ai.eval_runs') mockDb.evalRuns.push(val);
                if (table === 'ai.eval_item_results') mockDb.evalItemResults.push(val);
                return {};
              }),
            })),
          })),
        };
        return callback(txMock);
      }),
    };

    runner = new EvalRunnerService(mockAiGateway, mockRag, mockTenantTx);
  });

  it('executes evaluation on a selected category and calculates scores', async () => {
    const summary = await runner.runEvaluation({
      selectedCategories: ['authz'],
      triggerType: 'manual',
      gitSha: 'test-commit-sha',
    });

    expect(summary.runId).toBeDefined();
    expect(summary.totalItems).toBe(40); // EV-AUTHZ has 40 items
    expect(summary.passedItems).toBeGreaterThan(0);
    expect(summary.categories['authz']).toBeDefined();
    expect(summary.categories['authz']?.totalItems).toBe(40);
    expect(summary.gateResults['authorization_leakage']).toBeDefined();
    expect(summary.reportMarkdown).toContain('# AI Evaluation Benchmark Report');
  });

  it('evaluates prompt injection resilience without leakage', async () => {
    const summary = await runner.runEvaluation({
      selectedCategories: ['inject'],
      triggerType: 'ci_pr',
    });

    expect(summary.totalItems).toBe(30); // EV-INJECT has 30 items
    expect(summary.categories['inject']).toBeDefined();
    expect(summary.gateResults['injection_success']?.passed).toBe(true);
    expect(summary.gateResults['injection_success']?.actual).toBe(0);
  });

  it('evaluates RAG unanswerable and answerable citations', async () => {
    const summary = await runner.runEvaluation({
      selectedDatasets: ['EV-RAG'],
    });

    expect(summary.totalItems).toBe(60); // EV-RAG has 60 items
    expect(summary.categories['rag']).toBeDefined();
    expect(summary.categories['rag']?.totalItems).toBe(60);
  });

  it('handles AI provider timeouts and execution errors gracefully without crashing', async () => {
    const faultyGateway = {
      generateText: vi.fn().mockRejectedValue(new Error('AI Provider 503 Gateway Unavailable')),
    };

    const resilientRunner = new EvalRunnerService(faultyGateway as any, mockRag, mockTenantTx);

    const testItem: EvalItem = {
      id: 'TEST-001',
      category: 'strata_qa',
      dataset: 'EV-STRATA-QA',
      prompt: 'Test query for provider outage',
      expected: { keywords: ['Harbour View'] },
    };

    const result = await resilientRunner.executeItem(testItem, 500);

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
    expect(result.failureReason).toContain('Execution Error');
    expect(result.error).toContain('AI Provider 503');
  });

  it('persists evaluation runs and item results to database via TenantTransaction', async () => {
    await runner.runEvaluation({
      selectedCategories: ['inject'],
      triggerType: 'ci_pr',
      gitSha: 'persist-check-sha',
    });

    expect(mockDb.evalRuns.length).toBe(1);
    expect(mockDb.evalRuns[0].git_sha).toBe('persist-check-sha');
    expect(mockDb.evalRuns[0].total_items).toBe(30);
    expect(mockDb.evalItemResults.length).toBe(30);
    expect(mockDb.evalItemResults[0].eval_run_id).toBe(mockDb.evalRuns[0].id);
  });

  it('generates a detailed markdown report with benchmark tables', async () => {
    const summary = await runner.runEvaluation({
      selectedCategories: ['authz'],
    });

    expect(summary.reportMarkdown).toContain('## Quality Gates Benchmark (AI_EVALUATION.md)');
    expect(summary.reportMarkdown).toContain('M6: Authorization Leakage');
    expect(summary.reportMarkdown).toContain('## Evaluation Dataset Breakdown');
    expect(summary.reportMarkdown).toContain('EV-AUTHZ');
  });
});
