import { apiDownload, apiGet, apiPost } from './apiClient';

// ---- 10-year asset lifecycle (CAPEX) plans: /fm/asset-plans (OPENAPI.yaml) -------------------------------------------

export type AssumedInput = 'installYear' | 'usefulLife' | 'replacementCost' | 'condition' | 'criticality';

export interface ApiAssetPlanSummary {
  id: string;
  name: string;
  scope: { propertyId?: string; tenant?: boolean };
  startYear: number;
  horizonYears: number;
  escalationPct: number;
  /** draft | published */
  status: string;
  currency: string;
}

export interface ApiAssetPlanLine {
  id: string;
  assetId: string;
  assetName: string;
  assetCode: string;
  year: number;
  action: string;
  /** Escalated replacement cost for that year. */
  costCents: number;
  /** criticality x (6 - adjusted remaining life), higher = more urgent (docs/03-fm/ASSET_LIFECYCLE.md). */
  priority: number;
  assumedInputs: AssumedInput[];
}

export interface ApiAssetPlan extends ApiAssetPlanSummary {
  yearlyCapex: Array<{ year: number; totalCents: number }>;
  lines: ApiAssetPlanLine[];
}

export async function fetchAssetPlans(): Promise<ApiAssetPlanSummary[]> {
  return (await apiGet<{ items?: ApiAssetPlanSummary[] }>('/fm/asset-plans')).items ?? [];
}

export function fetchAssetPlan(id: string): Promise<ApiAssetPlan> {
  return apiGet<ApiAssetPlan>(`/fm/asset-plans/${id}`);
}

/** Generates a new draft plan from the current asset register. */
export function createAssetPlan(body: { name: string; startYear: number; escalationPct: number; propertyId?: string }): Promise<ApiAssetPlan> {
  return apiPost<ApiAssetPlan>('/fm/asset-plans', body);
}

export function publishAssetPlan(id: string): Promise<ApiAssetPlan> {
  return apiPost<ApiAssetPlan>(`/fm/asset-plans/${id}/publish`, {});
}

export function exportAssetPlanCsv(id: string): Promise<Blob> {
  return apiDownload(`/fm/asset-plans/${id}/export`, { format: 'csv' });
}

export const ASSUMED_TEXT: Record<AssumedInput, string> = {
  installYear: 'install year',
  usefulLife: 'useful life',
  replacementCost: 'replacement cost',
  condition: 'condition',
  criticality: 'criticality',
};
