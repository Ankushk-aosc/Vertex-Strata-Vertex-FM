/**
 * Vertex Strata AI Evaluation Dashboard Page (FX-18 Phase 4; SCR-304).
 * Connects the AiEvalDashboard UI to the real backend evaluation endpoints via useApi().
 */

import { AiEvalDashboard, type AiEvalApi } from '@vertex/shared-ui';
import { useApi } from '@vertex/web-platform';
import { useMemo } from 'react';

const problemOf = (e: unknown) =>
  e && typeof e === 'object'
    ? (e as { detail?: string; title?: string; code?: string })
    : { detail: String(e) };

export function AiEvalPage() {
  const api = useApi();

  const evalApi: AiEvalApi = useMemo(
    () => ({
      async fetchSummary() {
        const { data, error } = await (api as any).GET('/ai/evaluations/summary');
        if (error || !data) throw problemOf(error);
        return data;
      },

      async fetchDatasets() {
        const { data, error } = await (api as any).GET('/ai/evaluations/datasets');
        if (error || !data) throw problemOf(error);
        return data;
      },

      async fetchDatasetItems(name: string) {
        const { data, error } = await (api as any).GET(`/ai/evaluations/datasets/${name}`);
        if (error || !data) throw problemOf(error);
        return data;
      },

      async fetchRuns(params) {
        const queryParams = new URLSearchParams();
        if (params?.status) queryParams.set('status', params.status);
        if (params?.triggerType) queryParams.set('triggerType', params.triggerType);
        if (params?.fromDate) queryParams.set('fromDate', params.fromDate);
        if (params?.toDate) queryParams.set('toDate', params.toDate);

        const qs = queryParams.toString() ? `?${queryParams.toString()}` : '';
        const { data, error } = await (api as any).GET(`/ai/evaluations${qs}`);
        if (error || !data) throw problemOf(error);
        return data;
      },

      async fetchRunDetails(id: string, params) {
        const queryParams = new URLSearchParams();
        if (params?.status) queryParams.set('status', params.status);
        if (params?.category) queryParams.set('category', params.category);
        if (params?.dataset) queryParams.set('dataset', params.dataset);
        if (params?.onlyFailed) queryParams.set('onlyFailed', 'true');

        const qs = queryParams.toString() ? `?${queryParams.toString()}` : '';
        const { data, error } = await (api as any).GET(`/ai/evaluations/${id}${qs}`);
        if (error || !data) throw problemOf(error);
        return data;
      },

      async compareRuns(baseRunId: string, targetRunId: string) {
        const { data, error } = await (api as any).GET(
          `/ai/evaluations/compare?baseRunId=${encodeURIComponent(baseRunId)}&targetRunId=${encodeURIComponent(targetRunId)}`,
        );
        if (error || !data) throw problemOf(error);
        return data;
      },

      async triggerRun(opts) {
        const { data, error } = await (api as any).POST('/ai/evaluations/run', {
          body: {
            triggerType: opts.triggerType || 'manual',
            selectedCategories: opts.selectedCategories,
            selectedDatasets: opts.selectedDatasets,
          },
        });
        if (error || !data) throw problemOf(error);
        return data;
      },
    }),
    [api],
  );

  return <AiEvalDashboard api={evalApi} />;
}
