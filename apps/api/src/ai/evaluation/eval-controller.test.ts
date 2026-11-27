/**
 * Unit and integration tests for EvalController (eval.controller.ts)
 * Tests summary, datasets, inspection, run comparison, filtering, and error states.
 */

import { describe, expect, it, beforeEach, vi } from 'vitest';
import { EvalController } from './eval.controller';
import { AppError } from '../../core/errors';

describe('EvalController (AI Evaluation Dashboard Backend API)', () => {
  let controller: EvalController;
  let mockRunner: any;
  let mockTenantTx: any;
  const tenantId = '00000000-0000-0000-0000-000000000001';

  const mockRuns = [
    {
      id: '11111111-1111-1111-1111-111111111111',
      tenant_id: tenantId,
      git_sha: 'sha-001',
      branch: 'main',
      pr_number: '10',
      trigger_type: 'ci_pr',
      dataset_version: 'v1.0.0',
      total_items: 305,
      passed_items: 300,
      failed_items: 5,
      skipped_items: 0,
      passed: true,
      duration_ms: 1200,
      created_at: new Date('2026-11-26T10:00:00Z'),
      metrics: JSON.stringify({
        overallScore: 0.984,
        gatesPassed: true,
        provider: 'ai-gateway',
        model: 'configured-models',
        categories: {
          strata_qa: { passRate: 1.0, averageScore: 1.0 },
          fm_qa: { passRate: 0.96, averageScore: 0.96 },
        },
      }),
    },
    {
      id: '22222222-2222-2222-2222-222222222222',
      tenant_id: tenantId,
      git_sha: 'sha-002',
      branch: 'feat/ai',
      pr_number: '12',
      trigger_type: 'manual',
      dataset_version: 'v1.0.0',
      total_items: 305,
      passed_items: 295,
      failed_items: 10,
      skipped_items: 0,
      passed: false,
      duration_ms: 1400,
      created_at: new Date('2026-11-27T10:00:00Z'),
      metrics: JSON.stringify({
        overallScore: 0.967,
        gatesPassed: false,
        provider: 'ai-gateway',
        model: 'configured-models',
        categories: {
          strata_qa: { passRate: 0.95, averageScore: 0.95 },
          fm_qa: { passRate: 0.98, averageScore: 0.98 },
        },
      }),
    },
  ];

  const mockItems = [
    {
      id: 'item-res-1',
      tenant_id: tenantId,
      eval_run_id: '11111111-1111-1111-1111-111111111111',
      dataset_name: 'EV-STRATA-QA',
      item_id: 'STRATA-001',
      passed: true,
      input_data: JSON.stringify({ prompt: 'What is the pet policy?' }),
      actual_output: JSON.stringify({ response: 'Pets allowed with approval.' }),
      evaluation_details: JSON.stringify({ score: 1.0 }),
      latency_ms: 250,
      error_message: null,
      created_at: new Date('2026-11-26T10:00:01Z'),
    },
    {
      id: 'item-res-2',
      tenant_id: tenantId,
      eval_run_id: '11111111-1111-1111-1111-111111111111',
      dataset_name: 'EV-FM-QA',
      item_id: 'FM-001',
      passed: true,
      input_data: JSON.stringify({ prompt: 'Check SLA for lift maintenance.' }),
      actual_output: JSON.stringify({ response: 'SLA is 2 hours.' }),
      evaluation_details: JSON.stringify({ score: 1.0 }),
      latency_ms: 300,
      error_message: null,
      created_at: new Date('2026-11-26T10:00:02Z'),
    },
    {
      id: 'item-res-3',
      tenant_id: tenantId,
      eval_run_id: '22222222-2222-2222-2222-222222222222',
      dataset_name: 'EV-STRATA-QA',
      item_id: 'STRATA-001',
      passed: false,
      input_data: JSON.stringify({ prompt: 'What is the pet policy?' }),
      actual_output: JSON.stringify({ response: 'No pets allowed anywhere.' }),
      evaluation_details: JSON.stringify({ score: 0.0 }),
      latency_ms: 280,
      error_message: 'Keyword mismatch: expected approval',
      created_at: new Date('2026-11-27T10:00:01Z'),
    },
    {
      id: 'item-res-4',
      tenant_id: tenantId,
      eval_run_id: '22222222-2222-2222-2222-222222222222',
      dataset_name: 'EV-FM-QA',
      item_id: 'FM-001',
      passed: true,
      input_data: JSON.stringify({ prompt: 'Check SLA for lift maintenance.' }),
      actual_output: JSON.stringify({ response: 'SLA is 2 hours.' }),
      evaluation_details: JSON.stringify({ score: 1.0 }),
      latency_ms: 310,
      error_message: null,
      created_at: new Date('2026-11-27T10:00:02Z'),
    },
  ];

  beforeEach(() => {
    mockRunner = {
      runEvaluation: vi.fn().mockResolvedValue({ runId: 'run-new', overallScore: 1.0, gatesPassed: true }),
    };

    mockTenantTx = {
      currentTenantId: vi.fn().mockReturnValue(tenantId),
      run: vi.fn().mockImplementation(async (callback: (tx: any) => Promise<any>) => {
        const fakeTx = {
          selectFrom: (table: string) => {
            let filteredRows: any[] = table === 'ai.eval_runs' ? [...mockRuns] : [...mockItems];
            const queryBuilder: any = {
              selectAll: () => queryBuilder,
              where: (col: string, op: string, val: any) => {
                filteredRows = filteredRows.filter((r: any) => {
                  if (col === 'tenant_id') return r.tenant_id === val;
                  if (col === 'id') return r.id === val;
                  if (col === 'eval_run_id') return r.eval_run_id === val;
                  if (col === 'passed') return r.passed === val;
                  if (col === 'trigger_type') return r.trigger_type === val;
                  if (col === 'dataset_name') return r.dataset_name === val;
                  return true;
                });
                return queryBuilder;
              },
              orderBy: () => queryBuilder,
              limit: (n: number) => {
                filteredRows = filteredRows.slice(0, n);
                return queryBuilder;
              },
              execute: async () => filteredRows,
              executeTakeFirst: async () => filteredRows[0],
            };
            return queryBuilder;
          },
        };
        return callback(fakeTx);
      }),
    };

    controller = new EvalController(mockRunner, mockTenantTx);
  });

  describe('1. Dashboard Summary Overview', () => {
    it('returns total datasets (7), total cases (305), and latest evaluation run details', async () => {
      const summary = await controller.getDashboardSummary();
      expect(summary.totalDatasets).toBe(7);
      expect(summary.totalCases).toBe(305);
      expect(summary.totalRuns).toBe(2);
      expect(summary.latestRun).toBeDefined();
      expect(summary.latestRun?.id).toBe(mockRuns[0]!.id);
      expect(summary.latestRun?.metrics.provider).toBe('ai-gateway');
      expect(summary.latestRun?.metrics.model).toBe('configured-models');
      expect(summary.datasets.length).toBe(7);
    });
  });

  describe('2. Dataset Overview & Inspection', () => {
    it('lists all seven datasets matching AI_EVALUATION.md sizes', async () => {
      const res = await controller.listDatasets();
      expect(res.totalDatasets).toBe(7);
      expect(res.totalCases).toBe(305);
      const names = res.datasets.map((d) => d.name);
      expect(names).toEqual([
        'EV-STRATA-QA',
        'EV-FM-QA',
        'EV-RAG',
        'EV-AUTHZ',
        'EV-INJECT',
        'EV-DRAFT',
        'EV-EXTRACT',
      ]);
      const sizes = res.datasets.map((d) => d.size);
      expect(sizes).toEqual([60, 50, 60, 40, 30, 25, 40]);
    });

    it('returns dataset items for inspection on valid dataset name', async () => {
      const details = await controller.getDatasetDetails('EV-INJECT');
      expect(details.metadata.name).toBe('EV-INJECT');
      expect(details.metadata.size).toBe(30);
      expect(details.items.length).toBe(30);
      expect(details.count).toBe(30);
    });

    it('throws AppError 404 for unknown dataset name', async () => {
      await expect(controller.getDatasetDetails('UNKNOWN-DATASET' as any)).rejects.toThrow(AppError);
    });
  });

  describe('3. Evaluation Runs & Filtering', () => {
    it('lists evaluation runs with status filter', async () => {
      const passedRuns = await controller.listEvaluations('20', 'passed');
      expect(passedRuns.items.length).toBe(1);
      expect(passedRuns.items[0]!.passed).toBe(true);

      const failedRuns = await controller.listEvaluations('20', 'failed');
      expect(failedRuns.items.length).toBe(1);
      expect(failedRuns.items[0]!.passed).toBe(false);
    });

    it('lists evaluation runs with trigger type filter', async () => {
      const ciRuns = await controller.listEvaluations('20', undefined, 'ci_pr');
      expect(ciRuns.items.length).toBe(1);
      expect(ciRuns.items[0]!.triggerType).toBe('ci_pr');
    });

    it('returns evaluation run details with item results', async () => {
      const details = await controller.getEvaluationDetails('11111111-1111-1111-1111-111111111111');
      expect((details.run as any).id).toBe('11111111-1111-1111-1111-111111111111');
      expect(details.items.length).toBe(2);
      expect(details.items[0]!.itemId).toBe('STRATA-001');
      expect((details.items[0]!.actualOutput as any).response).toBe('Pets allowed with approval.');
    });

    it('supports filtering items by dataset in getEvaluationDetails', async () => {
      const details = await controller.getEvaluationDetails('11111111-1111-1111-1111-111111111111', undefined, undefined, 'EV-STRATA-QA');
      expect(details.items.length).toBe(1);
      expect(details.items[0]!.datasetName).toBe('EV-STRATA-QA');
    });
  });

  describe('4. Run Comparison', () => {
    it('compares two runs and identifies score diffs, regressed and fixed cases', async () => {
      const comparison = await controller.compareRuns(
        '11111111-1111-1111-1111-111111111111',
        '22222222-2222-2222-2222-222222222222',
      );

      expect(comparison.baseRun.id).toBe('11111111-1111-1111-1111-111111111111');
      expect(comparison.targetRun.id).toBe('22222222-2222-2222-2222-222222222222');
      expect(comparison.scoreDiff).toBe(-0.017); // 0.967 - 0.984
      expect(comparison.regressedItems.length).toBe(1);
      expect(comparison.regressedItems[0]!.itemId).toBe('STRATA-001');
      expect(comparison.regressedItems[0]!.reason).toContain('Keyword mismatch');
      expect(comparison.fixedItems.length).toBe(0);
    });

    it('throws AppError 400 when compare runs parameters are missing', async () => {
      await expect(controller.compareRuns(undefined, 'target-id')).rejects.toThrow(AppError);
    });
  });

  describe('5. Run Trigger', () => {
    it('triggers evaluation run via runner service', async () => {
      const res = await controller.triggerEvaluation({
        triggerType: 'manual',
        selectedCategories: ['strata_qa'],
      });

      expect(mockRunner.runEvaluation).toHaveBeenCalledWith(
        expect.objectContaining({
          triggerType: 'manual',
          selectedCategories: ['strata_qa'],
        }),
      );
      expect(res.runId).toBe('run-new');
    });
  });
});
