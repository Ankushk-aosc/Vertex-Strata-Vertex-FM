import { apiGet, apiPost } from './apiClient';
import type { ApiWorkOrder } from './fmApi';

/** FM inspections (FX-07; API #113): templates, inspections, results by the assignee, follow-up work orders. */

export interface InspectionTemplate {
  id: string;
  name: string;
  items: Array<{ id: string; label: string; critical: boolean }>;
}

export type ItemOutcome = 'pass' | 'fail' | 'na';

export interface Inspection {
  id: string;
  workOrder: ApiWorkOrder & { propertyId?: string; type?: string };
  template: { id: string; name: string } | null;
  items: Array<{ id: string; label: string; critical: boolean; outcome: ItemOutcome | null; note: string | null; followUpWorkOrderId: string | null }>;
  outcome: 'pass' | 'fail' | null;
}

export const fetchTemplates = async () => (await apiGet<{ data: InspectionTemplate[] }>('/fm/inspection-templates')).data;

export const createTemplate = (name: string, items: Array<{ label: string; critical?: boolean }>) => apiPost<InspectionTemplate>('/fm/inspection-templates', { name, items });

export const fetchInspections = async (outcome?: 'pass' | 'fail' | 'open') => (await apiGet<{ data: Inspection[] }>('/fm/inspections', outcome ? { outcome } : undefined)).data;

export const createInspection = (input: { propertyId: string; templateId: string; priority?: 'P1' | 'P2' | 'P3' | 'P4'; description?: string }) => apiPost<Inspection>('/fm/inspections', input);

export const recordResults = (id: string, results: Array<{ itemId: string; outcome: ItemOutcome; note?: string | null }>) => apiPost<Inspection>(`/fm/inspections/${encodeURIComponent(id)}/results`, { results });

export const raiseFollowUps = (id: string, itemIds?: string[]) => apiPost<{ created: string[]; inspection: Inspection }>(`/fm/inspections/${encodeURIComponent(id)}/follow-ups`, itemIds?.length ? { itemIds } : {});

/** "2 of 5 answered". */
export const answeredText = (i: Pick<Inspection, 'items'>) => `${i.items.filter((x) => x.outcome !== null).length} of ${i.items.length} answered`;

/** Failed items without a follow-up yet. */
export const pendingFollowUps = (i: Pick<Inspection, 'items'>) => i.items.filter((x) => x.outcome === 'fail' && !x.followUpWorkOrderId);
