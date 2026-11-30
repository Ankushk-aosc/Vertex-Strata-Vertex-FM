/**
 * SEC-19: tenant administration (RBAC.md platform.user.manage, platform.settings.manage, platform.audit.read).
 * Members (a user's membership of this tenant and its role assignments), the role catalogue, the tenant's own
 * settings, and the audit log. Everything runs in the caller's tenant transaction, so RLS keeps it to this tenant.
 *
 * Rules (INFERRED where the docs are silent, not signed off):
 * - Roles are replaced as a set; each must be grantable by the caller (canGrant: never platform roles) and scoped
 *   correctly: tenant scope has no scope id, every other scope names a record of this tenant.
 * - Nobody changes their own roles or deactivates themselves (another admin must).
 * - The tenant always keeps at least one active, tenant-wide tenant_admin (409 LAST_TENANT_ADMIN).
 * - Deactivating a membership revokes the user's Keycloak sessions (as logout does) and drops cached roles; the
 *   API then refuses that user in this tenant (IdentityService only resolves active memberships).
 */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { type ListQuery, type ListSpec, applyFilters } from '../core/list-query';
import { listPage } from '../core/pagination';
import { currentContext, type Tx } from '../core/request-context';
import { ChangeRecorder } from '../events/outbox.service';
import { IdentityService } from './identity.service';
import { KeycloakAdmin } from './keycloak-admin';
import { GRANTS, ROLES } from './rbac/catalog.generated';
import { PLATFORM_ROLES, canGrant } from './rbac/rbac';

export type ScopeType = 'tenant' | 'scheme' | 'lot' | 'region' | 'property' | 'supplier' | 'client';
export interface RoleInput {
  role: string;
  scopeType: ScopeType;
  scopeId?: string | null;
  approvalLimitCents?: number | null;
}

/** Where each scope type's records live (all tenant tables under RLS). */
const SCOPE_TABLES: Record<Exclude<ScopeType, 'tenant'>, { table: string; label: string }> = {
  scheme: { table: 'strata.schemes', label: 'name' },
  lot: { table: 'strata.lots', label: 'lot_number' },
  region: { table: 'fm.regions', label: 'name' },
  property: { table: 'fm.properties', label: 'name' },
  supplier: { table: 'common.suppliers', label: 'name' },
  client: { table: 'fm.clients', label: 'name' },
};

const ROLE_LABELS: Record<string, string> = {
  tenant_admin: 'Tenant administrator',
  strata_manager: 'Strata manager',
  strata_accountant: 'Strata accountant',
  committee_member: 'Committee member',
  owner: 'Owner',
  occupier: 'Occupier',
  fm_manager: 'FM manager',
  fm_coordinator: 'FM coordinator',
  technician: 'Technician',
  contractor: 'Contractor',
  fm_client: 'FM client',
  auditor: 'Auditor',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

@Injectable()
export class AdminService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly keycloak: KeycloakAdmin,
    private readonly identity: IdentityService,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private me() {
    const p = currentContext()?.principal;
    if (!p) throw Errors.unauthenticated();
    return p;
  }

  // ------------------------------------------------------------------ members

  private membersQuery() {
    return this.tx
      .selectFrom('platform.memberships as m')
      .innerJoin('platform.users as u', 'u.id', 'm.user_id')
      .select(['m.id as membership_id', 'm.user_id', 'm.status', 'm.created_at', 'u.email', 'u.name', 'u.last_login_at', 'u.status as user_status']);
  }

  private async rolesOf(membershipIds: string[]) {
    if (!membershipIds.length) return new Map<string, Row[]>();
    const rows = await this.tx.selectFrom('platform.role_assignments').selectAll().where('membership_id', 'in', membershipIds).orderBy('role').orderBy('scope_type').execute();
    const names = await this.scopeNames(rows.map((r) => ({ scopeType: r.scope_type as ScopeType, scopeId: r.scope_id as string | null })));
    const out = new Map<string, Row[]>();
    for (const r of rows) {
      const list = out.get(r.membership_id as string) ?? [];
      list.push({ id: r.id, role: r.role, scopeType: r.scope_type, scopeId: r.scope_id ?? null, scopeName: r.scope_id ? (names.get(`${r.scope_type}:${r.scope_id}`) ?? null) : null, approvalLimitCents: r.approval_limit_cents == null ? null : Number(r.approval_limit_cents) });
      out.set(r.membership_id as string, list);
    }
    return out;
  }

  private async scopeNames(items: Array<{ scopeType: ScopeType; scopeId: string | null }>) {
    const names = new Map<string, string>();
    for (const [type, spec] of Object.entries(SCOPE_TABLES)) {
      const ids = [...new Set(items.filter((i) => i.scopeType === type && i.scopeId).map((i) => i.scopeId as string))];
      if (!ids.length) continue;
      const rows = await sql<{ id: string; label: string }>`SELECT id, ${sql.ref(spec.label)}::text AS label FROM ${sql.table(spec.table)} WHERE id IN (${sql.join(ids)})`.execute(this.tx);
      for (const r of rows.rows) names.set(`${type}:${r.id}`, r.label);
    }
    return names;
  }

  private memberDto(r: Row, roles: Row[]) {
    return { membershipId: r.membership_id, userId: r.user_id, email: r.email ?? null, displayName: r.name, status: r.status, userStatus: r.user_status, roles, lastLoginAt: r.last_login_at ?? null, createdAt: r.created_at };
  }

  async listMembers(list: ListQuery, secret: string, status?: string) {
    let qb = this.membersQuery();
    if (status) qb = qb.where('m.status', '=', status);
    if (list.q) {
      const like = `%${list.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
      qb = qb.where(sql<boolean>`(coalesce(u.email::text,'') || ' ' || u.name) ILIKE ${like}`);
    }
    const page = await listPage<Row>(qb, list, { secret, tx: this.tx });
    const roles = await this.rolesOf(page.data.map((r) => r.membership_id as string));
    return { ...page, data: page.data.map((r) => this.memberDto(r, roles.get(r.membership_id as string) ?? [])) };
  }

  async getMember(membershipId: string) {
    const r = await this.membersQuery().where('m.id', '=', membershipId).executeTakeFirst();
    if (!r) throw Errors.notFound();
    return this.memberDto(r, (await this.rolesOf([membershipId])).get(membershipId) ?? []);
  }

  /** Active, tenant-wide tenant_admin memberships, optionally ignoring one membership. */
  private async otherActiveAdmins(exceptMembershipId: string) {
    const r = await sql<{ n: number }>`
      SELECT count(DISTINCT m.id)::int AS n FROM platform.memberships m
      JOIN platform.role_assignments ra ON ra.membership_id = m.id
      WHERE m.status = 'active' AND ra.role = 'tenant_admin' AND ra.scope_type = 'tenant' AND m.id <> ${exceptMembershipId}`.execute(this.tx);
    return r.rows[0]?.n ?? 0;
  }

  private async assertNotSelf(membershipId: string, what: string) {
    const m = await this.tx.selectFrom('platform.memberships').select('user_id').where('id', '=', membershipId).executeTakeFirst();
    if (!m) throw Errors.notFound();
    if (m.user_id === this.me().actorId) throw Errors.forbidden(`You cannot ${what} yourself; ask another administrator`);
  }

  private async validateRoles(roles: RoleInput[]) {
    const p = this.me();
    const refused = roles.filter((r) => PLATFORM_ROLES.has(r.role) || !canGrant(p, r.role));
    if (refused.length) throw Errors.forbidden(`You cannot grant: ${[...new Set(refused.map((r) => r.role))].join(', ')}`);
    const errors: Array<{ path: string; code: string; message: string }> = [];
    const seen = new Set<string>();
    for (const [i, r] of roles.entries()) {
      const key = `${r.role}|${r.scopeType}|${r.scopeId ?? ''}`;
      if (seen.has(key)) errors.push({ path: `/roles/${i}`, code: 'DUPLICATE', message: 'the same role and scope appears twice' });
      seen.add(key);
      if (r.scopeType === 'tenant') {
        if (r.scopeId) errors.push({ path: `/roles/${i}/scopeId`, code: 'INVALID', message: 'a tenant-wide role has no scope id' });
        continue;
      }
      if (!r.scopeId) {
        errors.push({ path: `/roles/${i}/scopeId`, code: 'REQUIRED', message: `a ${r.scopeType} role needs the ${r.scopeType} id` });
        continue;
      }
      const spec = SCOPE_TABLES[r.scopeType];
      const found = await sql<{ id: string }>`SELECT id FROM ${sql.table(spec.table)} WHERE id = ${r.scopeId}`.execute(this.tx);
      if (!found.rows.length) errors.push({ path: `/roles/${i}/scopeId`, code: 'NOT_FOUND', message: `${r.scopeType} not found` });
    }
    if (errors.length) throw Errors.validation(errors);
  }

  async replaceRoles(membershipId: string, roles: RoleInput[]) {
    await this.assertNotSelf(membershipId, 'change the roles of');
    const before = await this.getMember(membershipId);
    await this.validateRoles(roles);
    const keepsAdmin = roles.some((r) => r.role === 'tenant_admin' && r.scopeType === 'tenant');
    if (before.status === 'active' && !keepsAdmin && (await this.otherActiveAdmins(membershipId)) === 0) {
      throw new AppError(409, 'LAST_TENANT_ADMIN', { detail: 'The organisation must keep at least one active tenant administrator' });
    }
    await this.tx.deleteFrom('platform.role_assignments').where('membership_id', '=', membershipId).execute();
    if (roles.length) {
      await this.tx
        .insertInto('platform.role_assignments')
        .values(roles.map((r) => ({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), membership_id: membershipId, role: r.role, scope_type: r.scopeType, scope_id: r.scopeId ?? null, approval_limit_cents: r.approvalLimitCents ?? null })))
        .execute();
    }
    const after = await this.getMember(membershipId);
    await this.changes.record(this.tx, { action: 'identity.member.roles_replaced', entityType: 'membership', entityId: membershipId, before: { roles: before.roles }, after: { roles: after.roles } }, { type: 'identity.member.roles_changed', subject: { type: 'membership', id: membershipId }, data: { membershipId, userId: after.userId } });
    await this.forgetUser(after.userId as string);
    return after;
  }

  async setStatus(membershipId: string, to: 'active' | 'deactivated') {
    await this.assertNotSelf(membershipId, to === 'deactivated' ? 'deactivate' : 'reactivate');
    const before = await this.getMember(membershipId);
    if (before.status === to) return before;
    if (to === 'deactivated' && before.roles.some((r) => r.role === 'tenant_admin' && r.scopeType === 'tenant') && (await this.otherActiveAdmins(membershipId)) === 0) {
      throw new AppError(409, 'LAST_TENANT_ADMIN', { detail: 'The organisation must keep at least one active tenant administrator' });
    }
    await this.tx.updateTable('platform.memberships').set({ status: to }).where('id', '=', membershipId).execute();
    let keycloakRevoked: boolean | null = null;
    if (to === 'deactivated') {
      const subject = await this.subjectOf(before.userId as string);
      // Ends the user's Keycloak sessions (refresh tokens), as POST /me/logout does; a token already issued is refused
      // on its next request once the role cache drops it (forgetUser below).
      keycloakRevoked = subject ? await this.keycloak.logoutUser(subject) : null;
      await this.tx.insertInto('platform.sessions_audit').values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), user_id: before.userId, action: 'logout', metadata: JSON.stringify({ reason: 'membership_deactivated', by: this.me().actorId, keycloakRevoked }) }).execute();
    }
    const after = await this.getMember(membershipId);
    await this.changes.record(this.tx, { action: to === 'deactivated' ? 'identity.member.deactivated' : 'identity.member.reactivated', entityType: 'membership', entityId: membershipId, before: { status: before.status }, after: { status: to, keycloakRevoked } }, { type: to === 'deactivated' ? 'identity.member.deactivated' : 'identity.member.reactivated', subject: { type: 'membership', id: membershipId }, data: { membershipId, userId: after.userId } });
    await this.forgetUser(after.userId as string);
    return after;
  }

  private async subjectOf(userId: string) {
    const u = await this.tx.selectFrom('platform.users').select('kc_subject').where('id', '=', userId).executeTakeFirst();
    return (u?.kc_subject as string | null | undefined) ?? null;
  }

  private async forgetUser(userId: string) {
    const subject = await this.subjectOf(userId);
    if (subject) this.identity.forget(subject);
  }

  // ------------------------------------------------------------------ roles

  roleCatalogue() {
    return {
      data: ROLES.filter((r) => !PLATFORM_ROLES.has(r)).map((role) => ({
        role,
        label: ROLE_LABELS[role] ?? role,
        permissions: Object.entries(GRANTS[role] ?? {}).map(([key, g]) => ({ key, access: g!.access, note: g!.note ?? null })),
      })),
    };
  }

  // ------------------------------------------------------------------ tenant settings

  private settingsDto(t: Row) {
    const settings = (t.settings ?? {}) as Record<string, unknown>;
    const branding = (settings.branding ?? {}) as Record<string, unknown>;
    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      products: t.products,
      currency: String(t.currency).trim(),
      timezone: t.timezone,
      locale: t.locale,
      jurisdiction: t.jurisdiction,
      status: t.status,
      branding: { primaryColour: (branding.primaryColour as string | undefined) ?? null, logoDocumentId: (branding.logoDocumentId as string | undefined) ?? null },
      sso: settings.sso ? { configured: true } : { configured: false },
      updatedAt: t.updated_at,
    };
  }

  private async tenantRow() {
    const t = await this.tx.selectFrom('platform.tenants').selectAll().where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    if (!t) throw Errors.notFound();
    return t as Row;
  }

  async getSettings() {
    return this.settingsDto(await this.tenantRow());
  }

  async updateSettings(input: { name?: string; timezone?: string; locale?: string; branding?: { primaryColour?: string | null; logoDocumentId?: string | null } }) {
    const before = await this.tenantRow();
    if (input.timezone !== undefined && !validTimeZone(input.timezone)) throw Errors.validation([{ path: '/timezone', code: 'INVALID', message: 'not an IANA time zone' }]);
    if (input.branding?.logoDocumentId) {
      const doc = await this.tx.selectFrom('platform.documents').select('id').where('id', '=', input.branding.logoDocumentId).executeTakeFirst();
      if (!doc) throw Errors.validation([{ path: '/branding/logoDocumentId', code: 'NOT_FOUND', message: 'document not found' }]);
    }
    const settings = { ...((before.settings ?? {}) as Record<string, unknown>) };
    if (input.branding !== undefined) {
      const current = (settings.branding ?? {}) as Record<string, unknown>;
      const next: Record<string, unknown> = { ...current, ...input.branding };
      for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
      settings.branding = next;
    }
    const row = await this.tx
      .updateTable('platform.tenants')
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.branding !== undefined ? { settings: JSON.stringify(settings) } : {}),
        updated_at: new Date(),
      })
      .where('id', '=', this.tenantTx.currentTenantId())
      .returningAll()
      .executeTakeFirstOrThrow();
    const after = this.settingsDto(row as Row);
    await this.changes.record(this.tx, { action: 'tenant.settings.updated', entityType: 'tenant', entityId: row.id as string, before: this.settingsDto(before), after }, { type: 'tenant.settings.updated', subject: { type: 'tenant', id: row.id as string }, data: { fields: Object.keys(input) } });
    return after;
  }

  // ------------------------------------------------------------------ audit log

  async listAudit(list: ListQuery, secret: string, range: { from?: string; to?: string }) {
    let qb = this.tx
      .selectFrom('platform.audit_events as a')
      .leftJoin('platform.users as u', (j) => j.on(sql<boolean>`a.actor_type = 'user' AND u.id::text = a.actor_id`))
      .select(['a.id', 'a.occurred_at', 'a.actor_type', 'a.actor_id', 'a.action', 'a.entity_type', 'a.entity_id', 'a.before', 'a.after', 'a.trace_id', 'u.email as actor_email']);
    if (range.from) qb = qb.where('a.occurred_at', '>=', new Date(range.from));
    if (range.to) qb = qb.where('a.occurred_at', '<=', new Date(range.to));
    qb = applyFilters(qb, list, AUDIT_SPEC);
    const page = await listPage<Row>(qb, list, { secret, tx: this.tx });
    return {
      ...page,
      data: page.data.map((r) => ({ id: r.id, occurredAt: r.occurred_at, actorType: r.actor_type, actorId: r.actor_id ?? null, actorEmail: r.actor_email ?? null, action: r.action, entityType: r.entity_type ?? null, entityId: r.entity_id ?? null, before: r.before ?? null, after: r.after ?? null, traceId: r.trace_id ?? null })),
    };
  }
}

export const MEMBER_SPEC: ListSpec = {
  filters: {},
  sortable: { createdAt: { column: 'm.created_at', type: 'timestamptz' } },
  defaultSort: '-createdAt',
  id: { column: 'm.id', type: 'uuid' },
  search: true,
};

export const AUDIT_SPEC: ListSpec = {
  filters: {
    actorId: { column: 'a.actor_id', type: 'text' },
    action: { column: 'a.action', type: 'text' },
    entityType: { column: 'a.entity_type', type: 'text' },
    entityId: { column: 'a.entity_id', type: 'uuid' },
  },
  sortable: { occurredAt: { column: 'a.occurred_at', type: 'timestamptz' } },
  defaultSort: '-occurredAt',
  id: { column: 'a.id', type: 'uuid' },
};

function validTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
