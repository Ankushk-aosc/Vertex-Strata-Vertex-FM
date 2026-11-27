-- FX-18: Full AI Evaluation Datasets, CI Gates & Evaluation Persistence (SCR-304)
CREATE TABLE IF NOT EXISTS ai.eval_runs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  git_sha text NOT NULL DEFAULT 'local',
  branch text,
  pr_number text,
  trigger_type text NOT NULL CHECK (trigger_type IN ('ci_pr', 'ci_nightly', 'manual', 'scheduled')),
  dataset_version text NOT NULL DEFAULT 'v1.0.0',
  total_items integer NOT NULL,
  passed_items integer NOT NULL,
  failed_items integer NOT NULL,
  skipped_items integer NOT NULL DEFAULT 0,
  metrics jsonb NOT NULL,
  passed boolean NOT NULL DEFAULT false,
  duration_ms integer NOT NULL,
  report_markdown text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_eval_runs_tenant_created ON ai.eval_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eval_runs_git_sha ON ai.eval_runs(tenant_id, git_sha);
SELECT platform.enable_tenant_rls('ai', 'eval_runs');

CREATE TABLE IF NOT EXISTS ai.eval_item_results (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  eval_run_id uuid NOT NULL REFERENCES ai.eval_runs(id) ON DELETE CASCADE,
  dataset_name text NOT NULL,
  item_id text NOT NULL,
  passed boolean NOT NULL,
  input_data jsonb NOT NULL,
  actual_output jsonb NOT NULL,
  evaluation_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  latency_ms integer NOT NULL,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_eval_item_results_run ON ai.eval_item_results(tenant_id, eval_run_id, passed);
SELECT platform.enable_tenant_rls('ai', 'eval_item_results');
