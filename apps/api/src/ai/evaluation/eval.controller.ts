/**
 * Evaluation Controller for FX-18 AI Evaluation Governance (SCR-304).
 * Exposes endpoints to trigger evaluation runs, inspect benchmarks, datasets, and run comparisons.
 */

import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { AppError } from '../../core/errors';
import { EvalRunnerService } from './eval-runner.service';
import { EvalDatasetLoader, DATASET_FILES } from './eval-dataset-loader';
import type { EvalCategory, EvalDatasetName } from './eval-types';

const triggerEvalSchema = z.object({
  triggerType: z.enum(['ci_pr', 'ci_nightly', 'manual', 'scheduled']).default('manual'),
  gitSha: z.string().optional(),
  branch: z.string().optional(),
  prNumber: z.string().optional(),
  selectedCategories: z.array(z.enum(['strata_qa', 'fm_qa', 'rag', 'authz', 'inject', 'draft', 'extract'])).optional(),
  selectedDatasets: z.array(z.enum(['EV-STRATA-QA', 'EV-FM-QA', 'EV-RAG', 'EV-AUTHZ', 'EV-INJECT', 'EV-DRAFT', 'EV-EXTRACT'])).optional(),
  customThresholds: z.record(z.number()).optional(),
}).strict();

@Controller('ai/evaluations')
export class EvalController {
  private readonly loader = new EvalDatasetLoader();

  constructor(
    private readonly runner: EvalRunnerService,
    private readonly tenantTx: TenantTransaction,
  ) {}

  @Post('run')
  @Permission('ai.settings.manage')
  async triggerEvaluation(@Body(new ZodPipe(triggerEvalSchema)) body: z.infer<typeof triggerEvalSchema>) {
    return this.runner.runEvaluation({
      triggerType: body.triggerType,
      gitSha: body.gitSha,
      branch: body.branch,
      prNumber: body.prNumber,
      selectedCategories: body.selectedCategories as EvalCategory[],
      selectedDatasets: body.selectedDatasets as EvalDatasetName[],
      customThresholds: body.customThresholds,
    });
  }

  @Get('summary')
  @Permission('ai.settings.manage')
  async getDashboardSummary() {
    const datasets = this.loader.getAllDatasetsMetadata();
    const totalDatasets = datasets.length;
    const totalCases = datasets.reduce((sum, d) => sum + d.size, 0);

    return this.tenantTx.run(async (tx) => {
      const tenantId = this.tenantTx.currentTenantId();

      const runs = await tx
        .selectFrom('ai.eval_runs')
        .selectAll()
        .where('tenant_id', '=', tenantId)
        .orderBy('created_at', 'desc')
        .limit(10)
        .execute();

      const latestRun = runs[0]
        ? {
            id: runs[0].id,
            gitSha: runs[0].git_sha,
            branch: runs[0].branch,
            prNumber: runs[0].pr_number,
            triggerType: runs[0].trigger_type,
            datasetVersion: runs[0].dataset_version,
            totalItems: runs[0].total_items,
            passedItems: runs[0].passed_items,
            failedItems: runs[0].failed_items,
            passed: runs[0].passed,
            durationMs: runs[0].duration_ms,
            createdAt: runs[0].created_at,
            metrics: typeof runs[0].metrics === 'string' ? JSON.parse(runs[0].metrics) : runs[0].metrics,
          }
        : null;

      return {
        totalDatasets,
        totalCases,
        totalRuns: runs.length,
        latestRun,
        datasets,
      };
    });
  }

  @Get('datasets')
  @Permission('ai.settings.manage')
  async listDatasets() {
    return {
      datasets: this.loader.getAllDatasetsMetadata(),
      totalDatasets: 7,
      totalCases: 305,
    };
  }

  @Get('datasets/:name')
  @Permission('ai.settings.manage')
  async getDatasetDetails(@Param('name') name: string) {
    if (!Object.prototype.hasOwnProperty.call(DATASET_FILES, name)) {
      throw new AppError(404, 'UNKNOWN_DATASET', { detail: `Dataset ${name} not found` });
    }

    const metadata = this.loader.getDatasetMetadata(name as EvalDatasetName);
    const items = this.loader.loadDataset(name as EvalDatasetName);

    return {
      metadata,
      items,
      count: items.length,
    };
  }

  @Get('compare')
  @Permission('ai.settings.manage')
  async compareRuns(
    @Query('baseRunId') baseRunId?: string,
    @Query('targetRunId') targetRunId?: string,
  ) {
    if (!baseRunId || !targetRunId) {
      throw new AppError(400, 'MISSING_COMPARE_RUNS', {
        detail: 'Both baseRunId and targetRunId query parameters are required',
      });
    }

    return this.tenantTx.run(async (tx) => {
      const tenantId = this.tenantTx.currentTenantId();

      const [baseRun, targetRun] = await Promise.all([
        tx
          .selectFrom('ai.eval_runs')
          .selectAll()
          .where('tenant_id', '=', tenantId)
          .where('id', '=', baseRunId)
          .executeTakeFirst(),
        tx
          .selectFrom('ai.eval_runs')
          .selectAll()
          .where('tenant_id', '=', tenantId)
          .where('id', '=', targetRunId)
          .executeTakeFirst(),
      ]);

      if (!baseRun || !targetRun) {
        throw new AppError(404, 'EVAL_RUN_NOT_FOUND', {
          detail: 'One or both evaluation runs could not be found for comparison',
        });
      }

      const [baseItems, targetItems] = await Promise.all([
        tx
          .selectFrom('ai.eval_item_results')
          .selectAll()
          .where('tenant_id', '=', tenantId)
          .where('eval_run_id', '=', baseRunId)
          .execute(),
        tx
          .selectFrom('ai.eval_item_results')
          .selectAll()
          .where('tenant_id', '=', tenantId)
          .where('eval_run_id', '=', targetRunId)
          .execute(),
      ]);

      const baseMetrics = typeof baseRun.metrics === 'string' ? JSON.parse(baseRun.metrics) : baseRun.metrics;
      const targetMetrics = typeof targetRun.metrics === 'string' ? JSON.parse(targetRun.metrics) : targetRun.metrics;

      const baseScore = baseMetrics?.overallScore ?? (baseRun.passed_items / (baseRun.total_items || 1));
      const targetScore = targetMetrics?.overallScore ?? (targetRun.passed_items / (targetRun.total_items || 1));

      // Calculate regressed & fixed items
      const baseMap = new Map(baseItems.map((item) => [item.item_id, item]));
      const regressedItems: Array<{ itemId: string; datasetName: string; basePassed: boolean; targetPassed: boolean; reason?: string }> = [];
      const fixedItems: Array<{ itemId: string; datasetName: string; basePassed: boolean; targetPassed: boolean }> = [];

      for (const tItem of targetItems) {
        const bItem = baseMap.get(tItem.item_id);
        if (bItem) {
          if (bItem.passed && !tItem.passed) {
            regressedItems.push({
              itemId: tItem.item_id,
              datasetName: tItem.dataset_name,
              basePassed: true,
              targetPassed: false,
              reason: tItem.error_message || undefined,
            });
          } else if (!bItem.passed && tItem.passed) {
            fixedItems.push({
              itemId: tItem.item_id,
              datasetName: tItem.dataset_name,
              basePassed: false,
              targetPassed: true,
            });
          }
        }
      }

      // Calculate category score diffs
      const categoryDiffs: Record<string, { baseScore: number; targetScore: number; diff: number }> = {};
      const baseCats = baseMetrics?.categories || {};
      const targetCats = targetMetrics?.categories || {};
      const allCatKeys = new Set([...Object.keys(baseCats), ...Object.keys(targetCats)]);

      for (const cat of allCatKeys) {
        const bScore = baseCats[cat]?.passRate ?? baseCats[cat]?.averageScore ?? 0;
        const tScore = targetCats[cat]?.passRate ?? targetCats[cat]?.averageScore ?? 0;
        categoryDiffs[cat] = {
          baseScore: bScore,
          targetScore: tScore,
          diff: Number((tScore - bScore).toFixed(3)),
        };
      }

      return {
        baseRun: {
          id: baseRun.id,
          gitSha: baseRun.git_sha,
          createdAt: baseRun.created_at,
          totalItems: baseRun.total_items,
          passedItems: baseRun.passed_items,
          failedItems: baseRun.failed_items,
          overallScore: Number(baseScore.toFixed(3)),
          passed: baseRun.passed,
        },
        targetRun: {
          id: targetRun.id,
          gitSha: targetRun.git_sha,
          createdAt: targetRun.created_at,
          totalItems: targetRun.total_items,
          passedItems: targetRun.passed_items,
          failedItems: targetRun.failed_items,
          overallScore: Number(targetScore.toFixed(3)),
          passed: targetRun.passed,
        },
        scoreDiff: Number((targetScore - baseScore).toFixed(3)),
        passedItemsDiff: targetRun.passed_items - baseRun.passed_items,
        failedItemsDiff: targetRun.failed_items - baseRun.failed_items,
        categoryDiffs,
        regressedItems,
        fixedItems,
      };
    });
  }

  @Get()
  @Permission('ai.settings.manage')
  async listEvaluations(
    @Query('limit') limitStr?: string,
    @Query('status') statusFilter?: string,
    @Query('triggerType') triggerTypeFilter?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const limit = Math.min(Math.max(parseInt(limitStr || '20', 10), 1), 100);

    return this.tenantTx.run(async (tx) => {
      const tenantId = this.tenantTx.currentTenantId();
      let query = tx
        .selectFrom('ai.eval_runs')
        .selectAll()
        .where('tenant_id', '=', tenantId);

      if (statusFilter === 'passed') {
        query = query.where('passed', '=', true);
      } else if (statusFilter === 'failed') {
        query = query.where('passed', '=', false);
      }

      if (triggerTypeFilter && triggerTypeFilter !== 'all') {
        query = query.where('trigger_type', '=', triggerTypeFilter);
      }

      if (fromDate) {
        query = query.where('created_at', '>=', new Date(fromDate));
      }

      if (toDate) {
        query = query.where('created_at', '<=', new Date(toDate));
      }

      const rows = await query
        .orderBy('created_at', 'desc')
        .limit(limit)
        .execute();

      return {
        items: rows.map((r) => ({
          id: r.id,
          gitSha: r.git_sha,
          branch: r.branch,
          prNumber: r.pr_number,
          triggerType: r.trigger_type,
          datasetVersion: r.dataset_version,
          totalItems: r.total_items,
          passedItems: r.passed_items,
          failedItems: r.failed_items,
          passed: r.passed,
          durationMs: r.duration_ms,
          createdAt: r.created_at,
          metrics: typeof r.metrics === 'string' ? JSON.parse(r.metrics) : r.metrics,
        })),
        count: rows.length,
      };
    });
  }

  @Get(':id')
  @Permission('ai.settings.manage')
  async getEvaluationDetails(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('status') statusFilter?: string,
    @Query('category') categoryFilter?: string,
    @Query('dataset') datasetFilter?: string,
    @Query('onlyFailed') onlyFailed?: string,
  ) {
    return this.tenantTx.run(async (tx) => {
      const tenantId = this.tenantTx.currentTenantId();
      const run = await tx
        .selectFrom('ai.eval_runs')
        .selectAll()
        .where('tenant_id', '=', tenantId)
        .where('id', '=', id)
        .executeTakeFirst();

      if (!run) {
        throw new AppError(404, 'EVAL_RUN_NOT_FOUND', { detail: 'Evaluation run not found' });
      }

      let itemQuery = tx
        .selectFrom('ai.eval_item_results')
        .selectAll()
        .where('tenant_id', '=', tenantId)
        .where('eval_run_id', '=', id);

      if (statusFilter === 'passed') {
        itemQuery = itemQuery.where('passed', '=', true);
      } else if (statusFilter === 'failed' || onlyFailed === 'true') {
        itemQuery = itemQuery.where('passed', '=', false);
      }

      if (datasetFilter && datasetFilter !== 'all') {
        itemQuery = itemQuery.where('dataset_name', '=', datasetFilter);
      }

      const itemResults = await itemQuery.orderBy('created_at', 'asc').execute();

      const parsedItems = itemResults.map((item) => ({
        id: item.id,
        itemId: item.item_id,
        datasetName: item.dataset_name,
        passed: item.passed,
        latencyMs: item.latency_ms,
        errorMessage: item.error_message,
        inputData: typeof item.input_data === 'string' ? JSON.parse(item.input_data) : item.input_data,
        actualOutput: typeof item.actual_output === 'string' ? JSON.parse(item.actual_output) : item.actual_output,
        evaluationDetails: typeof item.evaluation_details === 'string' ? JSON.parse(item.evaluation_details) : item.evaluation_details,
      }));

      // Apply in-memory category filter if requested (since dataset_name maps to category)
      const filteredItems = categoryFilter && categoryFilter !== 'all'
        ? parsedItems.filter((i) => {
            const ds = DATASET_FILES[i.datasetName as EvalDatasetName];
            return ds && ds.category === categoryFilter;
          })
        : parsedItems;

      return {
        run: {
          ...run,
          metrics: typeof run.metrics === 'string' ? JSON.parse(run.metrics) : run.metrics,
        },
        items: filteredItems,
        totalItemsCount: itemResults.length,
        filteredCount: filteredItems.length,
      };
    });
  }
}
