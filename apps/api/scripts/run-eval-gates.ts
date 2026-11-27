#!/usr/bin/env node
/**
 * CLI Entrypoint for CI/CD AI Evaluation Gates (FX-18 Phase 5; SCR-304).
 * Run locally via: pnpm eval:ci [--all] [--categories=strata_qa,fm_qa] [--baseline=baseline.json]
 */

import { execSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CiGateRunner } from '../src/ai/evaluation/ci-gate-runner';
import type { EvalCategory, EvalDatasetName } from '../src/ai/evaluation/eval-types';

const CATEGORY_MAP: Record<string, EvalCategory> = {
  strata_qa: 'strata_qa',
  fm_qa: 'fm_qa',
  rag: 'rag',
  authz: 'authz',
  security_authz: 'authz',
  inject: 'inject',
  security_injection: 'inject',
  draft: 'draft',
  owner_draft: 'draft',
  extract: 'extract',
  invoice_extraction: 'extract',
};

async function main() {
  const args = process.argv.slice(2);
  const isFullSuite = args.includes('--all');

  let selectedCategories: EvalCategory[] | undefined;
  let selectedDatasets: EvalDatasetName[] | undefined;
  let changedFiles: string[] | undefined;
  let baselineResults: Record<string, boolean> | undefined;

  for (const arg of args) {
    if (arg.startsWith('--categories=')) {
      const rawCategories = arg.replace('--categories=', '').split(/[,\s]+/).filter(Boolean);
      selectedCategories = rawCategories.map((c) => CATEGORY_MAP[c.toLowerCase()] || (c as EvalCategory));
    } else if (arg.startsWith('--datasets=')) {
      selectedDatasets = arg.replace('--datasets=', '').split(/[,\s]+/).filter(Boolean) as EvalDatasetName[];
    } else if (arg.startsWith('--changed-files=')) {
      changedFiles = arg.replace('--changed-files=', '').split(/[,\s]+/).map((f) => f.trim()).filter(Boolean);
    } else if (arg.startsWith('--baseline=')) {
      const baselinePath = resolve(arg.replace('--baseline=', ''));
      if (existsSync(baselinePath)) {
        baselineResults = JSON.parse(readFileSync(baselinePath, 'utf-8'));
      }
    }
  }

  // If running in Git / GitHub Actions and no explicit target is given, inspect changed files
  if (!isFullSuite && !selectedCategories && !selectedDatasets && !changedFiles) {
    try {
      const baseRef = process.env.GITHUB_BASE_REF;
      let diffCmd = 'git diff --name-only HEAD~1';
      if (baseRef) {
        diffCmd = `git diff --name-only origin/${baseRef}...HEAD`;
      }
      const output = execSync(diffCmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
      changedFiles = output.split('\n').map((l) => l.trim()).filter(Boolean);
    } catch {
      // In non-git or shallow clone, fallback to all
      changedFiles = undefined;
    }
  }

  console.log('🤖 Initializing Vertex AI Evaluation CI Gates (FX-18)...');
  const gateRunner = new CiGateRunner();

  const gitSha = process.env.GITHUB_SHA || process.env.GIT_COMMIT || 'local';
  const branch = process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME || 'HEAD';
  const prNumber = process.env.GITHUB_EVENT_PULL_REQUEST_NUMBER;

  const result = await gateRunner.executeGates({
    triggerType: prNumber ? 'ci_pr' : 'manual',
    gitSha,
    branch,
    prNumber,
    changedFiles: isFullSuite ? undefined : changedFiles,
    selectedCategories,
    selectedDatasets,
    baselineResults,
  });

  // Output formatted markdown to stdout
  console.log('\n' + result.markdownReport);

  // If in GitHub Actions, append to GITHUB_STEP_SUMMARY
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.markdownReport + '\n');
    } catch (err) {
      console.warn('Could not write to GITHUB_STEP_SUMMARY:', (err as Error).message);
    }
  }

  if (result.exitCode === 0) {
    console.log('\n✅ All quality gates satisfied. CI checks passed.');
  } else if (result.exitCode === 1) {
    console.error('\n❌ CI Quality Gate Violation: one or more gates failed or regressions detected.');
  } else {
    console.error('\n💥 CI Evaluation Infrastructure Error:', result.errorMessage);
  }

  process.exit(result.exitCode);
}

main().catch((err) => {
  console.error('Fatal Evaluation Gate Error:', err);
  process.exit(2);
});
