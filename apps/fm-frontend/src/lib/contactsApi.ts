import { apiGet, apiPost } from './apiClient';

/** GET /contacts item (apps/api/src/platform/contacts/contacts.controller.ts contactDto). */
export interface ApiContact {
  id: string;
  kind: 'person' | 'company';
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  postalAddress: Record<string, string> | null;
  roles: string[];
  version: number;
}

export const CONTACT_ROLES = ['owner', 'occupier', 'committee', 'agent', 'tenant', 'other'] as const;
export type ContactRole = (typeof CONTACT_ROLES)[number];

export async function fetchContacts(params?: { q?: string; cursor?: string }): Promise<{ data: ApiContact[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiContact[]; nextCursor?: string | null }>('/contacts', { limit: 100, q: params?.q, cursor: params?.cursor });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

export interface ContactCreate {
  kind: 'person' | 'company';
  firstName?: string;
  lastName?: string;
  companyName?: string;
  email?: string;
  phone?: string;
  roles?: ContactRole[];
}

/** POST /contacts; blank optional fields are left out (the API rejects an empty email). */
export function createContact(input: ContactCreate): Promise<ApiContact> {
  const body: Record<string, unknown> = { kind: input.kind };
  for (const k of ['firstName', 'lastName', 'companyName', 'email', 'phone'] as const) {
    const v = input[k]?.trim();
    if (v) body[k] = v;
  }
  if (input.roles?.length) body.roles = input.roles;
  return apiPost<ApiContact>('/contacts', body);
}

export function contactName(c: Pick<ApiContact, 'kind' | 'firstName' | 'lastName' | 'companyName'>): string {
  if (c.kind === 'company') return c.companyName || '—';
  return [c.firstName, c.lastName].filter(Boolean).join(' ') || c.companyName || '—';
}
