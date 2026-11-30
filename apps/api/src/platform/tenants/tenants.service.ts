import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DB, TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { AppError, Errors } from '../../core/errors';
import { type Db, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';

export type TenantStatus = 'provisioning' | 'active' | 'suspended' | 'offboarding' | 'deleted';

/** Documented tenant lifecycle (docs/04-shared-platform/TENANCY.md). */
export const TENANT_TRANSITIONS: Readonly<Record<TenantStatus, readonly TenantStatus[]>> = {
  provisioning: ['active', 'suspended'],
  active: ['suspended', 'offboarding'],
  suspended: ['active', 'offboarding'],
  offboarding: ['deleted'],
  deleted: [],
};

export interface CreateTenantInput {
  name: string;
  slug: string;
  products: ('strata' | 'fm')[];
  timezone?: string;
  currency?: string;
  locale?: string;
  jurisdiction?: string;
  status?: 'provisioning' | 'active';
  settings?: Record<string, unknown>;
}

export interface UpdateTenantInput {
  name?: string;
  products?: ('strata' | 'fm')[];
  timezone?: string;
  currency?: string;
  locale?: string;
  jurisdiction?: string;
  settings?: Record<string, unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tenantDto = (r: Record<string, any>) => ({
  id: r.id as string,
  name: r.name as string,
  slug: r.slug as string,
  products: (r.products ?? []) as string[],
  timezone: r.timezone as string,
  currency: String(r.currency ?? 'AUD').trim(),
  locale: r.locale as string,
  jurisdiction: r.jurisdiction as string,
  settings: (r.settings ?? {}) as Record<string, unknown>,
  status: r.status as TenantStatus,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/**
 * Cross-tenant platform administration service (GAP-01, docs/04-shared-platform/TENANCY.md).
 * Every mutation writes an audit event in the target tenant's RLS context via TenantTransaction.
 */
@Injectable()
export class TenantsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
  ) {}

  async list(status?: TenantStatus) {
    let q = this.db.selectFrom('platform.tenants').selectAll();
    if (status) q = q.where('status', '=', status);
    const rows = await q.orderBy('created_at', 'desc').execute();
    return { items: rows.map(tenantDto) };
  }

  async get(id: string) {
    const row = await this.db.selectFrom('platform.tenants').selectAll().where('id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound('Tenant not found');
    return tenantDto(row);
  }

  async create(input: CreateTenantInput) {
    const id = randomUUID();
    const status = input.status ?? 'active';
    // The tenant row and its audit entry commit together, or neither does (BACKEND_AUDIT B14).
    return this.tenantTx.run(async (tx) => {
      const row = await mapUnique(
        () =>
          tx
            .insertInto('platform.tenants')
            .values({
              id,
              name: input.name,
              slug: input.slug,
              products: input.products,
              timezone: input.timezone ?? 'Australia/Brisbane',
              currency: input.currency ?? 'AUD',
              locale: input.locale ?? 'en-AU',
              jurisdiction: input.jurisdiction ?? 'AU-QLD',
              settings: JSON.stringify(input.settings ?? {}),
              status,
            })
            .returningAll()
            .executeTakeFirstOrThrow(),
        [{ match: 'slug', code: 'CONFLICT', detail: `Tenant slug "${input.slug}" already exists` }],
      );

      const dto = tenantDto(row);
      await this.changes.record(tx, { action: 'platform.tenant.create', entityType: 'tenant', entityId: id, after: dto }, { type: 'platform.tenant.created', subject: { type: 'tenant', id }, data: { slug: dto.slug, status: dto.status } });
      return dto;
    }, { tenantId: id });
  }

  async update(id: string, input: UpdateTenantInput) {
    const found = await this.db.selectFrom('platform.tenants').select('id').where('id', '=', id).executeTakeFirst();
    if (!found) throw Errors.notFound('Tenant not found');

    if (input.settings && 'sso' in input.settings && !currentContext()?.principal?.mfaVerified) {
      throw new AppError(403, 'STEP_UP_MFA_REQUIRED', { detail: 'Fresh MFA verification is required to change SSO configuration' });
    }

    // Read (locked), write and audit in one transaction: the change and its audit entry commit together (B14),
    // and two concurrent updates cannot both merge settings from the same stale copy.
    return this.tenantTx.run(async (tx) => {
      const existing = await tx.selectFrom('platform.tenants').selectAll().where('id', '=', id).forUpdate().executeTakeFirstOrThrow();
      const nextSettings = input.settings ? { ...(existing.settings ?? {}), ...input.settings } : existing.settings;
      const row = await tx
        .updateTable('platform.tenants')
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.products !== undefined ? { products: input.products } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.locale !== undefined ? { locale: input.locale } : {}),
          ...(input.jurisdiction !== undefined ? { jurisdiction: input.jurisdiction } : {}),
          ...(input.settings !== undefined ? { settings: JSON.stringify(nextSettings) } : {}),
          updated_at: new Date(),
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow();

      const dto = tenantDto(row);
      await this.changes.record(tx, { action: 'platform.tenant.update', entityType: 'tenant', entityId: id, before: tenantDto(existing), after: dto }, { type: 'platform.tenant.updated', subject: { type: 'tenant', id }, data: { id } });
      return dto;
    }, { tenantId: id });
  }

  async transition(id: string, to: TenantStatus, reason?: string) {
    const found = await this.db.selectFrom('platform.tenants').select('id').where('id', '=', id).executeTakeFirst();
    if (!found) throw Errors.notFound('Tenant not found');

    // Locked read, transition and audit in one transaction (B14); concurrent transitions are serialised.
    return this.tenantTx.run(async (tx) => {
      const existing = await tx.selectFrom('platform.tenants').selectAll().where('id', '=', id).forUpdate().executeTakeFirstOrThrow();
      const from = existing.status as TenantStatus;
      if (!TENANT_TRANSITIONS[from]?.includes(to)) {
        throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `Cannot transition tenant from ${from} to ${to}` });
      }

      const settings = { ...(existing.settings ?? {}) } as Record<string, unknown>;
      if (to === 'offboarding') {
        const purgeAfter = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        settings.offboarding = { requestedAt: new Date().toISOString(), purgeAfter, reason: reason ?? null };
      }

      const row = await tx
        .updateTable('platform.tenants')
        .set({ status: to, settings: JSON.stringify(settings), updated_at: new Date() })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow();

      const dto = tenantDto(row);
      await this.changes.record(
        tx,
        { action: 'platform.tenant.transition', entityType: 'tenant', entityId: id, before: { status: from }, after: { status: to, reason: reason ?? null } },
        { type: 'platform.tenant.transitioned', subject: { type: 'tenant', id }, data: { from, to } },
      );
      return dto;
    }, { tenantId: id });
  }

  async exportSummary(id: string) {
    const tenant = await this.get(id);
    const counts = await this.tenantTx.run(
      async (tx) => {
        const m = await sql<{ count: string }>`SELECT count(*)::text AS count FROM platform.memberships`.execute(tx);
        const s = await sql<{ count: string }>`SELECT count(*)::text AS count FROM strata.schemes WHERE deleted_at IS NULL`.execute(tx);
        const p = await sql<{ count: string }>`SELECT count(*)::text AS count FROM fm.properties WHERE deleted_at IS NULL`.execute(tx);
        return {
          memberships: Number(m.rows[0]?.count ?? 0),
          schemes: Number(s.rows[0]?.count ?? 0),
          properties: Number(p.rows[0]?.count ?? 0),
        };
      },
      { tenantId: id },
    );
    return { exportedAt: new Date().toISOString(), tenant, counts };
  }
}
