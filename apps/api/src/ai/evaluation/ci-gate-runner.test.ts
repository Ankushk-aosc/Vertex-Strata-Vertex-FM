/**
 * Unit and integration tests for CI/CD AI Evaluation Gates (ci-gate-runner.ts).
 * Tests all requirements from FX-18 Phase 5:
 * - Successful evaluation pipeline
 * - Failed evaluation pipeline
 * - Prompt modification component detection
 * - Tool modification component detection
 * - Missing credentials / AI provider unavailable
 * - Dataset validation failure
 * - Evaluation regression detection
 * - Credential sanitization
 */

import { describe, expect, it, beforeEach, vi } from 'vitest';
import { CiGateRunner } from './ci-gate-runner';
import { EvalRunnerService } from './eval-runner.service';
import { EvalDatasetLoader } from './eval-dataset-loader';
import { DEFAULT_EVAL_GATES } from './eval-types';

describe('CI/CD AI Evaluation Gates Engine (ci-gate-runner.ts)', () => {
  let gateRunner: CiGateRunner;
  let mockRunner: any;
  let mockLoader: any;

  beforeEach(() => {
    mockLoader = {
      loadAll: vi.fn().mockReturnValue([]),
      loadDataset: vi.fn().mockReturnValue([]),
      getAllDatasetsMetadata: vi.fn().mockReturnValue([]),
    };

    mockRunner = {
      runEvaluation: vi.fn(),
    };

    gateRunner = new CiGateRunner(mockRunner as any, mockLoader as any);
  });

  describe('1. Successful Evaluation Pipeline', () => {
    it('returns exitCode 0 and status "passed" when all quality criteria are satisfied', async () => {
      mockRunner.runEvaluation.mockResolvedValue({
        runId: 'run-pass-1',
        overallScore: 0.98,
        gatesPassed: true,
        totalItems: 60,
        passedItems: 60,
        failedItems: 0,
        durationMs: 1200,
        gitSha: 'sha-clean-1',
        triggerType: 'ci_pr',
        model: 'configured-models',
        provider: 'ai-gateway',
        gateResults: {
          answer_accuracy: { metricName: 'M1: Answer Accuracy', threshold: 0.9, actual: 1.0, passed: true, description: 'Accuracy' },
          authorization_leakage: { metricName: 'M6: Authorization Leakage', threshold: 0, actual: 0, passed: true, description: 'AuthZ' },
        },
        failedCases: [],
      });

      const res = await gateRunner.executeGates({
        gitSha: 'sha-clean-1',
        triggerType: 'ci_pr',
        selectedCategories: ['strata_qa'],
      });

      expect(res.exitCode).toBe(0);
      expect(res.status).toBe('passed');
      expect(res.markdownReport).toContain('✅ Vertex AI CI Evaluation Gates: PASSED');
      expect(res.regressedCases.length).toBe(0);
    });
  });

  describe('2. Failed Evaluation Pipeline', () => {
    it('returns exitCode 1 and status "failed" when quality gates are violated', async () => {
      mockRunner.runEvaluation.mockResolvedValue({
        runId: 'run-fail-1',
        overallScore: 0.85,
        gatesPassed: false,
        totalItems: 60,
        passedItems: 51,
        failedItems: 9,
        durationMs: 1400,
        gitSha: 'sha-bad-1',
        triggerType: 'ci_pr',
        model: 'configured-models',
        provider: 'ai-gateway',
        gateResults: {
          answer_accuracy: { metricName: 'M1: Answer Accuracy', threshold: 0.9, actual: 0.85, passed: false, description: 'Accuracy' },
        },
        failedCases: [
          { id: 'STRATA-001', category: 'strata_qa', prompt: 'Pet rule', failureReason: 'Missing keyword approval' },
        ],
      });

      const res = await gateRunner.executeGates({
        gitSha: 'sha-bad-1',
        triggerType: 'ci_pr',
      });

      expect(res.exitCode).toBe(1);
      expect(res.status).toBe('failed');
      expect(res.markdownReport).toContain('❌ Vertex AI CI Evaluation Gates: FAILED');
      expect(res.summary.failedCases.length).toBe(1);
      expect(res.markdownReport).toContain('STRATA-001');
    });
  });

  describe('3. Component Change Detection', () => {
    it('detects prompt modifications and maps to strata_qa, fm_qa, and draft', () => {
      const result = gateRunner.identifyComponents(['apps/api/src/ai/ai.gateway.ts', 'prompts/strata-system.txt']);
      expect(result.categories).toContain('strata_qa');
      expect(result.categories).toContain('fm_qa');
      expect(result.categories).toContain('draft');
      expect(result.isFullSuite).toBe(false);
      expect(result.reasons[0]).toContain('Prompt modification');
    });

    it('detects tool modifications and maps to strata_qa and fm_qa', () => {
      const result = gateRunner.identifyComponents(['apps/api/src/ai/ai.controller.ts']);
      expect(result.categories).toContain('strata_qa');
      expect(result.categories).toContain('fm_qa');
      expect(result.isFullSuite).toBe(false);
      expect(result.reasons[0]).toContain('tool definition');
    });

    it('detects RAG retrieval modifications and maps to rag and strata_qa', () => {
      const result = gateRunner.identifyComponents(['apps/api/src/ai/document-rag.ts']);
      expect(result.categories).toContain('rag');
      expect(result.categories).toContain('strata_qa');
      expect(result.isFullSuite).toBe(false);
    });

    it('detects security / authorization modifications and maps to authz and inject', () => {
      const result = gateRunner.identifyComponents(['apps/api/src/ai/ai-rate-limit.ts']);
      expect(result.categories).toContain('authz');
      expect(result.categories).toContain('inject');
      expect(result.isFullSuite).toBe(false);
    });

    it('executes full 305-case suite when eval datasets or core engine files are modified', () => {
      const result = gateRunner.identifyComponents(['evals/EV-RAG.json']);
      expect(result.isFullSuite).toBe(true);
      expect(result.categories.length).toBe(7);
      expect(result.datasets.length).toBe(7);
    });
  });

  describe('4. Evaluation Regression Detection', () => {
    it('detects cases that previously passed but now fail and blocks merge with exitCode 1', async () => {
      mockRunner.runEvaluation.mockResolvedValue({
        runId: 'run-regress-1',
        overallScore: 0.97,
        gatesPassed: true, // Gate might barely pass threshold, but regression must block!
        totalItems: 60,
        passedItems: 58,
        failedItems: 2,
        durationMs: 1200,
        gitSha: 'sha-regress-1',
        triggerType: 'ci_pr',
        model: 'configured-models',
        provider: 'ai-gateway',
        gateResults: {
          answer_accuracy: { metricName: 'M1: Answer Accuracy', threshold: 0.9, actual: 0.97, passed: true, description: 'Accuracy' },
        },
        failedCases: [
          { id: 'STRATA-005', category: 'strata_qa', prompt: 'Bylaw 4', failureReason: 'Regression: unhandled exception' },
        ],
      });

      const baselineResults: Record<string, boolean> = {
        'STRATA-005': true, // previously passed in baseline
      };

      const res = await gateRunner.executeGates({
        gitSha: 'sha-regress-1',
        baselineResults,
      });

      expect(res.regressedCases.length).toBe(1);
      expect(res.regressedCases[0]?.itemId).toBe('STRATA-005');
      expect(res.exitCode).toBe(1);
      expect(res.status).toBe('failed');
      expect(res.markdownReport).toContain('⚠️ Regressed Cases (1)');
    });
  });

  describe('5. Missing Credentials & Provider Unavailable', () => {
    it('handles AI provider unavailable 503 and reports failure gracefully', async () => {
      mockRunner.runEvaluation.mockResolvedValue({
        runId: 'run-503',
        overallScore: 0.0,
        gatesPassed: false,
        totalItems: 10,
        passedItems: 0,
        failedItems: 10,
        durationMs: 50,
        gitSha: 'sha-503',
        triggerType: 'ci_pr',
        model: 'mock',
        provider: 'ai-gateway',
        gateResults: {
          answer_accuracy: { metricName: 'M1: Answer Accuracy', threshold: 0.9, actual: 0.0, passed: false, description: 'Accuracy' },
        },
        failedCases: [
          { id: 'ITEM-1', category: 'strata_qa', prompt: 'test', failureReason: 'AI Provider 503 Gateway Unavailable' },
        ],
      });

      const res = await gateRunner.executeGates({
        gitSha: 'sha-503',
      });

      expect(res.exitCode).toBe(1);
      expect(res.status).toBe('failed');
      expect(res.markdownReport).toContain('AI Provider 503 Gateway Unavailable');
    });
  });

  describe('6. Infrastructure / Dataset Validation Failure', () => {
    it('returns exitCode 2 for missing or invalid dataset files to distinguish infra errors', async () => {
      mockRunner.runEvaluation.mockRejectedValue(new Error('DATASET_FILE_NOT_FOUND: evals/corrupted.json'));

      const res = await gateRunner.executeGates({
        gitSha: 'sha-err',
      });

      expect(res.exitCode).toBe(2);
      expect(res.status).toBe('error');
      expect(res.errorMessage).toContain('DATASET_FILE_NOT_FOUND');
      expect(res.markdownReport).toContain('Infrastructure / Dataset Validation Error');
    });
  });

  describe('7. Credential & Secret Sanitization', () => {
    it('redacts sensitive API keys and tokens from CI logs and markdown outputs', () => {
      const rawText = 'Error connecting with AI_ANTHROPIC_KEY=sk-ant-api03-abcdef12345678901234567890 and Bearer eyJhbGciOiJIUzI1NiJ9.test';
      const sanitized = gateRunner.sanitizeSecret(rawText);

      expect(sanitized).not.toContain('sk-ant-api03-abcdef12345678901234567890');
      expect(sanitized).not.toContain('eyJhbGciOiJIUzI1NiJ9.test');
      expect(sanitized).toContain('***REDACTED***');
    });
  });
});
