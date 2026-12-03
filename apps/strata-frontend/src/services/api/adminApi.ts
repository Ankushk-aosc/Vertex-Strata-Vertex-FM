import { apiGet, apiSend } from './vertexApi';

/**
 * Tenant administration (SEC-19; apps/api/src/auth/admin.controller.ts and identity-flows.controller.ts):
 * members and their roles, invites, the role catalogue (platform.user.manage), the tenant's own settings
 * (platform.settings.manage) and the audit log (platform.audit.read). The API enforces every permission; the screens
 * only hide what the signed-in user would be refused.
 */

export type ScopeType = 'tenant' | 'scheme' | 'lot' | 'region' | 'property' | 'supplier' | 'client';

export interface RoleAssignment {
  id?: string;
  role: string;
  scopeType: ScopeType;
  scopeId: string | null;
  scopeName?: string | null;
  approvalLimitCents: number | null;
}

export interface Member {
  membershipId: string;
  userId: string;
  email: string | null;
  displayName: string;
  /** active | deactivated */
  status: string;
  userStatus: string;
  roles: RoleAssignment[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Page<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface RoleInfo {
  role: string;
  label: string;
  permissions: Array<{ key: string; access: string; note: string | null }>;
}

export interface Invite {
  id: string;
  email: string;
  name: string;
  roles: Array<{ role: string; scopeType?: string; scopeId?: string | null }> | string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export interface TenantSettings {
  id: string;
  name: string;
  slug: string;
  products: string[] | null;
  currency: string;
  timezone: string;
  locale: string;
  jurisdiction: string | null;
  status: string;
  branding: { primaryColour: string | null; logoDocumentId: string | null };
  sso: { configured: boolean };
  updatedAt: string;
}

export interface SettingsPatch {
  name?: string;
  timezone?: string;
  locale?: string;
  branding?: { primaryColour?: string | null };
}

export interface AuditEvent {
  id: string;
  occurredAt: string;
  actorType: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  traceId: string | null;
}

/** The roles a tenant can grant (inviteRoleSchema in the API). */
export const GRANTABLE_ROLES = [
  'tenant_admin',
  'strata_manager',
  'strata_accountant',
  'committee_member',
  'owner',
  'occupier',
  'fm_manager',
  'fm_coordinator',
  'technician',
  'contractor',
  'fm_client',
  'auditor',
] as const;

const seg = (s: string) => encodeURIComponent(s);

export function fetchMembers(opts: { q?: string; status?: 'active' | 'deactivated'; cursor?: string } = {}): Promise<Page<Member>> {
  return apiGet<Page<Member>>('/identity/members', { limit: '100', q: opts.q?.trim() || undefined, status: opts.status, cursor: opts.cursor });
}

export function replaceMemberRoles(membershipId: string, roles: RoleAssignment[]): Promise<Member> {
  return apiSend<Member>('PUT', `/identity/members/${seg(membershipId)}/roles`, {
    roles: roles.map((r) => ({ role: r.role, scopeType: r.scopeType, ...(r.scopeId ? { scopeId: r.scopeId } : {}), ...(r.approvalLimitCents != null ? { approvalLimitCents: r.approvalLimitCents } : {}) })),
  });
}

export function setMemberActive(membershipId: string, active: boolean): Promise<Member> {
  return apiSend<Member>('POST', `/identity/members/${seg(membershipId)}/${active ? 'reactivate' : 'deactivate'}`);
}

export async function fetchRoleCatalogue(): Promise<RoleInfo[]> {
  return (await apiGet<{ data?: RoleInfo[] }>('/roles')).data ?? [];
}

export async function fetchInvites(): Promise<Invite[]> {
  return (await apiGet<{ items?: Invite[] }>('/identity/invites')).items ?? [];
}

/** Invites a user with tenant-wide roles; the API emails a magic link that expires in 24 hours. */
export function createInvite(input: { email: string; name: string; roles: string[] }): Promise<{ id: string; email: string; name: string; expiresAt: string }> {
  return apiSend('POST', '/identity/invites', { email: input.email.trim(), name: input.name.trim(), roles: input.roles.map((role) => ({ role, scopeType: 'tenant' })) });
}

export function fetchTenantSettings(): Promise<TenantSettings> {
  return apiGet<TenantSettings>('/tenant/settings');
}

export function updateTenantSettings(patch: SettingsPatch): Promise<TenantSettings> {
  return apiSend<TenantSettings>('PATCH', '/tenant/settings', patch);
}

/** Only the fields that changed; an empty object means nothing to send (the API refuses an empty patch). */
export function settingsDiff(current: TenantSettings, form: { name: string; timezone: string; locale: string; primaryColour: string }): SettingsPatch {
  const out: SettingsPatch = {};
  if (form.name.trim() !== current.name) out.name = form.name.trim();
  if (form.timezone.trim() !== current.timezone) out.timezone = form.timezone.trim();
  if (form.locale.trim() !== current.locale) out.locale = form.locale.trim();
  const colour = form.primaryColour.trim() || null;
  if (colour !== (current.branding.primaryColour ?? null)) out.branding = { primaryColour: colour };
  return out;
}

export function fetchAuditEvents(opts: { action?: string; cursor?: string } = {}): Promise<Page<AuditEvent>> {
  return apiGet<Page<AuditEvent>>('/audit-events', { limit: '50', action: opts.action?.trim() || undefined, cursor: opts.cursor });
}

/** "Strata manager (scheme: Harbour View)". */
export function roleText(r: Pick<RoleAssignment, 'role' | 'scopeType' | 'scopeName' | 'scopeId'>, labels: Record<string, string> = {}): string {
  const name = labels[r.role] ?? r.role.replace(/_/g, ' ');
  if (r.scopeType === 'tenant') return name;
  return `${name} (${r.scopeType}: ${r.scopeName ?? r.scopeId ?? '?'})`;
}

/** Keeps a member's scoped assignments and replaces the tenant-wide ones with `tenantRoles`. */
export function withTenantRoles(current: RoleAssignment[], tenantRoles: string[]): RoleAssignment[] {
  const scoped = current.filter((r) => r.scopeType !== 'tenant');
  const tenant = tenantRoles.map((role) => current.find((r) => r.scopeType === 'tenant' && r.role === role) ?? { role, scopeType: 'tenant' as const, scopeId: null, approvalLimitCents: null });
  return [...tenant, ...scoped];
}
