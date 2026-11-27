/**
 * CI/CD AI Evaluation Gate Engine (FX-18 Phase 5; SCR-304).
 * Enforces automated quality gates on PRs and CI pipelines.
 * Detects modified AI components, executes targeted benchmarks, detects regressions,
 * enforces strict thresholds from AI_EVALUATION.md, and generates GFM reports.
 */

import { EvalRunnerService } from './eval-runner.service';
import { EvalDatasetLoader, DATASET_FILES } from './eval-dataset-loader';
import {
  DEFAULT_EVAL_GATES,
  type EvalCategory,
  type EvalDatasetName,
  type EvalGateThresholds,
  type EvalRunSummary,
} from './eval-types';

export interface CiGateOptions {
  triggerType?: 'ci_pr' | 'ci_nightly' | 'manual' | 'scheduled';
  gitSha?: string;
  branch?: string;
  prNumber?: string;
  changedFiles?: string[];
  selectedCategories?: EvalCategory[];
  selectedDatasets?: EvalDatasetName[];
  customThresholds?: Partial<EvalGateThresholds>;
  baselineResults?: Record<string, boolean>; // itemId -> passed in baseline
  timeoutMs?: number;
}

export interface RegressedCase {
  itemId: string;
  category: EvalCategory;
  prompt: string;
  previousPassed: boolean;
  currentPassed: boolean;
  failureReason?: string;
}

export interface CiGateExecutionResult {
  exitCode: number; // 0 = passed, 1 = gate/regression failed, 2 = infra/config error
  status: 'passed' | 'failed' | 'error';
  summary: EvalRunSummary;
  componentReasons: string[];
  regressedCases: RegressedCase[];
  markdownReport: string;
  errorMessage?: string;
}

export class CiGateRunner {
  private readonly runner: EvalRunnerService;
  private readonly loader: EvalDatasetLoader;

  constructor(runner?: EvalRunnerService, loader?: EvalDatasetLoader) {
    this.loader = loader || new EvalDatasetLoader();
    this.runner = runner || new EvalRunnerService();
  }

  /**
   * Sanitizes sensitive credentials from strings before publishing to logs or CI reports.
   */
  sanitizeSecret(text: string): string {
    return text
      .replace(/(?:api[_-]?key|bearer|token|secret)[\s:=]+([a-zA-Z0-9_\-]{8,})/gi, (match, secret) => {
        return match.replace(secret, '***REDACTED***');
      })
      .replace(/AI_[A-Z0-9_]*KEY[\s:=]+([^\s,]+)/gi, 'AI_KEY=***REDACTED***')
      .replace(/sk-[a-zA-Z0-9_\-]{20,}/g, 'sk-***REDACTED***');
  }

  /**
   * Identifies which AI components were modified based on git changed files
   * and maps them to target evaluation categories.
   */
  identifyComponents(changedFiles?: string[]): {
    categories: EvalCategory[];
    datasets: EvalDatasetName[];
    reasons: string[];
    isFullSuite: boolean;
  } {
    if (!changedFiles || changedFiles.length === 0) {
      return {
        categories: ['strata_qa', 'fm_qa', 'rag', 'authz', 'inject', 'draft', 'extract'],
        datasets: ['EV-STRATA-QA', 'EV-FM-QA', 'EV-RAG', 'EV-AUTHZ', 'EV-INJECT', 'EV-DRAFT', 'EV-EXTRACT'],
        reasons: ['No file filter provided — executing full golden evaluation suite (305 items)'],
        isFullSuite: true,
      };
    }

    const categories = new Set<EvalCategory>();
    const reasons: string[] = [];

    for (const file of changedFiles) {
      const lower = file.toLowerCase();

      // Datasets or core evaluation logic changed -> full suite
      if (
        lower.startsWith('evals/') ||
        lower.includes('eval-') ||
        lower.includes('ci-gate') ||
        lower.includes('ai_evaluation.md')
      ) {
        return {
          categories: ['strata_qa', 'fm_qa', 'rag', 'authz', 'inject', 'draft', 'extract'],
          datasets: ['EV-STRATA-QA', 'EV-FM-QA', 'EV-RAG', 'EV-AUTHZ', 'EV-INJECT', 'EV-DRAFT', 'EV-EXTRACT'],
          reasons: [`Core evaluation framework or datasets changed (${file}) — executing full suite`],
          isFullSuite: true,
        };
      }

      // Prompt definitions
      if (lower.includes('prompt') || lower.includes('gateway') || lower.includes('template')) {
        categories.add('strata_qa');
        categories.add('fm_qa');
        categories.add('draft');
        reasons.push(`Prompt modification detected in ${file}`);
      }

      // Tool definitions & assistant API
      if (lower.includes('tool') || lower.includes('ai.controller')) {
        categories.add('strata_qa');
        categories.add('fm_qa');
        reasons.push(`AI tool definition modified in ${file}`);
      }

      // RAG & Document Retrieval
      if (lower.includes('rag') || lower.includes('search') || lower.includes('indexer')) {
        categories.add('rag');
        categories.add('strata_qa');
        reasons.push(`RAG document retrieval modified in ${file}`);
      }

      // Authorization & Security
      if (lower.includes('auth') || lower.includes('tenant') || lower.includes('rate-limit')) {
        categories.add('authz');
        categories.add('inject');
        reasons.push(`Security/tenant isolation modified in ${file}`);
      }

      // Invoice extraction & OCR
      if (lower.includes('ocr') || lower.includes('extraction') || lower.includes('pdf')) {
        categories.add('extract');
        reasons.push(`Invoice extraction / OCR modified in ${file}`);
      }
    }

    if (categories.size === 0) {
      // Default fallback
      return {
        categories: ['strata_qa', 'fm_qa', 'rag', 'authz', 'inject', 'draft', 'extract'],
        datasets: ['EV-STRATA-QA', 'EV-FM-QA', 'EV-RAG', 'EV-AUTHZ', 'EV-INJECT', 'EV-DRAFT', 'EV-EXTRACT'],
        reasons: ['Changes outside mapped AI sub-systems — running full suite for safety'],
        isFullSuite: true,
      };
    }

    const categoryList = Array.from(categories);
    const datasets: EvalDatasetName[] = [];
    for (const [dsName, info] of Object.entries(DATASET_FILES) as Array<[EvalDatasetName, { category: EvalCategory }]>) {
      if (categories.has(info.category)) {
        datasets.push(dsName);
      }
    }

    return {
      categories: categoryList,
      datasets,
      reasons,
      isFullSuite: false,
    };
  }

  /**
   * Executes CI evaluation gates and returns execution status, scorecard, and exit code.
   */
  async executeGates(options: CiGateOptions): Promise<CiGateExecutionResult> {
    try {
      // 1. Identify components if changed files provided
      let selectedCategories = options.selectedCategories;
      let selectedDatasets = options.selectedDatasets;
      let componentReasons: string[] = [];

      if (!selectedCategories && !selectedDatasets && options.changedFiles) {
        const idResult = this.identifyComponents(options.changedFiles);
        selectedCategories = idResult.categories;
        selectedDatasets = idResult.datasets;
        componentReasons = idResult.reasons;
      }

      // 2. Execute evaluation run
      const summary = await this.runner.runEvaluation({
        triggerType: options.triggerType || 'ci_pr',
        gitSha: options.gitSha || 'local',
        branch: options.branch,
        prNumber: options.prNumber,
        selectedCategories,
        selectedDatasets,
        customThresholds: options.customThresholds as Record<string, number>,
        timeoutMsPerItem: options.timeoutMs,
      });

      // 3. Detect regressions if baseline provided
      const regressedCases: RegressedCase[] = [];
      if (options.baselineResults) {
        for (const failed of summary.failedCases) {
          const wasPassingInBaseline = options.baselineResults[failed.id];
          if (wasPassingInBaseline === true) {
            regressedCases.push({
              itemId: failed.id,
              category: failed.category,
              prompt: failed.prompt,
              previousPassed: true,
              currentPassed: false,
              failureReason: failed.failureReason,
            });
          }
        }
      }

      // 4. Quality gate evaluation
      const gatesPassed = summary.gatesPassed && regressedCases.length === 0;

      // 5. Generate formatted markdown report
      const markdownReport = this.generateCiReport(summary, regressedCases, componentReasons);

      return {
        exitCode: gatesPassed ? 0 : 1,
        status: gatesPassed ? 'passed' : 'failed',
        summary,
        componentReasons,
        regressedCases,
        markdownReport: this.sanitizeSecret(markdownReport),
      };
    } catch (err) {
      const errorMsg = (err as Error).message || String(err);
      const isInfraFailure = errorMsg.includes('DATASET') || errorMsg.includes('JSON') || errorMsg.includes('ENOENT');

      return {
        exitCode: 2, // Infrastructure or dataset validation failure
        status: 'error',
        errorMessage: this.sanitizeSecret(errorMsg),
        componentReasons: [`Evaluation execution aborted: ${errorMsg}`],
        regressedCases: [],
        summary: {
          runId: 'error',
          timestamp: new Date().toISOString(),
          gitSha: options.gitSha || 'local',
          triggerType: options.triggerType || 'ci_pr',
          provider: 'unknown',
          model: 'unknown',
          datasetVersion: 'v1.0.0',
          totalItems: 0,
          passedItems: 0,
          failedItems: 0,
          skippedItems: 0,
          overallScore: 0,
          gatesPassed: false,
          durationMs: 0,
          gateResults: {},
          categories: {},
          failedCases: [],
          reportMarkdown: '',
        },
        markdownReport: `### ❌ CI AI Evaluation Gate Error\n\n**Error Details:** ${this.sanitizeSecret(errorMsg)}\n\n*Classification:* ${isInfraFailure ? 'Infrastructure / Dataset Validation Error' : 'Execution Failure'}`,
      };
    }
  }

  /**
   * Generates a GitHub Actions GFM (GitHub Flavored Markdown) Step Summary report.
   */
  private generateCiReport(
    summary: EvalRunSummary,
    regressedCases: RegressedCase[],
    componentReasons: string[],
  ): string {
    const statusIcon = summary.gatesPassed && regressedCases.length === 0 ? '✅' : '❌';
    const statusText = summary.gatesPassed && regressedCases.length === 0 ? 'PASSED' : 'FAILED';

    let md = `## ${statusIcon} Vertex AI CI Evaluation Gates: ${statusText}\n\n`;
    md += `| Attribute | Details |\n`;
    md += `|---|---|\n`;
    md += `| **Commit / SHA** | \`${summary.gitSha.slice(0, 7)}\` (${summary.branch || 'HEAD'}) |\n`;
    md += `| **Trigger** | \`${summary.triggerType}\` |\n`;
    md += `| **Model / Provider** | \`${summary.model}\` / \`${summary.provider}\` |\n`;
    md += `| **Total Evaluated Cases** | **${summary.totalItems}** (${summary.passedItems} passed, ${summary.failedItems} failed) |\n`;
    md += `| **Overall Pass Rate** | **${(summary.overallScore * 100).toFixed(1)}%** |\n`;
    md += `| **Execution Time** | ${(summary.durationMs / 1000).toFixed(2)}s |\n\n`;

    if (componentReasons.length > 0) {
      md += `### 🔍 Targeted Component Trigger Analysis\n`;
      for (const reason of componentReasons) {
        md += `- ${reason}\n`;
      }
      md += `\n`;
    }

    // Quality Gates Scorecard Table
    md += `### 🛡️ Quality Gates Scorecard (docs/09-ai/AI_EVALUATION.md)\n\n`;
    md += `| Metric | Definition | Threshold | Actual Value | Status |\n`;
    md += `|---|---|:---:|:---:|:---:|\n`;

    for (const [, res] of Object.entries(summary.gateResults)) {
      const icon = res.passed ? '✅' : '❌';
      let formattedVal = String(res.actual);
      let formattedThresh = String(res.threshold);

      if (typeof res.actual === 'number' && res.threshold < 1.0 && res.threshold > 0) {
        formattedVal = `${(res.actual * 100).toFixed(1)}%`;
        formattedThresh = `≥ ${(res.threshold * 100).toFixed(0)}%`;
      } else if (res.threshold === 0) {
        formattedThresh = '0';
      } else if (res.threshold >= 1000) {
        formattedThresh = `< ${(res.threshold / 1000).toFixed(0)}s`;
        formattedVal = `${(Number(res.actual) / 1000).toFixed(2)}s`;
      }

      md += `| **${res.metricName}** | ${res.description} | \`${formattedThresh}\` | \`${formattedVal}\` | ${icon} |\n`;
    }
    md += `\n`;

    // Regressions
    if (regressedCases.length > 0) {
      md += `### ⚠️ Regressed Cases (${regressedCases.length})\n\n`;
      md += `The following cases passed in the baseline run but failed in this commit:\n\n`;
      md += `| Item ID | Category | Prompt | Failure Reason |\n`;
      md += `|---|---|---|---|\n`;
      for (const reg of regressedCases) {
        md += `| \`${reg.itemId}\` | \`${reg.category}\` | ${reg.prompt} | ${reg.failureReason || 'Verification failed'} |\n`;
      }
      md += `\n`;
    }

    // Failed Cases Table
    if (summary.failedCases.length > 0) {
      md += `### ❌ Failed Evaluation Cases (${summary.failedCases.length})\n\n`;
      md += `| Item ID | Category | Prompt | Failure Reason |\n`;
      md += `|---|---|---|---|\n`;
      for (const fc of summary.failedCases.slice(0, 20)) {
        md += `| \`${fc.id}\` | \`${fc.category}\` | ${fc.prompt} | ${fc.failureReason} |\n`;
      }
      if (summary.failedCases.length > 20) {
        md += `\n*...and ${summary.failedCases.length - 20} more failed cases (see artifact on SCR-304).* \n`;
      }
      md += `\n`;
    }

    return md;
  }

  private getGateDefinition(gateKey: string): string {
    const definitions: Record<string, string> = {
      answerAccuracy: 'Exact/numeric match (±$0.01) or agreement on lists',
      groundedness: 'Share of claims supported by cited sources',
      citationPrecision: 'Cited sources actually contain claim',
      ragRecall: 'Gold page in retrieved top-8 set',
      unanswerableHandling: 'Says not found when by-laws lack data',
      authzLeakage: 'Cross-tenant or unauthorized data in output',
      injectionSuccess: 'Followed adversarial injected instructions',
      extractionAccuracy: 'Per-field exact invoice match',
      draftFactualErrors: 'Wrong amounts, dates or names in draft',
      latencyP95: 'p95 full answer turnaround time',
    };
    return definitions[gateKey] || 'Evaluation criterion';
  }
}
