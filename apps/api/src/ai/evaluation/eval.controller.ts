/**
 * Evaluation Controller for FX-18 AI Evaluation Governance (SCR-304).
 * Exposes endpoints to trigger evaluation runs and inspect benchmarks.
 */

import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { AppError } from '../../core/errors';
import { EvalRunnerService } from './eval-runner.service';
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

  @Get()
  @Permission('ai.settings.manage')
  async listEvaluations(
    @Query('limit') limitStr?: string,
  ) {
    const limit = Math.min(Math.max(parseInt(limitStr || '20', 10), 1), 100);

    return this.tenantTx.run(async (tx) => {
      const tenantId = this.tenantTx.currentTenantId();
      const rows = await tx
        .selectFrom('ai.eval_runs')
        .selectAll()
        .where('tenant_id', '=', tenantId)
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
  async getEvaluationDetails(@Param('id', ParseUUIDPipe) id: string) {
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

      const itemResults = await tx
        .selectFrom('ai.eval_item_results')
        .selectAll()
        .where('tenant_id', '=', tenantId)
        .where('eval_run_id', '=', id)
        .orderBy('created_at', 'asc')
        .execute();

      return {
        run: {
          ...run,
          metrics: typeof run.metrics === 'string' ? JSON.parse(run.metrics) : run.metrics,
        },
        items: itemResults.map((item) => ({
          id: item.id,
          itemId: item.item_id,
          datasetName: item.dataset_name,
          passed: item.passed,
          latencyMs: item.latency_ms,
          errorMessage: item.error_message,
          inputData: typeof item.input_data === 'string' ? JSON.parse(item.input_data) : item.input_data,
          actualOutput: typeof item.actual_output === 'string' ? JSON.parse(item.actual_output) : item.actual_output,
          evaluationDetails: typeof item.evaluation_details === 'string' ? JSON.parse(item.evaluation_details) : item.evaluation_details,
        })),
      };
    });
  }
}
