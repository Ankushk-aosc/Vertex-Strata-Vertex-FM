-- FX-18: Full AI Evaluation Datasets, CI Gates & Evaluation Persistence (SCR-304)
-- Records evaluation runs, dataset versions, gate pass/fail statuses, and per-item telemetry.

CREATE TABLE IF NOT EXISTS ai.eval_runs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  git_sha text NOT NULL,
  branch text,
  pr_number text,
  trigger_type text NOT NULL CHECK (trigger_type IN ('ci_pr', 'ci_nightly', 'manual', 'scheduled')),
  dataset_version text NOT NULL DEFAULT 'v1.0.0',
  total_items integer NOT NULL,
  passed_items integer NOT NULL,
  failed_items integer NOT NULL,
  skipped_items integer NOT NULL DEFAULT 0,
  error_items integer NOT NULL DEFAULT 0,
  overall_score double precision NOT NULL DEFAULT 0.0,
  category_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  passed boolean NOT NULL DEFAULT false,
  duration_ms integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS ai.eval_item_results (
  id uuid PRIMARY KEY,
  eval_run_id uuid NOT NULL REFERENCES ai.eval_runs(id) ON DELETE CASCADE,
  dataset_name text NOT NULL,
  item_id text NOT NULL,
  passed boolean NOT NULL,
  score double precision NOT NULL DEFAULT 0.0,
  prompt text NOT NULL,
  actual_output jsonb NOT NULL,
  expected_output jsonb,
  evaluation_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  latency_ms integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Fast lookup indexes
CREATE INDEX IF NOT EXISTS idx_eval_runs_tenant_created ON ai.eval_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eval_runs_git_sha ON ai.eval_runs(tenant_id, git_sha);
CREATE INDEX IF NOT EXISTS idx_eval_item_results_run ON ai.eval_item_results(eval_run_id, passed);
CREATE INDEX IF NOT EXISTS idx_eval_item_results_dataset ON ai.eval_item_results(dataset_name, item_id);

-- Enable Row-Level Security
SELECT platform.enable_tenant_rls('ai', 'eval_runs');
