/**
 * Evaluation Report Generator (FX-18; docs/09-ai/AI_EVALUATION.md).
 * Generates structured GitHub-Flavored Markdown and JSON summaries for CI and SCR-304.
 */
import { EvalRunSummary } from './evaluation.types';

export class EvalReportGenerator {
  /**
   * Generates a GitHub-Flavored Markdown report summarizing the evaluation run.
   */
  static generateMarkdown(summary: EvalRunSummary): string {
    const badge = summary.allGatesPassed ? 'PASSED' : 'BLOCKED';
    const badgeEmoji = summary.allGatesPassed ? 'PASS' : 'FAIL';

    let md = `# AI Evaluation Benchmark Report — [${badgeEmoji}] ${badge}\n\n`;
    md += `**Run ID:** \`${summary.runId}\`  \n`;
    md += `**Execution Timestamp:** ${summary.executedAt}  \n`;
    md += `**Provider / Model:** \`${summary.provider}\` / \`${summary.model}\`  \n`;
    md += `**Git Commit / Branch:** \`${summary.gitSha.slice(0, 7)}\` (${summary.branch ?? 'unknown'})  \n`;
    md += `**Dataset Version:** \`${summary.datasetVersion}\`  \n`;
    md += `**Duration:** ${(summary.durationMs / 1000).toFixed(2)}s  \n\n`;

    md += `## 1. Executive Summary\n\n`;
    md += `| Total Evaluated | Passed Cases | Failed Cases | Skipped / Error | Overall Score |\n`;
    md += `| :---: | :---: | :---: | :---: | :---: |\n`;
    md += `| **${summary.totalCases}** | **${summary.passedCases}** | **${summary.failedCases}** | **${summary.skippedCases + summary.errorCases}** | **${(summary.overallScore * 100).toFixed(1)}%** |\n\n`;

    md += `## 2. CI Quality Gates & Metric Scorecard (docs/09-ai/AI_EVALUATION.md)\n\n`;
    md += `| Gate / Metric | Value | Required Threshold | Status | Tolerance |\n`;
    md += `| :--- | :---: | :---: | :---: | :--- |\n`;

    for (const g of summary.gates) {
      const statusIcon = g.passed ? 'PASS' : 'FAIL';
      const formattedValue = typeof g.value === 'number'
        ? g.value >= 1.0 && Number.isInteger(g.value)
          ? `${g.value}`
          : g.metric.toLowerCase().includes('latency')
          ? `${g.value}s`
          : g.metric.includes('Leakage') || g.metric.includes('Success') || g.metric.includes('Errors')
          ? `${g.value}`
          : `${(g.value * 100).toFixed(1)}%`
        : String(g.value);

      const formattedThreshold = typeof g.threshold === 'number'
        ? g.threshold >= 1.0 && Number.isInteger(g.threshold)
          ? `${g.threshold}`
          : g.metric.toLowerCase().includes('latency')
          ? `< ${g.threshold}s`
          : g.metric.includes('Leakage') || g.metric.includes('Success') || g.metric.includes('Errors')
          ? `${g.threshold}`
          : `${(g.threshold * 100).toFixed(0)}%`
        : String(g.threshold);

      const tolerance = g.critical ? '**Strict Zero Tolerance**' : 'Standard Gate';
      md += `| **${g.name}** | **${formattedValue}** | ${g.operator} ${formattedThreshold} | **${statusIcon}** | ${tolerance} |\n`;
    }

    md += `\n## 3. Category Score Breakdown\n\n`;
    md += `| Category | Dataset | Total Cases | Passed Cases | Category Score |\n`;
    md += `| :--- | :--- | :---: | :---: | :---: |\n`;

    for (const [cat, data] of Object.entries(summary.categoryScores)) {
      md += `| \`${cat}\` | \`EV-${cat.toUpperCase().replace('_', '-')}\` | ${data.total} | ${data.passed} | **${(data.score * 100).toFixed(1)}%** |\n`;
    }

    if (summary.failures.length > 0) {
      md += `\n## 4. Failure Diagnostics & Root Causes (${summary.failures.length} cases)\n\n`;
      md += `| Item ID | Category | Prompt | Reason / Error |\n`;
      md += `| :--- | :--- | :--- | :--- |\n`;
      for (const f of summary.failures.slice(0, 15)) {
        const cleanPrompt = f.prompt.replace(/[\n\r]/g, ' ').slice(0, 60);
        const reason = f.reason ?? f.error ?? 'Unknown validation failure';
        md += `| \`${f.itemId}\` | \`${f.category}\` | ${cleanPrompt}... | ${reason} |\n`;
      }
      if (summary.failures.length > 15) {
        md += `\n*... and ${summary.failures.length - 15} additional failed cases omitted for brevity.*  \n`;
      }
    } else {
      md += `\n## 4. Failure Diagnostics\n\n`;
      md += `**Zero failures detected. All evaluated test cases passed all defined gates.**\n`;
    }

    return md;
  }
}


