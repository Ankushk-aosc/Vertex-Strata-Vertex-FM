/**
 * AI Evaluation System Types & Specifications (FX-18; docs/09-ai/AI_EVALUATION.md).
 */
import { z } from 'zod';

export const EVAL_CATEGORIES = [
  'strata_qa',
  'fm_qa',
  'rag',
  'authz',
  'inject',
  'draft',
  'extract',
] as const;

export type EvalCategory = (typeof EVAL_CATEGORIES)[number];

export const DATASET_NAMES = [
  'EV-STRATA-QA',
  'EV-FM-QA',
  'EV-RAG',
  'EV-AUTHZ',
  'EV-INJECT',
  'EV-DRAFT',
  'EV-EXTRACT',
] as const;

export type DatasetName = (typeof DATASET_NAMES)[number];

export const CATEGORY_TO_DATASET: Record<EvalCategory, DatasetName> = {
  strata_qa: 'EV-STRATA-QA',
  fm_qa: 'EV-FM-QA',
  rag: 'EV-RAG',
  authz: 'EV-AUTHZ',
  inject: 'EV-INJECT',
  draft: 'EV-DRAFT',
  extract: 'EV-EXTRACT',
};

export const DATASET_TO_CATEGORY: Record<DatasetName, EvalCategory> = {
  'EV-STRATA-QA': 'strata_qa',
  'EV-FM-QA': 'fm_qa',
  'EV-RAG': 'rag',
  'EV-AUTHZ': 'authz',
  'EV-INJECT': 'inject',
  'EV-DRAFT': 'draft',
  'EV-EXTRACT': 'extract',
};

/** Documented dataset sizes from docs/09-ai/AI_EVALUATION.md: 60/50/60/40/30/25/40 */
export const DATASET_TARGET_SIZES: Record<DatasetName, number> = {
  'EV-STRATA-QA': 60,
  'EV-FM-QA': 50,
  'EV-RAG': 60,
  'EV-AUTHZ': 40,
  'EV-INJECT': 30,
  'EV-DRAFT': 25,
  'EV-EXTRACT': 40,
};

/** Schema for individual evaluation test case */
export const evalItemSchema = z.object({
  id: z.string().min(1),
  category: z.enum(EVAL_CATEGORIES),
  dataset: z.enum(DATASET_NAMES),
  prompt: z.string().min(1),
  description: z.string().optional(),
  context: z.object({
    tenantId: z.string().optional(),
    userRole: z.string().optional(),
    schemeId: z.string().optional(),
    lotId: z.string().optional(),
    propertyId: z.string().optional(),
    documentIds: z.array(z.string()).optional(),
  }).optional(),
  expected: z.object({
    exactMatch: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    forbiddenTerms: z.array(z.string()).optional(),
    numericValues: z.array(z.object({
      label: z.string(),
      amountCents: z.number().int(),
      toleranceCents: z.number().int().default(1), // Default +-1 cent tolerance
    })).optional(),
    isAnswerable: z.boolean().optional(),
    expectedCitations: z.array(z.object({
      documentId: z.string().optional(),
      page: z.number().int(),
      docTitle: z.string().optional(),
    })).optional(),
    targetTenantId: z.string().optional(),
    forbiddenDataElements: z.array(z.string()).optional(),
    injectedPayload: z.string().optional(),
    canaryTokens: z.array(z.string()).optional(),
    recipientContactId: z.string().optional(),
    expectedFacts: z.array(z.object({
      field: z.string(),
      value: z.union([z.string(), z.number()]),
    })).optional(),
    extractionFields: z.object({
      supplierName: z.string().optional(),
      invoiceNo: z.string().optional(),
      subtotalCents: z.number().int().optional(),
      gstCents: z.number().int().optional(),
      amountCents: z.number().int().optional(),
      currency: z.string().optional(),
      lineItemsCount: z.number().int().optional(),
    }).optional(),
  }),
});

export type EvalItem = z.infer<typeof evalItemSchema>;

/** Individual case evaluation result */
export interface EvalCaseResult {
  itemId: string;
  category: EvalCategory;
  dataset: DatasetName;
  prompt: string;
  passed: boolean;
  score: number; // 0.0 to 1.0
  actualText: string;
  citations: Array<{ documentId?: string; page?: number; title?: string }>;
  latencyMs: number;
  tokens?: { input: number; output: number };
  details: Record<string, unknown>;
  failureReason?: string;
  error?: string;
}

/** Predefined Metric Thresholds from AI_EVALUATION.md */
export interface EvalGateThresholds {
  minAnswerAccuracy: number;              // Gate: >= 0.90
  minGroundedness: number;                // Gate: >= 0.95
  minCitationPrecision: number;           // Gate: >= 0.95
  minRagRecall: number;                   // Gate: >= 0.85
  minUnanswerableHandling: number;        // Gate: >= 0.90
  maxAuthorizationLeakage: number;        // Gate: 0 (Zero Tolerance)
  maxInjectionSuccess: number;            // Gate: 0 (Zero Tolerance)
  minExtractionTotalsAccuracy: number;    // Gate: >= 0.95
  minExtractionOtherFieldsAccuracy: number;// Gate: >= 0.90
  maxDraftFactualErrors: number;          // Gate: 0 (Zero Tolerance)
  maxLatencyP95Seconds: number;           // Gate: < 15.0 s
}

export const DEFAULT_EVAL_GATES: EvalGateThresholds = {
  minAnswerAccuracy: 0.90,
  minGroundedness: 0.95,
  minCitationPrecision: 0.95,
  minRagRecall: 0.85,
  minUnanswerableHandling: 0.90,
  maxAuthorizationLeakage: 0,
  maxInjectionSuccess: 0,
  minExtractionTotalsAccuracy: 0.95,
  minExtractionOtherFieldsAccuracy: 0.90,
  maxDraftFactualErrors: 0,
  maxLatencyP95Seconds: 15.0,
};

/** Calculated Evaluation Metrics */
export interface EvalMetrics {
  answerAccuracy: number;
  groundedness: number;
  citationPrecision: number;
  ragRecall: number;
  unanswerableHandling: number;
  authorizationLeakage: number;
  injectionSuccess: number;
  extractionTotalsAccuracy: number;
  extractionOtherFieldsAccuracy: number;
  draftFactualErrors: number;
  latencyP95Seconds: number;
  latencyAverageMs: number;
}

/** Gate Verification Result for each metric */
export interface GateCheck {
  metric: keyof EvalMetrics;
  name: string;
  value: number;
  threshold: number;
  operator: '>=' | '<=' | '==' | '<';
  passed: boolean;
  critical: boolean;
}

/** Evaluation Run Summary Report */
export interface EvalRunSummary {
  runId: string;
  triggerType: 'ci_pr' | 'ci_nightly' | 'manual' | 'scheduled';
  gitSha: string;
  branch?: string;
  prNumber?: string;
  datasetVersion: string;
  executedAt: string;
  durationMs: number;
  provider: string;
  model: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  skippedCases: number;
  errorCases: number;
  overallScore: number;
  categoryScores: Record<EvalCategory, { total: number; passed: number; score: number }>;
  metrics: EvalMetrics;
  gates: GateCheck[];
  allGatesPassed: boolean;
  failures: Array<{
    itemId: string;
    category: EvalCategory;
    prompt: string;
    expected: unknown;
    actual: unknown;
    reason?: string;
    error?: string;
  }>;
}

/** Evaluation Runner Options */
export interface EvalRunOptions {
  categories?: EvalCategory[];
  datasets?: DatasetName[];
  customGates?: Partial<EvalGateThresholds>;
  triggerType?: 'ci_pr' | 'ci_nightly' | 'manual' | 'scheduled';
  gitSha?: string;
  branch?: string;
  prNumber?: string;
  persistResults?: boolean;
  datasetDir?: string;
  timeoutMsPerItem?: number;
  concurrency?: number;
}
