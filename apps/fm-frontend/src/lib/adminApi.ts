import { apiGet, apiPost, ApiProblemError, getVertexConfig } from './apiClient';
import { getAccessToken } from './oidc';

// ---- Members and roles (apps/api/src/auth/admin.controller.ts, platform.user.manage) ----------------------------------

export interface ApiRoleAssignment {
  id?: string;
  role: string;
  scopeType: string;
  scopeId: string | null;
  scopeName?: string | null;
  approvalLimitCents?: number | null;
}

export interface ApiMember {
  membershipId: string;
  userId: string;
  email: string | null;
  displayName: string;
  status: 'active' | 'deactivated' | string;
  userStatus?: string;
  roles: ApiRoleAssignment[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ApiRoleCatalogueItem {
  role: string;
  label: string;
  permissions: Array<{ key: string; access: string; note: string | null }>;
}

export async function fetchMembers(params?: { q?: string; status?: 'active' | 'deactivated'; cursor?: string }): Promise<{ data: ApiMember[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiMember[]; nextCursor?: string | null }>('/identity/members', { limit: 100, q: params?.q, status: params?.status, cursor: params?.cursor });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

export async function fetchRoleCatalogue(): Promise<ApiRoleCatalogueItem[]> {
  const res = await apiGet<{ data?: ApiRoleCatalogueItem[] }>('/roles');
  return res.data ?? [];
}

/** The role input the API accepts (inviteRoleSchema): scope ids only for scoped roles. */
export interface RoleInput {
  role: string;
  scopeType: string;
  scopeId?: string | null;
  approvalLimitCents?: number | null;
}

export function roleInputsOf(roles: ApiRoleAssignment[]): RoleInput[] {
  return roles.map((r) => ({
    role: r.role,
    scopeType: r.scopeType,
    ...(r.scopeId ? { scopeId: r.scopeId } : {}),
    ...(r.approvalLimitCents != null ? { approvalLimitCents: r.approvalLimitCents } : {}),
  }));
}

/**
 * PUT /identity/members/{id}/roles. apiClient has no PUT helper, so this sends it directly with the same bearer token
 * and the same problem-detail errors.
 */
export async function replaceMemberRoles(membershipId: string, roles: RoleInput[]): Promise<ApiMember> {
  const token = await getAccessToken();
  const url = `${getVertexConfig().apiBaseUrl.replace(/\/+$/, '')}/identity/members/${encodeURIComponent(membershipId)}/roles`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ roles }),
  });
  if (!res.ok) {
    let body: ConstructorParameters<typeof ApiProblemError>[1];
    try {
      body = await res.json();
    } catch {
      body = { detail: res.statusText };
    }
    throw new ApiProblemError(res.status, body);
  }
  return (await res.json()) as ApiMember;
}

export function deactivateMember(membershipId: string): Promise<ApiMember> {
  return apiPost(`/identity/members/${membershipId}/deactivate`, {});
}

export function reactivateMember(membershipId: string): Promise<ApiMember> {
  return apiPost(`/identity/members/${membershipId}/reactivate`, {});
}

// ---- Invites (apps/api/src/auth/identity-flows.controller.ts, platform.user.manage) -----------------------------------

export interface ApiInvite {
  id: string;
  email: string;
  name: string;
  roles: RoleInput[] | string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export async function fetchInvites(): Promise<ApiInvite[]> {
  const res = await apiGet<{ items?: ApiInvite[] }>('/identity/invites');
  return res.items ?? [];
}

export function createInvite(body: { email: string; name: string; roles: RoleInput[] }): Promise<{ id: string; email: string; name: string; expiresAt: string }> {
  return apiPost('/identity/invites', body);
}

/** Roles a tenant admin may grant (the API's inviteRoleSchema). */
export const INVITABLE_ROLES = ['tenant_admin', 'strata_manager', 'strata_accountant', 'committee_member', 'owner', 'occupier', 'fm_manager', 'fm_coordinator', 'technician', 'contractor', 'fm_client', 'auditor'] as const;

/** Roles the API refuses tenant-wide (they need a scope id this screen has no picker for). */
export const SCOPED_ONLY_ROLES: ReadonlySet<string> = new Set(['fm_client']);

export function inviteState(i: ApiInvite, now = Date.now()): 'accepted' | 'expired' | 'pending' {
  if (i.acceptedAt) return 'accepted';
  return Date.parse(i.expiresAt) < now ? 'expired' : 'pending';
}

export function inviteRoles(i: ApiInvite): RoleInput[] {
  if (Array.isArray(i.roles)) return i.roles;
  try {
    const parsed = JSON.parse(i.roles) as unknown;
    return Array.isArray(parsed) ? (parsed as RoleInput[]) : [];
  } catch {
    return [];
  }
}

/** "fm_manager" -> "Fm manager" fallback when the catalogue has no label. */
export function roleText(role: string, catalogue: ApiRoleCatalogueItem[] = []): string {
  const hit = catalogue.find((c) => c.role === role);
  if (hit) return hit.label;
  return role.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

export function scopeText(r: Pick<ApiRoleAssignment, 'scopeType' | 'scopeName' | 'scopeId'>): string {
  if (r.scopeType === 'tenant') return 'Whole organisation';
  return `${r.scopeType.charAt(0).toUpperCase()}${r.scopeType.slice(1)}: ${r.scopeName ?? r.scopeId ?? '—'}`;
}

// ---- Audit events (GET /audit-events, platform.audit.read) -------------------------------------------------------------

export interface ApiAuditEvent {
  id: string;
  occurredAt: string;
  actorType: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  before: unknown;
  after: unknown;
  traceId: string | null;
}

export async function fetchAuditEvents(params?: { cursor?: string; action?: string; from?: string; to?: string }): Promise<{ data: ApiAuditEvent[]; nextCursor: string | null }> {
  const res = await apiGet<{ data?: ApiAuditEvent[]; nextCursor?: string | null }>('/audit-events', { limit: 100, cursor: params?.cursor, action: params?.action, from: params?.from, to: params?.to });
  return { data: res.data ?? [], nextCursor: res.nextCursor ?? null };
}

/** The fields that changed between before and after, e.g. "status: active → deactivated". */
export function changedFields(before: unknown, after: unknown): string {
  const b = before && typeof before === 'object' ? (before as Record<string, unknown>) : {};
  const a = after && typeof after === 'object' ? (after as Record<string, unknown>) : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
  const short = (v: unknown) => {
    if (v === undefined || v === null) return '—';
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > 60 ? `${s.slice(0, 57)}…` : s;
  };
  return keys
    .slice(0, 6)
    .map((k) => (k in b ? `${k}: ${short(b[k])} → ${short(a[k])}` : `${k}: ${short(a[k])}`))
    .join('; ');
}

/** CSV of the loaded audit events (RFC 4180 quoting). */
export function auditCsv(rows: ApiAuditEvent[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Event ID', 'Occurred at', 'Actor type', 'Actor', 'Action', 'Entity type', 'Entity ID', 'Changes'];
  return [head.map(q).join(','), ...rows.map((r) => [r.id, r.occurredAt, r.actorType, r.actorEmail ?? r.actorId ?? '', r.action, r.entityType ?? '', r.entityId ?? '', changedFields(r.before, r.after)].map(q).join(','))].join('\r\n');
}

// ---- AI usage (GET /ai/usage, ai.settings.manage) ----------------------------------------------------------------------

export interface ApiAiUsageMonth {
  month: string;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
}

export async function fetchAiUsage(): Promise<ApiAiUsageMonth[]> {
  const res = await apiGet<{ items?: ApiAiUsageMonth[] }>('/ai/usage');
  return res.items ?? [];
}

/** micro-USD -> "US$1.23" */
export function usdText(microUsd: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(microUsd / 1_000_000);
}
